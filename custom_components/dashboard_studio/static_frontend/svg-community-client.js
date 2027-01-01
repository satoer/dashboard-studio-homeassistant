/**
 * Community & Personal SVG Library Client (Editor-only, lazy-loaded on demand).
 * Handles Creator Key identity, Homey/HA personal SVG storage, Community API
 * challenge/PoW uploads, online creation restore, and SVG Studio update checks.
 */
(function (global) {
    'use strict';

    const DEFAULT_API_URL = 'https://satoer.com/dashboardstudio/svg-api.php';
    const LS_PROFILE_KEY = 'ds-svg-creator-profile-v1';
    const LS_MY_SVGS_KEY = 'ds-svg-my-library-v1';
    const PROFILE_STORAGE_NAME = '_creator_profile';
    const MANIFEST_TTL_MS = 15 * 60 * 1000;
    const FETCH_TIMEOUT_MS = 9000;

    let sessionKey = '';
    let activeProfile = null;
    let _manifestCache = null;
    let _manifestFetchedAt = 0;
    let _manifestPromise = null;
    let _myOnlineCache = null;
    let _myOnlineFetchedAt = 0;

    /** Compact pure-JS SHA-256 fallback for plain HTTP LAN origins where crypto.subtle is unavailable. */
    function sha256Fallback(ascii) {
        function rightRotate(value, amount) {
            return (value >>> amount) | (value << (32 - amount));
        }
        const maxWord = Math.pow(2, 32);
        const words = [];
        const utf8 = unescape(encodeURIComponent(String(ascii)));
        const asciiBitLength = utf8.length * 8;
        const hash = [];
        const k = [];
        let primeCounter = 0;
        const isComposite = {};
        for (let candidate = 2; primeCounter < 64; candidate++) {
            if (!isComposite[candidate]) {
                for (let i = 0; i < 313; i += candidate) {
                    isComposite[i] = candidate;
                }
                hash[primeCounter] = (Math.pow(candidate, 0.5) * maxWord) | 0;
                k[primeCounter++] = (Math.pow(candidate, 1 / 3) * maxWord) | 0;
            }
        }
        let padded = utf8 + '\x80';
        while (padded.length % 64 - 56) padded += '\x00';
        for (let i = 0; i < padded.length; i++) {
            const j = padded.charCodeAt(i);
            words[i >> 2] |= j << ((3 - i) % 4) * 8;
        }
        words[words.length] = (asciiBitLength / maxWord) | 0;
        words[words.length] = asciiBitLength;

        for (let j = 0; j < words.length;) {
            const w = words.slice(j, j += 16);
            const oldHash = hash.slice(0);
            for (let i = 0; i < 64; i++) {
                const w15 = w[i - 15], w2 = w[i - 2];
                const a = hash[0], e = hash[4];
                const temp1 = hash[7]
                    + (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25))
                    + ((e & hash[5]) ^ ((~e) & hash[6]))
                    + k[i]
                    + (w[i] = (i < 16) ? w[i] : (
                        w[i - 16]
                        + (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3))
                        + w[i - 7]
                        + (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))
                    ) | 0);
                const temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22))
                    + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
                hash.unshift((temp1 + temp2) | 0);
                hash[4] = (hash[4] + temp1) | 0;
                hash.length = 8;
            }
            for (let i = 0; i < 8; i++) {
                hash[i] = (hash[i] + oldHash[i]) | 0;
            }
        }
        let result = '';
        for (let i = 0; i < 8; i++) {
            for (let j = 3; j + 1; j--) {
                const b = (hash[i] >> (j * 8)) & 255;
                result += ((b < 16) ? '0' : '') + b.toString(16);
            }
        }
        return result;
    }

    async function sha256Hex(input) {
        const text = String(input == null ? '' : input);
        if (typeof global.crypto !== 'undefined' && global.crypto.subtle && typeof global.crypto.subtle.digest === 'function' && typeof TextEncoder !== 'undefined') {
            try {
                const buf = new TextEncoder().encode(text);
                const digest = await global.crypto.subtle.digest('SHA-256', buf);
                const arr = Array.from(new Uint8Array(digest));
                return arr.map((b) => b.toString(16).padStart(2, '0')).join('');
            } catch (_e) { /* fall back to pure-JS implementation */ }
        }
        return sha256Fallback(text);
    }

    function fetchWithTimeout(url, options, timeoutMs) {
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const ms = timeoutMs || FETCH_TIMEOUT_MS;
        let timer = null;
        const opts = Object.assign({}, options || {});
        if (controller) {
            opts.signal = controller.signal;
            timer = setTimeout(() => controller.abort(), ms);
        }
        return fetch(url, opts).catch(error => {
            throw new Error(error.name === 'AbortError'
                ? 'SmartSVG Community did not respond within ' + Math.round(ms / 1000) + ' seconds. Refresh the library to check the result before retrying.'
                : 'Could not reach SmartSVG Community. Check your connection and site permissions, then refresh the library.');
        }).finally(() => {
            if (timer) clearTimeout(timer);
        });
    }

    async function communityResponse(response) {
        try {
            return await response.json();
        } catch (_) {
            const hint = response.status === 413 ? 'Reduce the complete SVG file size before uploading.'
                : response.status === 429 ? 'Wait a few minutes before retrying.'
                : 'Check the connection and refresh the library before retrying.';
            throw new Error('SmartSVG Community returned an unreadable response (HTTP ' + response.status + '). ' + hint);
        }
    }

    function getServerStorageProvider() {
        if (typeof global.DataDriverRegistry === 'undefined' || typeof global.StorageRegistry === 'undefined') {
            return null;
        }
        const driverType = typeof global.DataDriverRegistry.getType === 'function' ? global.DataDriverRegistry.getType() : '';
        if (driverType !== 'homey' && driverType !== 'homeassistant') {
            return null;
        }
        const driver = typeof global.DataDriverRegistry.get === 'function' ? global.DataDriverRegistry.get() : null;
        if (!driver || !driver.supportsFileStorage || !driver.socket || !driver.socket.connected) {
            return null;
        }
        return global.StorageRegistry.get('server');
    }

    function readLocalJson(key, fallback) {
        try {
            const raw = global.localStorage ? global.localStorage.getItem(key) : null;
            if (!raw) return fallback;
            const parsed = JSON.parse(raw);
            return parsed != null ? parsed : fallback;
        } catch (_e) {
            return fallback;
        }
    }

    function writeLocalJson(key, value) {
        try {
            if (global.localStorage) {
                global.localStorage.setItem(key, JSON.stringify(value));
            }
        } catch (_e) { /* ignore storage quota errors */ }
    }

    function slugifyId(rawName, fallbackPrefix) {
        const cleaned = String(rawName || '')
            .toLowerCase()
            .replace(/[^a-z0-9_-]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 48);
        return cleaned || ((fallbackPrefix || 'svg') + '-' + Date.now().toString(36));
    }

    function normalizeCreatorKey(rawKey) {
        return String(rawKey || '').trim().toUpperCase();
    }

    function isValidCreatorKey(rawKey) {
        const norm = normalizeCreatorKey(rawKey);
        return norm.length >= 24 && norm.length <= 128 && /^[A-Z0-9\-]+$/.test(norm);
    }

    const SvgCommunityClient = {
        getApiUrl: function () {
            if (global.APP_CONFIG && typeof global.APP_CONFIG.svgLibraryUrl === 'string' && global.APP_CONFIG.svgLibraryUrl.trim()) {
                return global.APP_CONFIG.svgLibraryUrl.trim();
            }
            return DEFAULT_API_URL;
        },

        bindCommunitySort: function (select, session, render) {
            let changed = false;
            const update = () => {
                session.sortMode = select.value || 'updated';
                render();
            };
            const platform = DataDriverRegistry.getPlatform();
            platform.then(driver => driver.getUserSettings()).then(settings => {
                if (changed || session.closed || !['updated', 'newest', 'popular', 'name'].includes(settings.communitySort)) return;
                select.value = settings.communitySort;
                if (session.sortMode !== select.value) update();
            }).catch(() => { select.title = 'Unable to load your sorting preference.'; });
            select.addEventListener('change', async () => {
                changed = true;
                update();
                try {
                    const driver = await platform;
                    const settings = await driver.getUserSettings();
                    settings.communitySort = session.sortMode;
                    await driver.saveUserSettings(settings);
                    select.title = '';
                } catch (err) {
                    select.title = 'Sorting changed for this session only.';
                }
            });
        },

        getUploadStatus: function () {
            const config = global.APP_CONFIG || {};
            const driverType = config.environment || 'local';
            // Homey token protection controls dashboard access. Uploads require a Creator Profile.
            const allowed = driverType === 'homeassistant' || driverType === 'homey';
            return {
                allowed, driverType,
                reason: allowed ? '' : 'Sharing requires Home Assistant or Homey.'
            };
        },

        canUpload: function () {
            return this.getUploadStatus().allowed;
        },

        generateCreatorKey: function () {
            if (typeof global.crypto === 'undefined' || typeof global.crypto.getRandomValues !== 'function') {
                throw new Error('This browser cannot generate a Creator Key. Open Studio in a current browser with crypto.getRandomValues or restore your saved key.');
            }
            const bytes = new Uint8Array(16);
            global.crypto.getRandomValues(bytes);
            const hex = Array.from(bytes).map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join('');
            const groups = hex.match(/.{1,4}/g) || [hex];
            return 'DSK-' + groups.join('-');
        },

        deriveCreatorId: async function (creatorKey) {
            const norm = normalizeCreatorKey(creatorKey);
            if (!norm) return '';
            const digest = await sha256Hex('ds-creator-v1|' + norm);
            return 'cr_' + digest.slice(0, 16);
        },

        isValidCreatorKey: isValidCreatorKey,
        normalizeCreatorKey: normalizeCreatorKey,

        isValidForumUsername: function (name) {
            const s = String(name || '').trim();
            if (!s || s.length > 50 || s.indexOf('..') !== -1) return false;
            return /^[A-Za-z0-9_.-]+$/.test(s);
        },

        _rememberBrowserProfile: function (displayName, creatorKey, contact) {
            const key = normalizeCreatorKey(creatorKey);
            if (!isValidCreatorKey(key)) return;
            try {
                global.localStorage.setItem(LS_PROFILE_KEY, JSON.stringify({
                    displayName: String(displayName || '').trim(),
                    creatorKey: key,
                    contactHomey: !!(contact && contact.homey),
                    contactHomeAssistant: !!(contact && contact.homeAssistant)
                }));
            } catch (err) { /* private browsing */ }
        },

        loadProfile: async function () {
            const platform = await DataDriverRegistry.getPlatform();
            if (platform.supportsSecureStorage) {
                let profile = await platform.getCreatorProfile();
                const legacy = this.legacyProfile();
                if (legacy && (!profile || !profile.hasCreatorKey)) {
                    try {
                        const name = (profile && profile.displayName) || legacy.displayName || '';
                        const extra = {
                            contactHomey: !!(legacy.contactHomey),
                            contactHomeAssistant: !!(legacy.contactHomeAssistant)
                        };
                        profile = await platform.saveCredential('creatorKey', legacy.creatorKey, name, extra);
                    } catch (err) {
                        console.warn('Could not store the browser Creator Key on this installation.', err);
                    }
                }
                if (!activeProfile || activeProfile.creatorId !== (profile && profile.creatorId)) _myOnlineCache = null;
                activeProfile = {
                    displayName: (profile && profile.displayName) || '',
                    creatorId: (profile && profile.creatorId) || '',
                    hasCreatorKey: !!(profile && profile.hasCreatorKey),
                    contactHomey: !!(profile && profile.contactHomey),
                    contactHomeAssistant: !!(profile && profile.contactHomeAssistant)
                };
                sessionKey = '';
            } else {
                const settings = await platform.getUserSettings();
                const legacy = this.legacyProfile();
                if (!sessionKey && legacy) sessionKey = legacy.creatorKey;
                let displayName = settings.displayName || '';
                if (!displayName && legacy && legacy.displayName) {
                    displayName = legacy.displayName;
                    try {
                        settings.displayName = displayName;
                        await platform.saveUserSettings(settings);
                    } catch (err) { /* the name still shows for this visit */ }
                }
                const contactHomey = typeof settings.contactHomey === 'boolean'
                    ? settings.contactHomey
                    : !!(legacy && legacy.contactHomey);
                const contactHomeAssistant = typeof settings.contactHomeAssistant === 'boolean'
                    ? settings.contactHomeAssistant
                    : !!(legacy && legacy.contactHomeAssistant);
                activeProfile = {
                    displayName: displayName,
                    creatorId: sessionKey ? await this.deriveCreatorId(sessionKey) : '',
                    hasCreatorKey: !!sessionKey,
                    sessionOnly: true,
                    contactHomey: contactHomey,
                    contactHomeAssistant: contactHomeAssistant
                };
            }
            await this._clearMigratedKey(activeProfile);
            return activeProfile;
        },

        _clearMigratedKey: async function (profile) {
            if (!profile.hasCreatorKey || profile.sessionOnly) return;
            const old = this.legacyProfile();
            if (old && await this.deriveCreatorId(old.creatorKey) === profile.creatorId) {
                try { global.localStorage.removeItem(LS_PROFILE_KEY); }
                catch (err) { console.warn('Could not clear the old browser profile.'); }
            }
        },

        legacyProfile: function () {
            const old = readLocalJson(LS_PROFILE_KEY, null);
            return old && isValidCreatorKey(old.creatorKey) ? old : null;
        },

        saveProfile: async function (profile) {
            const displayName = String(profile.displayName || '').trim().slice(0, 50);
            const key = normalizeCreatorKey(profile.creatorKey);
            const contactHomey = typeof profile.contactHomey === 'boolean'
                ? profile.contactHomey
                : !!(activeProfile && activeProfile.contactHomey);
            const contactHomeAssistant = typeof profile.contactHomeAssistant === 'boolean'
                ? profile.contactHomeAssistant
                : !!(activeProfile && activeProfile.contactHomeAssistant);
            if ((contactHomey || contactHomeAssistant) && !this.isValidForumUsername(displayName)) {
                throw new Error('To enable forum contact links, use your exact forum username (letters, numbers, _, ., or - with no spaces).');
            }
            if (key && !isValidCreatorKey(key)) throw new Error('Check the full Creator Key against your backup. Use 24–128 letters, digits or hyphens. Keep the key private.');
            const platform = await DataDriverRegistry.getPlatform();
            if (platform.supportsSecureStorage) {
                const saved = await platform.saveCredential('creatorKey', key, displayName, {
                    contactHomey: contactHomey,
                    contactHomeAssistant: contactHomeAssistant
                });
                activeProfile = {
                    displayName: (saved && saved.displayName) || '',
                    creatorId: (saved && saved.creatorId) || '',
                    hasCreatorKey: !!(saved && saved.hasCreatorKey),
                    contactHomey: !!(saved && saved.contactHomey),
                    contactHomeAssistant: !!(saved && saved.contactHomeAssistant)
                };
                sessionKey = '';
                await this._clearMigratedKey(activeProfile);
            } else {
                if (!key && !sessionKey) throw new Error('Enter or generate a Creator Key first.');
                const settings = await platform.getUserSettings();
                settings.displayName = displayName;
                settings.contactHomey = contactHomey;
                settings.contactHomeAssistant = contactHomeAssistant;
                await platform.saveUserSettings(settings);
                sessionKey = key || sessionKey;
                this._rememberBrowserProfile(displayName, sessionKey, {
                    homey: contactHomey,
                    homeAssistant: contactHomeAssistant
                });
                activeProfile = {
                    displayName: displayName,
                    creatorId: await this.deriveCreatorId(sessionKey),
                    hasCreatorKey: true,
                    sessionOnly: true,
                    contactHomey: contactHomey,
                    contactHomeAssistant: contactHomeAssistant
                };
            }
            _myOnlineCache = null;
            return activeProfile;
        },

        _creatorAction: async function (action, payload, overrideKey) {
            const platform = await DataDriverRegistry.getPlatform();
            const key = normalizeCreatorKey(overrideKey || (platform.supportsSecureStorage ? '' : sessionKey));
            if (!key && platform.supportsSecureStorage && activeProfile && activeProfile.hasCreatorKey) {
                return platform.creatorRequest(action, payload);
            }
            if (!key && action !== 'check_name') throw new Error('Restore or generate a Creator Key in SmartSVG Community before continuing.');
            const headers = { 'Content-Type': 'application/json' };
            if (isValidCreatorKey(key)) headers['X-DS-Creator-Key'] = key;
            const response = await fetchWithTimeout(DEFAULT_API_URL + '?action=' + action, {
                method: 'POST', headers, redirect: 'error', body: JSON.stringify(payload)
            }, 20000);
            return communityResponse(response);
        },

        formatBackupText: function (profile) {
            const p = profile || {};
            return [
                'Dashboard Studio - SmartSVG Creator Profile Backup',
                '==============================================',
                'Keep this file in a safe place. You need your Display Name and Creator Key',
                'to update your shared widgets or restore them on another Dashboard Studio install.',
                '',
                'Display Name: ' + (p.displayName || ''),
                'Creator ID:   ' + (p.creatorId || ''),
                'Creator Key:  ' + (p.creatorKey || ''),
                'Created At:   ' + (p.createdAt || new Date().toISOString()),
                ''
            ].join('\n');
        },

        parseBackupText: function (rawText) {
            const text = String(rawText || '').trim();
            if (!text) return null;
            if (text.charAt(0) === '{') {
                try {
                    const obj = JSON.parse(text);
                    if (obj && obj.creatorKey) {
                        return {
                            displayName: String(obj.displayName || '').trim(),
                            creatorKey: normalizeCreatorKey(obj.creatorKey)
                        };
                    }
                } catch (_e) { /* fall through to line parser */ }
            }
            const nameMatch = text.match(/Display Name\s*:\s*(.+)/i);
            const keyMatch = text.match(/Creator Key\s*:\s*([A-Za-z0-9\-]+)/i);
            if (keyMatch) {
                return {
                    displayName: nameMatch ? nameMatch[1].trim() : '',
                    creatorKey: normalizeCreatorKey(keyMatch[1])
                };
            }
            if (isValidCreatorKey(text)) {
                return { displayName: '', creatorKey: normalizeCreatorKey(text) };
            }
            return null;
        },

        // ------------------------------------------------------------------
        // Personal "My SVGs" Storage (Homey / HA server + localStorage fallback)
        // ------------------------------------------------------------------
        listLocalSvgs: async function () {
            const provider = getServerStorageProvider();
            if (provider) {
                try {
                    const rows = await provider.list('smartsvgs');
                    const items = (Array.isArray(rows) ? rows : []).filter((r) => r && r.name !== PROFILE_STORAGE_NAME).map((r) => ({
                        id: String(r.name),
                        name: String(r.displayName || r.name),
                        categories: Array.isArray(r.categories) ? r.categories : [],
                        updatedAt: String(r.updatedAt || ''),
                        library: (r.library && typeof r.library === 'object') ? r.library : null,
                        storageScope: 'server'
                    }));
                    return items;
                } catch (_e) { /* fallback to localStorage below */ }
            }
            const store = readLocalJson(LS_MY_SVGS_KEY, {});
            return Object.keys(store).map((id) => {
                const it = store[id] || {};
                return {
                    id: id,
                    name: String(it.name || id),
                    description: String(it.description || ''),
                    categories: Array.isArray(it.categories) ? it.categories : [],
                    tags: Array.isArray(it.tags) ? it.tags : [],
                    updatedAt: String(it.updatedAt || ''),
                    library: (it.library && typeof it.library === 'object') ? it.library : null,
                    storageScope: 'browser'
                };
            }).sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
        },

        loadLocalSvg: async function (id) {
            if (!id) return null;
            const provider = getServerStorageProvider();
            if (provider) {
                try {
                    const data = await provider.load('smartsvgs', id);
                    if (data && typeof data === 'object' && data.svgCode) {
                        return data;
                    }
                } catch (_e) { /* check browser store fallback */ }
            }
            const store = readLocalJson(LS_MY_SVGS_KEY, {});
            return store[id] || null;
        },

        saveLocalSvg: async function (entry) {
            const data = entry || {};
            const parsed = (typeof SmartSvgWidget !== 'undefined' && typeof SmartSvgWidget.parseSvgBlueprint === 'function')
                ? SmartSvgWidget.parseSvgBlueprint(data.svgCode || '')
                : null;
            const bpMeta = (parsed && parsed.blueprint && parsed.blueprint.meta) ? parsed.blueprint.meta : {};
            const name = String(data.name || bpMeta.name || 'SmartSVG').trim();
            const lib = data.library || bpMeta.library || null;
            const preferredId = data.id || (lib && lib.id ? lib.id : slugifyId(name, 'my-svg'));
            let safeId = slugifyId(preferredId, 'my-svg');
            if (safeId === PROFILE_STORAGE_NAME) {
                safeId = 'svg_creator_profile';
            }

            const record = {
                id: safeId,
                name: name,
                description: String(data.description != null ? data.description : (bpMeta.description || '')),
                categories: Array.isArray(data.categories) ? data.categories : (Array.isArray(bpMeta.categories) ? bpMeta.categories : []),
                tags: Array.isArray(data.tags) ? data.tags : (Array.isArray(bpMeta.tags) ? bpMeta.tags : []),
                author: String(data.author || bpMeta.author || ''),
                updatedAt: String(data.updatedAt || new Date().toISOString()),
                library: lib,
                svgCode: String(data.svgCode || '')
            };

            const provider = getServerStorageProvider();
            if (provider) {
                await provider.save('smartsvgs', safeId, record);
            } else {
                const store = readLocalJson(LS_MY_SVGS_KEY, {});
                store[safeId] = record;
                writeLocalJson(LS_MY_SVGS_KEY, store);
            }
            return record;
        },

        deleteLocalSvg: async function (id) {
            if (!id || String(id) === PROFILE_STORAGE_NAME) return;
            const provider = getServerStorageProvider();
            if (provider) {
                await provider.delete('smartsvgs', id);
                return;
            }
            const store = readLocalJson(LS_MY_SVGS_KEY, {});
            delete store[id];
            writeLocalJson(LS_MY_SVGS_KEY, store);
        },

        // ------------------------------------------------------------------
        // Community API & Challenge/PoW Handshake
        // ------------------------------------------------------------------
        _getTelemetryMeta: function () {
            const driverType = (typeof global.DataDriverRegistry !== 'undefined' && typeof global.DataDriverRegistry.getType === 'function')
                ? (global.DataDriverRegistry.getType() || 'demo')
                : 'demo';
            const appVersion = (typeof global.DASHBOARD_VERSION === 'string') ? global.DASHBOARD_VERSION.trim() : '';
            const cached = activeProfile;
            const displayName = (cached && typeof cached.displayName === 'string') ? cached.displayName.trim().slice(0, 50) : '';
            const creatorId = (cached && typeof cached.creatorId === 'string') ? cached.creatorId.trim().slice(0, 32) : '';
            return {
                platform: driverType,
                appVersion: appVersion,
                displayName: displayName,
                creatorId: creatorId
            };
        },

        _buildTelemetryQuery: function () {
            const meta = this._getTelemetryMeta();
            const params = [];
            if (meta.platform) params.push('p=' + encodeURIComponent(meta.platform));
            if (meta.appVersion) params.push('v=' + encodeURIComponent(meta.appVersion));
            if (meta.displayName) params.push('u=' + encodeURIComponent(meta.displayName));
            if (meta.creatorId) params.push('cid=' + encodeURIComponent(meta.creatorId));
            return params.length ? ('&' + params.join('&')) : '';
        },

        fetchManifest: async function (force) {
            const now = Date.now();
            if (!force && _manifestCache && (now - _manifestFetchedAt) < MANIFEST_TTL_MS) {
                return _manifestCache;
            }
            if (!force && _manifestPromise) {
                return _manifestPromise;
            }
            const url = this.getApiUrl() + '?action=manifest' + this._buildTelemetryQuery();
            _manifestPromise = fetchWithTimeout(url, { method: 'GET' })
                .then((res) => {
                    if (!res.ok) throw new Error('Library request failed (HTTP ' + res.status + '). Try Refresh later.');
                    return communityResponse(res);
                })
                .then((data) => {
                    const out = {
                        items: (data && Array.isArray(data.items)) ? data.items : [],
                        capabilities: (data && data.capabilities) ? data.capabilities : { uploadsEnabled: true, moderationRequired: false, creatorDelete: false },
                        offline: false,
                        error: ''
                    };
                    _manifestCache = out;
                    _manifestFetchedAt = Date.now();
                    return out;
                })
                .catch((err) => {
                    return {
                        items: _manifestCache ? _manifestCache.items : [],
                        capabilities: _manifestCache ? _manifestCache.capabilities : { uploadsEnabled: true, moderationRequired: false, creatorDelete: false },
                        offline: true,
                        error: (err && err.message) ? err.message : 'Unable to reach SmartSVG Community.'
                    };
                })
                .finally(() => {
                    _manifestPromise = null;
                });
            return _manifestPromise;
        },

        fetchCommunitySvg: async function (id, track) {
            const url = this.getApiUrl() + '?action=svg&id=' + encodeURIComponent(id) + (track ? '&track=1' : '') + this._buildTelemetryQuery();
            const res = await fetchWithTimeout(url, { method: 'GET' });
            const data = await communityResponse(res);
            if (!res.ok || !data || !data.success) {
                throw new Error((data && data.message) || ('The library could not load this widget (HTTP ' + res.status + '). Refresh the list and choose an available version.'));
            }
            return data;
        },

        checkDisplayName: async function (displayName, overrideCreatorKey) {
            const clean = String(displayName || '').trim();
            if (clean.length < 2) {
                return { available: false, ownedByYou: false, offline: false, message: 'Display Name must be at least 2 characters.' };
            }
            try {
                const tMeta = this._getTelemetryMeta();
                const data = await this._creatorAction('check_name', {
                    displayName: clean, platform: tMeta.platform, appVersion: tMeta.appVersion
                }, overrideCreatorKey);
                if (!data || !data.success) {
                    return { available: true, ownedByYou: false, offline: true, message: '' };
                }
                return {
                    available: !!data.available,
                    ownedByYou: !!data.ownedByYou,
                    offline: false,
                    message: String(data.message || '')
                };
            } catch (_e) {
                return { available: true, ownedByYou: false, offline: true, message: '' };
            }
        },

        _solveProofOfWork: async function (salt, difficulty) {
            const diff = Math.max(0, Math.min(4, Number(difficulty) || 0));
            if (diff === 0) return '0';
            const prefix = '0'.repeat(diff);
            let nonce = 0;
            while (nonce < 2000000) {
                const candidate = nonce.toString(36);
                const digest = await sha256Hex(salt + ':' + candidate);
                if (digest.slice(0, diff) === prefix) {
                    return candidate;
                }
                nonce += 1;
                if ((nonce % 2000) === 0) {
                    await new Promise((resolve) => setTimeout(resolve, 0));
                }
            }
            throw new Error('Upload verification could not finish. Refresh the community library and try sharing again.');
        },

        uploadToCommunity: async function (opts) {
            const uploadGate = this.getUploadStatus();
            if (!uploadGate.allowed) {
                throw new Error(uploadGate.reason);
            }
            const profile = opts.profile || await this.loadProfile();
            if (!profile || !profile.displayName || !profile.hasCreatorKey) {
                throw new Error('Open SmartSVG Community and set your Display Name. Generate a Creator Key or restore the original key from your backup.');
            }

            const tMeta = this._getTelemetryMeta();
            const chData = await this._creatorAction('challenge', { platform: tMeta.platform, appVersion: tMeta.appVersion });
            if (!chData || !chData.success || !chData.challenge) {
                throw new Error((chData && chData.message) || 'The server did not start upload verification. Check your connection and retry sharing.');
            }
            const nonce = await this._solveProofOfWork(chData.challenge.salt, chData.challenge.difficulty);

            const canLink = this.isValidForumUsername(profile.displayName);
            const payload = {
                challengeToken: chData.challenge.token,
                nonce: nonce,
                displayName: profile.displayName,
                contact: {
                    homey: !!(canLink && profile.contactHomey),
                    homeAssistant: !!(canLink && profile.contactHomeAssistant)
                },
                widgetId: opts.widgetId || '',
                svg: opts.svg || '',
                setupConfirmed: opts.setupConfirmed === true,
                name: opts.name || '',
                description: opts.description || '',
                categories: Array.isArray(opts.categories) ? opts.categories : [],
                tags: Array.isArray(opts.tags) ? opts.tags : [],
                changeNote: opts.changeNote || '',
                basedOn: opts.basedOn || null,
                platform: tMeta.platform,
                appVersion: tMeta.appVersion
            };

            const upData = await this._creatorAction('upload', payload);
            if (!upData || !upData.success) throw new Error((upData && upData.message) || 'The server did not confirm the upload. Refresh the library to check whether the widget appeared before trying again.');

            _manifestCache = null;
            _manifestFetchedAt = 0;
            _myOnlineCache = null;
            return upData;
        },

        fetchMyOnlineWidgets: async function (includeSvg, overrideProfile, force) {
            const profile = overrideProfile || await this.loadProfile();
            if (!profile || !profile.hasCreatorKey) {
                return [];
            }
            if (!includeSvg && !force && _myOnlineCache && (Date.now() - _myOnlineFetchedAt) < 120000) {
                return _myOnlineCache;
            }
            const tMeta = this._getTelemetryMeta();
            const data = await this._creatorAction('creator_widgets', {
                include_svg: !!includeSvg, platform: tMeta.platform, appVersion: tMeta.appVersion
            });
            if (!data || !data.success) {
                throw new Error((data && data.message) || 'The server could not list your widgets. Check the connection and restore the original Creator Key if you changed devices.');
            }
            const items = Array.isArray(data.items) ? data.items : [];
            if (!includeSvg) {
                _myOnlineCache = items;
                _myOnlineFetchedAt = Date.now();
            }
            return items;
        },

        restoreFromOnline: async function (overrideProfile) {
            const onlineItems = await this.fetchMyOnlineWidgets(true, overrideProfile);
            const existing = await this.listLocalSvgs();
            const byLocalId = Object.create(null);
            for (let i = 0; i < existing.length; i++) {
                byLocalId[existing[i].id] = existing[i];
                if (existing[i].library && existing[i].library.id) {
                    byLocalId[existing[i].library.id] = existing[i];
                }
            }

            let restored = 0;
            let updated = 0;
            let skipped = 0;

            for (let i = 0; i < onlineItems.length; i++) {
                const item = onlineItems[i];
                if (!item || !item.svg) {
                    skipped += 1;
                    continue;
                }
                const prev = byLocalId[item.id];
                const prevVer = prev && prev.library ? Number(prev.library.version || 0) : 0;
                const nextVer = Number(item.version || 1);
                if (prev && prevVer >= nextVer) {
                    skipped += 1;
                    continue;
                }
                await this.saveLocalSvg({
                    id: item.id,
                    name: item.name,
                    description: item.description,
                    categories: item.categories,
                    tags: item.tags,
                    author: item.author,
                    updatedAt: item.updatedAt,
                    library: {
                        source: 'community',
                        id: item.id,
                        creatorId: item.creatorId,
                        version: item.version,
                        updatedAt: item.updatedAt,
                        contentHash: item.contentHash
                    },
                    svgCode: item.svg
                });
                if (prev) updated += 1;
                else restored += 1;
            }

            return {
                total: onlineItems.length,
                restored: restored,
                updated: updated,
                skipped: skipped
            };
        },

        /** Resolves the highest online version for a community widget (including pending revisions). */
        fetchOnlineWidgetVersion: async function (widgetId, fallbackVersion, overrideProfile) {
            const localVer = Math.max(1, Number(fallbackVersion) || 1);
            if (!widgetId) {
                return { version: localVer, remoteVersion: 0, pendingVersion: 0, status: '', online: false };
            }
            try {
                const mine = await this.fetchMyOnlineWidgets(false, overrideProfile, true);
                const match = Array.isArray(mine) ? mine.find((item) => item && item.id === widgetId) : null;
                if (match) {
                    const pendingVer = Number(match.pendingVersion) || 0;
                    const remoteVer = Math.max(Number(match.version) || 0, pendingVer);
                    return {
                        version: Math.max(remoteVer, localVer),
                        remoteVersion: remoteVer,
                        pendingVersion: pendingVer,
                        status: String(match.status || 'published'),
                        online: true
                    };
                }
            } catch (_e) { /* fall back to public manifest */ }
            try {
                const manifest = await this.fetchManifest(true);
                if (manifest && !manifest.offline && Array.isArray(manifest.items)) {
                    const pub = manifest.items.find((it) => it && it.id === widgetId);
                    if (pub) {
                        const remoteVer = Number(pub.version) || 0;
                        return {
                            version: Math.max(remoteVer, localVer),
                            remoteVersion: remoteVer,
                            pendingVersion: 0,
                            status: 'published',
                            online: true
                        };
                    }
                }
            } catch (_e) { /* fall back to local version */ }
            return { version: localVer, remoteVersion: 0, pendingVersion: 0, status: '', online: false };
        },

        /** Modular creator delete hook (enabled only when server capability creatorDelete is true). */
        deleteFromCommunity: async function (widgetId, overrideProfile) {
            const profile = overrideProfile || await this.loadProfile();
            if (!profile || !profile.hasCreatorKey) {
                throw new Error('Restore your original Creator Key in SmartSVG Community to delete this widget.');
            }
            const tMeta = this._getTelemetryMeta();
            const data = await this._creatorAction('creator_delete', {
                widgetId: widgetId, platform: tMeta.platform, appVersion: tMeta.appVersion
            });
            if (!data || !data.success) {
                throw new Error((data && data.message) || 'The server did not confirm deletion. Refresh the library and check that you are using the original creator profile.');
            }
            _manifestCache = null;
            _myOnlineCache = null;
            return data;
        },

        // ------------------------------------------------------------------
        // SVG Studio Update Check & Binding Diff
        // ------------------------------------------------------------------
        computeMarkupHash: async function (svgCode) {
            const clean = String(svgCode || '')
                .replace(/\r\n|\r/g, '\n')
                .replace(/^\s*<\?xml\b[^>]*\?>\s*/i, '')
                .replace(/<metadata\b[^>]*\bid\s*=\s*["']ds-svg-config["'][^>]*>[\s\S]*?<\/metadata>\s*/gi, '')
                .replace(/>\s+</g, '><')
                .trim();
            if (!clean) return '';
            const setup = SmartSvgWidget.parseSvgBlueprint(svgCode).blueprint.setup;
            const digest = await sha256Hex(clean + (setup ? '\n' + JSON.stringify(setup) : ''));
            return digest.slice(0, 16);
        },

        checkForUpdate: async function (svgCode) {
            if (typeof SmartSvgWidget === 'undefined' || typeof SmartSvgWidget.parseSvgBlueprint !== 'function') {
                return null;
            }
            const parsed = SmartSvgWidget.parseSvgBlueprint(svgCode || '');
            const lib = parsed && parsed.blueprint && parsed.blueprint.meta ? parsed.blueprint.meta.library : null;
            if (!lib || lib.source !== 'community' || !lib.id) {
                return null;
            }
            const manifest = await this.fetchManifest(false);
            if (!manifest || !Array.isArray(manifest.items)) return null;
            const remote = manifest.items.find((it) => it && it.id === lib.id);
            if (!remote) return null;

            const localVer = Number(lib.version || 1);
            const remoteVer = Number(remote.version || 1);
            if (!(remoteVer > localVer)) {
                return { hasUpdate: false, remote: remote, localVersion: localVer, remoteVersion: remoteVer };
            }

            let locallyModified = false;
            if (lib.contentHash) {
                const currentHash = await this.computeMarkupHash(svgCode);
                if (currentHash && currentHash !== lib.contentHash) {
                    locallyModified = true;
                }
            }

            return {
                hasUpdate: true,
                remote: remote,
                localVersion: localVer,
                remoteVersion: remoteVer,
                locallyModified: locallyModified,
                changeNote: (Array.isArray(remote.changeHistory) && remote.changeHistory[0] && remote.changeHistory[0].note)
                    ? remote.changeHistory[0].note
                    : '',
                changeHistory: Array.isArray(remote.changeHistory) ? remote.changeHistory : []
            };
        },

        diffBlueprintBindings: function (oldBp, newBp, widget) {
            const oldInputs = new Set((oldBp && Array.isArray(oldBp.inputs) ? oldBp.inputs : []).map((i) => i && i.id).filter(Boolean));
            const newInputs = new Set((newBp && Array.isArray(newBp.inputs) ? newBp.inputs : []).map((i) => i && i.id).filter(Boolean));
            const newColors = new Set((newBp && Array.isArray(newBp.colors) ? newBp.colors : []).map((c) => c && c.id).filter(Boolean));

            const bindings = (widget && widget.bindings && typeof widget.bindings === 'object') ? widget.bindings : {};
            const overrides = (widget && widget.overrides && typeof widget.overrides === 'object') ? widget.overrides : {};

            const includeRows = (bp, inputs, colors) => {
                for (const r of (bp && bp.repeaters) || []) {
                    for (const row of SvgRows.rows(r, overrides, false)) {
                        const local = SvgRows.scope(r, row.id);
                        local.inputs.forEach(i => inputs.add(i.id));
                        if (colors) local.colors.forEach(c => colors.add(c.id));
                    }
                }
            };
            includeRows(oldBp, oldInputs);
            includeRows(newBp, newInputs, newColors);
            let keptTopics = 0;
            let droppedTopics = 0;
            let keptColors = 0;

            Object.keys(bindings).forEach((k) => {
                if (k.indexOf('svgIn_') === 0) {
                    const id = k.slice(6);
                    if (newInputs.has(id)) keptTopics += 1;
                    else droppedTopics += 1;
                } else if (k.indexOf('svgCol_') === 0) {
                    const id = k.slice(7);
                    if (newColors.has(id)) keptTopics += 1;
                    else droppedTopics += 1;
                }
            });

            Object.keys(overrides).forEach((k) => {
                if (k.indexOf('svgCol_') === 0 && newColors.has(k.slice(7))) {
                    keptColors += 1;
                }
            });

            let addedInputs = 0;
            newInputs.forEach((id) => {
                if (!oldInputs.has(id)) addedInputs += 1;
            });

            return {
                keptTopics: keptTopics,
                droppedTopics: droppedTopics,
                keptColors: keptColors,
                addedInputs: addedInputs
            };
        }
    };

    global.SvgCommunityClient = SvgCommunityClient;
})(typeof window !== 'undefined' ? window : this);
