window.DataDriverRegistry = {
    drivers: {},
    currentDriver: null,
    currentType: null,

    // The host outlives individual dashboards. Never connect this instance to the live data stream.
    getPlatform: async function () {
        const env = (window.APP_CONFIG || {}).environment;
        const type = env === 'homey' || env === 'homeassistant' ? env : 'local';
        if (this.platform && this.platformType === type) return this.platform;
        if (type !== 'local' && !this.drivers[type]) await WidgetScriptLoader.ensureDriverScript(type);
        const Driver = type === 'local' ? BaseDataDriver : this.drivers[type];
        if (!Driver) throw new Error('Platform driver unavailable');
        if (!this.platform || this.platformType !== type) {
            this.platform = new Driver({});
            this.platformType = type;
        }
        return this.platform;
    },

    register: function (type, driverClass) {
        if (this.drivers[type]) {
            console.warn(`Data Driver '${type}' is already registered. Overwriting.`);
        }
        this.drivers[type] = driverClass;
        if (typeof dsDebug === 'function') dsDebug('[Registry] Registered Data Driver: ' + type);
    },

    init: function (type, settings) {
        if (this.currentDriver) {
            this.currentDriver.disconnect();
        }

        const DriverClass = this.drivers[type] || this.drivers['nodered'];
        if (!DriverClass) {
            console.error(`Unknown Data Driver: ${type}`);
            return;
        }

        this.currentType = type;
        this.currentDriver = new DriverClass(settings);
        // The reverse binding index includes aliases supplied by the active driver.
        if (typeof Dashboard !== 'undefined' && typeof Dashboard.invalidateTopicIndex === 'function') {
            Dashboard.invalidateTopicIndex();
        }

        // Omit .connect() here to allow the caller 
        // to attach event listeners before the driver fires its initial connection status.
        return this.currentDriver;
    },

    get: function () {
        return this.currentDriver;
    },

    getType: function () {
        return this.currentType;
    }
};

class BaseDataDriver {
    constructor(settings) {
        this.settings = settings || {};
        this.onMessageCallback = null;
        this.onStatusChangeCallback = null;
    }

    static get metadata() {
        return { label: "Base Driver", description: "Abstract Data Driver" };
    }

    static get schema() {
        return [];
    }

    // User preferences are independent of connection settings and dashboard exports.
    get supportsSecureStorage() { return false; }

    async getUserSettings() {
        if (this.supportsSecureStorage) return this._userRequest('get');
        const raw = localStorage.getItem('ds-user-settings-v1');
        return raw ? this._preferences(JSON.parse(raw)) : {};
    }

    async saveUserSettings(settings) {
        const preferences = this._preferences(settings);
        if (this.supportsSecureStorage) return this._userRequest('save', preferences);
        localStorage.setItem('ds-user-settings-v1', JSON.stringify(preferences));
        return preferences;
    }

    async resetUserSettings() {
        if (this.supportsSecureStorage) return this._userRequest('reset');
        localStorage.removeItem('ds-user-settings-v1');
        return {};
    }

    _preferences(settings) {
        if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new Error('Invalid settings');
        const json = JSON.stringify(settings, function (key, value) {
            if (/password|credential|secret|token|key$|__proto__|constructor|prototype/i.test(key)) {
                throw new Error('Use credential storage for private values');
            }
            return value;
        });
        if (json.length > 16384) throw new Error('Settings too large');
        return JSON.parse(json);
    }

    async hasCredential(name) {
        if (!this.supportsSecureStorage) return false;
        const result = await this._userRequest('has', { name: name });
        return result.present;
    }

    async saveCredential(name, value, displayName, extra) {
        const payload = { name: name, value: value, displayName: displayName };
        if (extra && typeof extra === 'object') {
            if (typeof extra.contactHomey === 'boolean') payload.contactHomey = extra.contactHomey;
            if (typeof extra.contactHomeAssistant === 'boolean') payload.contactHomeAssistant = extra.contactHomeAssistant;
        }
        return this._userRequest('store', payload);
    }

    async deleteCredential(name) {
        return this._userRequest('delete', { name: name });
    }

    async getCreatorProfile() {
        return this._userRequest('profile');
    }

    async creatorRequest(action, payload) {
        return this._userRequest('community', { action: action, payload: payload });
    }

    async _userRequest(op, data) {
        if (!this.supportsSecureStorage) throw new Error('Authenticated storage required');
        const token = await this._platformToken();
        if (!token) throw new Error('Sign in to Dashboard Studio first');
        const response = await fetch('/api/dashboard_studio/user', {
            method: 'POST', mode: 'same-origin', redirect: 'error', cache: 'no-store',
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
            body: JSON.stringify({ op: op, data: data || {} })
        });
        if (!response.ok) throw new Error('User storage unavailable (HTTP ' + response.status + ')');
        return response.json();
    }

    // Indicate that this driver supports file operations (Save/Load)
    get supportsFileStorage() {
        return false;
    }

    connect() { console.warn("connect() not implemented"); }

    // Explicitly clear callbacks to prevent zombie updates
    disconnect() {
        this.onMessageCallback = null;
        this.onStatusChangeCallback = null;
    }

    subscribe(topic) { }
    publish(topic, payload) { console.warn("publish() not implemented"); }

    // Hot-reload settings without disconnecting
    updateSettings(newSettings) {
        this.settings = { ...this.settings, ...newSettings };
        // Subclasses should override this to react to changes
    }

    // Notify backend that dashboard has loaded (Trigger Flow)
    // Subclasses should override this if they support the feature (e.g. Homey)
    sendLoadNotification(dashboardName, page) {
        // Default: Do nothing
    }

    sendPageNotification(dashboardName, page) {
        // Default: Do nothing
    }

    onMessage(cb) { this.onMessageCallback = cb; }
    onStatusChange(cb) { this.onStatusChangeCallback = cb; }

    dispatchMessage(topic, payload) {
        if (this.onMessageCallback) this.onMessageCallback(topic, payload);
    }

    dispatchStatus(isConnected, message) {
        if (this.onStatusChangeCallback) this.onStatusChangeCallback(isConnected, message);
    }

    /**
     * Optional: Return a StorageProvider interface if this driver supports file operations.
     * This allows drivers like Homey (Socket.IO) to handle file saves directly.
     * @returns {StorageProvider|null}
     */
    getStorageProvider() {
        return null;
    }

    /**
     * Utility to dynamically load external dependencies
     * Resolves immediately if the global variable already exists.
     */
    async loadDependency(url, globalVar) {
        if (globalVar && window[globalVar]) return Promise.resolve();

        // Check if script is already added but still loading
        const existing = document.querySelector(`script[src="${url}"]`);
        if (existing) {
            if (globalVar && window[globalVar]) return Promise.resolve();
            if (existing.readyState === 'complete' || existing.readyState === 'loaded') {
                return Promise.resolve();
            }
            return new Promise((resolve, reject) => {
                existing.addEventListener('load', resolve, { once: true });
                existing.addEventListener('error', () => reject(new Error(`Failed to load dependency: ${url}`)), { once: true });
            });
        }

        return new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = url;
            script.onload = () => resolve();
            script.onerror = () => reject(new Error(`Failed to load dependency: ${url}`));
            document.head.appendChild(script);
        });
    }
}
