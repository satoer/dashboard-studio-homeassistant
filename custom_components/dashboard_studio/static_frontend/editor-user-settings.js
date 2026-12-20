/**
 * Editor Environment preferences.
 * User settings lead. When that store cannot be read or a write fails, the dashboard file keeps the value.
 * The viewer paints the same wash through editor-background.js and reads these keys from user settings when that store is available.
 */
(function (root) {
    'use strict';

    const KEYS = [
        'editorMode',
        'editorAppearance',
        'editorTooltips',
        'gridSize',
        'snapToGrid',
        'showGrid',
        'widgetLabelMode',
        'quickToolbar',
        'editorBackground',
        'editorBackgroundFlatColor',
        'editorBackgroundTintBase',
        'editorBackgroundTintAccent',
        'editorBackgroundImage',
        'editorBackgroundFit',
        'editorBackgroundDim'
    ];

    const KEYSET = {};
    KEYS.forEach(function (key) { KEYSET[key] = true; });

    const EditorUserSettings = {
        _fileSnapshot: null,
        _snapshotFresh: false,
        _owned: {},
        _storeAvailable: false,
        _applying: false,
        _pending: null,
        _timer: null,
        _chain: Promise.resolve(),

        keys: KEYS,

        captureFileSnapshot: function () {
            const snap = {};
            if (typeof MASTER_SETTINGS === 'undefined' || !MASTER_SETTINGS) {
                this._fileSnapshot = snap;
                this._snapshotFresh = true;
                return;
            }
            KEYS.forEach(function (key) {
                if (Object.prototype.hasOwnProperty.call(MASTER_SETTINGS, key)) {
                    snap[key] = EditorUserSettings._clone(MASTER_SETTINGS[key]);
                }
            });
            this._fileSnapshot = snap;
            this._snapshotFresh = true;
        },

        afterDashboardLoad: async function () {
            if (!this._snapshotFresh) this.captureFileSnapshot();
            this._snapshotFresh = false;
            this._owned = {};
            this._storeAvailable = false;
            let prefs = null;
            try {
                if (typeof DataDriverRegistry === 'undefined' || typeof DataDriverRegistry.getPlatform !== 'function') {
                    throw new Error('Platform unavailable');
                }
                const host = await DataDriverRegistry.getPlatform();
                prefs = await host.getUserSettings();
                this._storeAvailable = true;
            } catch (e) {
                this._storeAvailable = false;
            }
            if (this._storeAvailable && prefs && prefs.editor && typeof prefs.editor === 'object' && !Array.isArray(prefs.editor)) {
                const patch = {};
                const editor = prefs.editor;
                KEYS.forEach(function (key) {
                    if (!Object.prototype.hasOwnProperty.call(editor, key)) return;
                    const clean = EditorUserSettings.sanitize(key, editor[key]);
                    if (clean === undefined) return;
                    patch[key] = clean;
                    EditorUserSettings._owned[key] = true;
                });
                if (Object.keys(patch).length && typeof Dashboard !== 'undefined' && typeof Dashboard.updateGlobal === 'function') {
                    this._applying = true;
                    try {
                        Dashboard.updateGlobal(patch, true, true);
                    } finally {
                        this._applying = false;
                    }
                }
            }
            this.applyBackground();
            this._adoptEditorAppearance();
        },

        /**
         * Called after MASTER_SETTINGS is updated.
         * Returns true when every changed key is an editor preference held by the user store,
         * so the dashboard file does not need an unsaved mark.
         */
        onMasterUpdated: function (keys) {
            const list = Array.isArray(keys) ? keys : [];
            if (!this._blocked() && typeof EditorBackground !== 'undefined' && EditorBackground.shouldRepaint(list)) {
                EditorBackground.apply();
            }
            if (this._blocked() || !this._storeAvailable) return false;
            const editorKeys = [];
            for (let i = 0; i < list.length; i++) {
                if (KEYSET[list[i]]) editorKeys.push(list[i]);
            }
            if (!editorKeys.length) return false;
            this._queueSave(editorKeys);
            return editorKeys.length === list.length;
        },

        noteToolbarChange: function () {
            if (this._blocked() || !this._storeAvailable) return;
            this._queueSave(['quickToolbar']);
        },

        /**
         * While writing the dashboard file, put back the file's editor values for keys the user store owns.
         */
        withDashboardFileValues: function (write) {
            const owned = this._owned || {};
            const snap = this._fileSnapshot;
            const names = [];
            if (!this._storeAvailable || !snap) return write();
            Object.keys(owned).forEach(function (key) {
                if (owned[key]) names.push(key);
            });
            if (!names.length) return write();
            const live = {};
            for (let i = 0; i < names.length; i++) {
                const key = names[i];
                live[key] = MASTER_SETTINGS[key];
                if (Object.prototype.hasOwnProperty.call(snap, key)) {
                    MASTER_SETTINGS[key] = this._clone(snap[key]);
                } else {
                    delete MASTER_SETTINGS[key];
                }
            }
            try {
                return write();
            } finally {
                for (let i = 0; i < names.length; i++) {
                    const key = names[i];
                    if (Object.prototype.hasOwnProperty.call(live, key) && live[key] !== undefined) {
                        MASTER_SETTINGS[key] = live[key];
                    } else {
                        delete MASTER_SETTINGS[key];
                    }
                }
            }
        },

        sanitize: function (key, value) {
            if (key === 'editorMode') return value === 'basic' || value === 'advanced' ? value : undefined;
            if (key === 'editorAppearance') return value === 'auto' || value === 'light' || value === 'dark' ? value : undefined;
            if (key === 'editorTooltips' || key === 'snapToGrid' || key === 'showGrid') {
                return typeof value === 'boolean' ? value : undefined;
            }
            if (key === 'gridSize') {
                const n = Math.round(Number(value));
                if (!isFinite(n)) return undefined;
                if (n < 1) return 1;
                if (n > 400) return 400;
                return n;
            }
            if (key === 'widgetLabelMode') {
                return value === 'hide' || value === 'always' || value === 'hover' ? value : undefined;
            }
            if (key === 'editorBackground' || key === 'editorBackgroundFlatColor' || key === 'editorBackgroundTintBase'
                || key === 'editorBackgroundTintAccent' || key === 'editorBackgroundImage'
                || key === 'editorBackgroundFit' || key === 'editorBackgroundDim') {
                return typeof EditorBackground !== 'undefined' && typeof EditorBackground.sanitize === 'function'
                    ? EditorBackground.sanitize(key, value)
                    : undefined;
            }
            if (key === 'quickToolbar') return this._toolbar(value);
            return undefined;
        },

        tintStops: function (baseColor, accentColor) {
            if (typeof EditorBackground !== 'undefined' && typeof EditorBackground.tintStops === 'function') {
                return EditorBackground.tintStops(baseColor, accentColor);
            }
            return { base: baseColor, b1: baseColor, b2: accentColor, b3: baseColor, b4: baseColor };
        },

        previewTint: function (slot, color) {
            const preview = {};
            if (slot === 'accent' || slot === 'flat' || slot === 'base') preview[slot] = color;
            this.applyBackground(preview);
        },

        applyBackground: function (preview) {
            if (typeof EditorBackground !== 'undefined' && typeof EditorBackground.apply === 'function') {
                EditorBackground.apply(preview);
            }
        },

        /**
         * User preference wins. The dashboard file is next.
         * A browser cookie is used only when neither store has a choice yet, then saved to the leading store.
         */
        _adoptEditorAppearance: function () {
            if (typeof ThemeManager === 'undefined' || typeof ThemeManager.adoptStoredMode !== 'function') return;
            if (typeof MASTER_SETTINGS === 'undefined' || !MASTER_SETTINGS) return;
            const userHad = this._owned.editorAppearance === true;
            const fileHad = !!(this._fileSnapshot && Object.prototype.hasOwnProperty.call(this._fileSnapshot, 'editorAppearance'));
            if (!userHad && !fileHad && typeof ThemeManager.getCookie === 'function') {
                const cached = ThemeManager.getCookie(ThemeManager.COOKIE);
                if (cached === 'light' || cached === 'dark' || cached === 'auto') {
                    MASTER_SETTINGS.editorAppearance = cached;
                    if (this._storeAvailable) this._queueSave(['editorAppearance']);
                }
            }
            if (MASTER_SETTINGS.editorAppearance !== 'light'
                && MASTER_SETTINGS.editorAppearance !== 'dark'
                && MASTER_SETTINGS.editorAppearance !== 'auto') {
                MASTER_SETTINGS.editorAppearance = 'auto';
            }
            ThemeManager.adoptStoredMode();
        },

        _blocked: function () {
            if (this._applying) return true;
            return typeof Dashboard !== 'undefined' && Dashboard._editorPrefsSuspend === true;
        },

        _queueSave: function (keys) {
            if (!this._pending) this._pending = {};
            for (let i = 0; i < keys.length; i++) {
                const key = keys[i];
                if (!KEYSET[key]) continue;
                this._owned[key] = true;
                this._pending[key] = this._clone(MASTER_SETTINGS[key]);
            }
            if (this._timer) clearTimeout(this._timer);
            const self = this;
            this._timer = setTimeout(function () {
                self._timer = null;
                const patch = self._pending || {};
                self._pending = null;
                if (!Object.keys(patch).length) return;
                self._chain = self._chain.then(function () {
                    return self._write(patch);
                }).catch(function () {
                    self._releaseToFile(patch);
                });
            }, 200);
        },

        _write: async function (patch) {
            const host = await DataDriverRegistry.getPlatform();
            const settings = await host.getUserSettings();
            if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new Error('Invalid settings');
            const editor = (settings.editor && typeof settings.editor === 'object' && !Array.isArray(settings.editor))
                ? settings.editor
                : {};
            Object.keys(patch).forEach(function (key) {
                editor[key] = patch[key];
            });
            settings.editor = editor;
            await host.saveUserSettings(settings);
            this._storeAvailable = true;
        },

        _releaseToFile: function (patch) {
            const snap = this._fileSnapshot || {};
            this._fileSnapshot = snap;
            Object.keys(patch || {}).forEach(function (key) {
                delete EditorUserSettings._owned[key];
                if (typeof MASTER_SETTINGS !== 'undefined' && Object.prototype.hasOwnProperty.call(MASTER_SETTINGS, key)) {
                    snap[key] = EditorUserSettings._clone(MASTER_SETTINGS[key]);
                }
            });
            if (typeof Dashboard !== 'undefined' && typeof Dashboard.markUnsaved === 'function') {
                Dashboard.markUnsaved();
            }
        },

        _toolbar: function (value) {
            if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
            if (typeof QuickToolbar !== 'undefined' && typeof QuickToolbar.normalizePrefs === 'function') {
                return QuickToolbar.normalizePrefs(value);
            }
            const visibility = value.visibility === 'always' || value.visibility === 'never' || value.visibility === 'auto'
                ? value.visibility
                : 'auto';
            return {
                visibility: visibility,
                enabled: visibility !== 'never',
                mode: value.mode === 'floating' ? 'floating' : 'docked',
                x: isFinite(Number(value.x)) ? Number(value.x) : 0,
                y: isFinite(Number(value.y)) ? Number(value.y) : 0,
                columns: isFinite(Number(value.columns)) ? Number(value.columns) : 1,
                rows: isFinite(Number(value.rows)) ? Number(value.rows) : 0
            };
        },

        _clone: function (value) {
            if (value === null || typeof value !== 'object') return value;
            try {
                return JSON.parse(JSON.stringify(value));
            } catch (e) {
                return Array.isArray(value) ? value.slice() : Object.assign({}, value);
            }
        }
    };

    root.EditorUserSettings = EditorUserSettings;

    if (typeof root.addEventListener === 'function') {
        root.addEventListener('ds-theme-changed', function () {
            EditorUserSettings.applyBackground();
        });
    }
})(typeof window !== 'undefined' ? window : globalThis);
