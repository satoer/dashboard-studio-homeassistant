/**
 * Editor shell wash, also used around the canvas in the viewer.
 * Animated uses the theme Background and Background Accent.
 * Tinted Animation uses the chosen Base and Accent.
 * Viewer runtime: no ?? or optional chaining.
 */
(function (root) {
    'use strict';

    var BACKGROUND_KEYS = {
        editorBackground: true,
        editorBackgroundFlatColor: true,
        editorBackgroundTintBase: true,
        editorBackgroundTintAccent: true,
        editorBackgroundImage: true,
        editorBackgroundFit: true,
        editorBackgroundDim: true
    };

    var CLEAR_VARS = [
        '--bg-base', '--blob-1', '--blob-2', '--blob-3', '--blob-4',
        '--editor-bg-color', '--editor-bg-image', '--editor-bg-size',
        '--editor-bg-repeat', '--editor-bg-dim'
    ];

    var EditorBackground = {
        shouldRepaint: function (keys) {
            if (!keys || !keys.length) return false;
            var themeChanged = false;
            var direct = false;
            var i;
            for (i = 0; i < keys.length; i++) {
                if (BACKGROUND_KEYS[keys[i]]) direct = true;
                if (keys[i] === 'theme' || keys[i] === 'themeColors') themeChanged = true;
            }
            if (direct) return true;
            if (!themeChanged || typeof MASTER_SETTINGS === 'undefined' || !MASTER_SETTINGS) return false;
            var mode = MASTER_SETTINGS.editorBackground || 'animated';
            if (mode === 'animated') return true;
            if (mode === 'flat') return this._isThemeToken(MASTER_SETTINGS.editorBackgroundFlatColor);
            if (mode === 'tinted') {
                return this._isThemeToken(MASTER_SETTINGS.editorBackgroundTintBase)
                    || this._isThemeToken(MASTER_SETTINGS.editorBackgroundTintAccent);
            }
            return false;
        },

        /**
         * Viewer has no editor preference module. User settings still lead for this wash.
         * A missing store keeps the colors already loaded from the dashboard file.
         */
        adoptUserSettings: async function () {
            var prefs = null;
            try {
                if (typeof DataDriverRegistry === 'undefined' || typeof DataDriverRegistry.getPlatform !== 'function') {
                    throw new Error('Platform unavailable');
                }
                var host = await DataDriverRegistry.getPlatform();
                prefs = await host.getUserSettings();
            } catch (e) {
                this.apply();
                return;
            }
            var editor = prefs && prefs.editor && typeof prefs.editor === 'object' && !Array.isArray(prefs.editor)
                ? prefs.editor
                : null;
            var patch = {};
            var key;
            if (editor) {
                for (key in BACKGROUND_KEYS) {
                    if (!Object.prototype.hasOwnProperty.call(editor, key)) continue;
                    var clean = this.sanitize(key, editor[key]);
                    if (clean === undefined) continue;
                    patch[key] = clean;
                }
            }
            if (Object.keys(patch).length && typeof Dashboard !== 'undefined' && typeof Dashboard.updateGlobal === 'function') {
                Dashboard.updateGlobal(patch, true, true);
                return;
            }
            this.apply();
        },

        sanitize: function (key, value) {
            if (key === 'editorBackground') {
                return value === 'animated' || value === 'tinted' || value === 'flat' || value === 'image' ? value : undefined;
            }
            if (key === 'editorBackgroundFlatColor' || key === 'editorBackgroundTintBase' || key === 'editorBackgroundTintAccent') {
                return this._cssColor(value) ? String(value).trim() : undefined;
            }
            if (key === 'editorBackgroundImage') {
                if (typeof value !== 'string') return undefined;
                var trimmed = value.trim();
                if (trimmed.length > 4000) return undefined;
                if (/^javascript:/i.test(trimmed)) return undefined;
                return trimmed;
            }
            if (key === 'editorBackgroundFit') {
                return value === 'contain' || value === 'cover' || value === 'tile' ? value : undefined;
            }
            if (key === 'editorBackgroundDim') {
                var n = Math.round(Number(value));
                if (!isFinite(n)) return undefined;
                if (n < 0) return 0;
                if (n > 80) return 80;
                return n;
            }
            return undefined;
        },

        /**
         * Base is the wash. Accent is the largest moving shape.
         * The other shapes mix the two so both colors stay visible.
         */
        tintStops: function (baseColor, accentColor) {
            var baseCss = this._cssColor(baseColor) || '#102447';
            var accentCss = this._cssColor(accentColor) || '#020C1F';
            var base = this._parseColor(baseCss);
            var accent = this._parseColor(accentCss);
            if (!base || !accent) {
                return { base: baseCss, b1: accentCss, b2: accentCss, b3: baseCss, b4: baseCss };
            }
            return {
                base: baseCss,
                b1: this._shiftLightness(accent, 10),
                b2: accentCss,
                b3: this._mixRgb(accent, base, 0.42),
                b4: this._shiftLightness(base, -6)
            };
        },

        apply: function (preview) {
            if (typeof document === 'undefined' || !document.body) return;
            this._ensureMesh();
            if (!document.querySelector('.editor-mesh-bg')) return;
            var body = document.body;
            var mode = (typeof MASTER_SETTINGS !== 'undefined' && MASTER_SETTINGS.editorBackground) || 'animated';
            var pick = preview && typeof preview === 'object' ? preview : null;
            var settings = typeof MASTER_SETTINGS !== 'undefined' ? MASTER_SETTINGS : null;
            var flatChosen = pick && pick.flat != null ? pick.flat : (settings ? settings.editorBackgroundFlatColor : '');
            var baseChosen = pick && pick.base != null ? pick.base : (settings ? settings.editorBackgroundTintBase : '');
            var accentChosen = pick && pick.accent != null ? pick.accent : (settings ? settings.editorBackgroundTintAccent : '');
            var i;
            body.classList.remove('editor-bg-flat', 'editor-bg-image', 'editor-bg-tinted', 'editor-bg-animated');
            for (i = 0; i < CLEAR_VARS.length; i++) body.style.removeProperty(CLEAR_VARS[i]);
            if (mode === 'flat') {
                body.classList.add('editor-bg-flat');
                var flat = this._paintColor(flatChosen) || '#0e5a75';
                body.style.setProperty('--editor-bg-color', flat);
                body.style.setProperty('--bg-base', flat);
                return;
            }
            if (mode === 'image') {
                body.classList.add('editor-bg-image');
                var url = String((settings && settings.editorBackgroundImage) || '').trim();
                if (typeof Dashboard !== 'undefined' && typeof Dashboard._resolveAssetUrl === 'function') {
                    url = Dashboard._resolveAssetUrl(url) || '';
                }
                var cssUrl = this._cssUrl(url);
                if (cssUrl) body.style.setProperty('--editor-bg-image', cssUrl);
                var fit = (settings && settings.editorBackgroundFit) || 'contain';
                if (fit === 'tile') {
                    body.style.setProperty('--editor-bg-size', 'auto');
                    body.style.setProperty('--editor-bg-repeat', 'repeat');
                } else if (fit === 'cover') {
                    body.style.setProperty('--editor-bg-size', 'cover');
                    body.style.setProperty('--editor-bg-repeat', 'no-repeat');
                } else {
                    body.style.setProperty('--editor-bg-size', 'contain');
                    body.style.setProperty('--editor-bg-repeat', 'no-repeat');
                }
                var dim = Math.round(Number(settings && settings.editorBackgroundDim));
                if (!isFinite(dim)) dim = 35;
                if (dim < 0) dim = 0;
                if (dim > 80) dim = 80;
                body.style.setProperty('--editor-bg-dim', String(dim / 100));
                return;
            }
            if (mode === 'animated') {
                baseChosen = '@background';
                accentChosen = '@backgroundAccent';
            }
            if (mode === 'animated' || mode === 'tinted') {
                body.classList.add(mode === 'animated' ? 'editor-bg-animated' : 'editor-bg-tinted');
                var stops = this.tintStops(
                    this._paintColor(baseChosen) || (mode === 'animated' ? '#102447' : '#071024'),
                    this._paintColor(accentChosen) || (mode === 'animated' ? '#020C1F' : '#0e5a75')
                );
                body.style.setProperty('--editor-bg-color', stops.base);
                body.style.setProperty('--bg-base', stops.base);
                body.style.setProperty('--blob-1', stops.b1);
                body.style.setProperty('--blob-2', stops.b2);
                body.style.setProperty('--blob-3', stops.b3);
                body.style.setProperty('--blob-4', stops.b4);
            }
        },

        _ensureMesh: function () {
            if (!document.body || typeof document.createElement !== 'function') return;
            if (document.querySelector('.editor-mesh-bg')) return;
            var mesh = document.createElement('div');
            mesh.className = 'editor-mesh-bg';
            mesh.setAttribute('aria-hidden', 'true');
            var i;
            for (i = 1; i <= 4; i++) {
                var blob = document.createElement('div');
                blob.className = 'editor-mesh-blob blob-' + i;
                mesh.appendChild(blob);
            }
            if (document.body.firstChild) document.body.insertBefore(mesh, document.body.firstChild);
            else document.body.appendChild(mesh);
        },

        _isThemeToken: function (value) {
            if (typeof MasterLayout !== 'undefined' && typeof MasterLayout.isThemeTokenReference === 'function') {
                return MasterLayout.isThemeTokenReference(value) === true;
            }
            return /^@[a-z][a-z0-9]*$/i.test(String(value || '').trim());
        },

        _paintColor: function (value) {
            var v = value;
            if (typeof Dashboard !== 'undefined' && typeof Dashboard.resolveThemeColorValue === 'function') {
                var resolved = Dashboard.resolveThemeColorValue(v);
                if (resolved !== undefined && resolved !== null && resolved !== '') v = resolved;
            }
            if (typeof v === 'string' && v.charAt(0) === '@') return null;
            return this._cssColor(v);
        },

        _cssColor: function (value) {
            var v = String(value || '').trim();
            if (/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v)) return v;
            if (/^(rgb|hsl)a?\(\s*[0-9.%\s,/+]+\)$/i.test(v)) return v;
            if (/^@[a-z][a-z0-9]*$/i.test(v)) return v;
            return null;
        },

        _cssUrl: function (url) {
            var safe = String(url || '').replace(/[\n\r"\\()]/g, '').trim();
            if (!safe || /^javascript:/i.test(safe)) return '';
            return 'url("' + safe + '")';
        },

        _rgbToHex: function (rgb) {
            var to = function (n) {
                var clamped = Math.max(0, Math.min(255, Math.round(n)));
                var hex = clamped.toString(16);
                return hex.length === 1 ? '0' + hex : hex;
            };
            return '#' + to(rgb.r) + to(rgb.g) + to(rgb.b);
        },

        _shiftLightness: function (rgb, amount) {
            var hsl = this._rgbToHsl(rgb.r, rgb.g, rgb.b);
            return this._hslToHex(hsl.h, hsl.s, hsl.l + amount);
        },

        _mixRgb: function (from, to, amount) {
            var t = Math.max(0, Math.min(1, amount));
            return this._rgbToHex({
                r: from.r + (to.r - from.r) * t,
                g: from.g + (to.g - from.g) * t,
                b: from.b + (to.b - from.b) * t
            });
        },

        _parseColor: function (value) {
            var hex = this._parseHex(value);
            if (hex) return hex;
            var raw = String(value || '');
            var rgb = /^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)/i.exec(raw);
            if (rgb) {
                return {
                    r: Math.max(0, Math.min(255, Number(rgb[1]))),
                    g: Math.max(0, Math.min(255, Number(rgb[2]))),
                    b: Math.max(0, Math.min(255, Number(rgb[3])))
                };
            }
            var hsl = /^hsla?\(\s*([0-9.]+)(?:deg)?\s*[, ]\s*([0-9.]+)%\s*[, ]\s*([0-9.]+)%/i.exec(raw);
            if (!hsl) return null;
            return this._parseHex(this._hslToHex(Number(hsl[1]), Number(hsl[2]), Number(hsl[3])));
        },

        _parseHex: function (value) {
            var m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(value || '').trim());
            if (!m) return null;
            var hex = m[1];
            if (hex.length === 3) hex = hex.charAt(0) + hex.charAt(0) + hex.charAt(1) + hex.charAt(1) + hex.charAt(2) + hex.charAt(2);
            return {
                r: parseInt(hex.slice(0, 2), 16),
                g: parseInt(hex.slice(2, 4), 16),
                b: parseInt(hex.slice(4, 6), 16)
            };
        },

        _rgbToHsl: function (r, g, b) {
            var rn = r / 255;
            var gn = g / 255;
            var bn = b / 255;
            var max = Math.max(rn, gn, bn);
            var min = Math.min(rn, gn, bn);
            var h = 0;
            var s = 0;
            var l = (max + min) / 2;
            if (max !== min) {
                var d = max - min;
                s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
                if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
                else if (max === gn) h = (bn - rn) / d + 2;
                else h = (rn - gn) / d + 4;
                h /= 6;
            }
            return { h: h * 360, s: s * 100, l: l * 100 };
        },

        _hslToHex: function (h, s, l) {
            var hue = h % 360;
            if (hue < 0) hue += 360;
            var sat = Math.max(0, Math.min(100, s)) / 100;
            var lig = Math.max(0, Math.min(100, l)) / 100;
            var c = (1 - Math.abs(2 * lig - 1)) * sat;
            var hp = hue / 60;
            var x = c * (1 - Math.abs(hp % 2 - 1));
            var r = 0;
            var g = 0;
            var b = 0;
            if (hp < 1) { r = c; g = x; }
            else if (hp < 2) { r = x; g = c; }
            else if (hp < 3) { g = c; b = x; }
            else if (hp < 4) { g = x; b = c; }
            else if (hp < 5) { r = x; b = c; }
            else { r = c; b = x; }
            var m = lig - c / 2;
            var to = function (channel) {
                var n = Math.round((channel + m) * 255);
                var clamped = Math.max(0, Math.min(255, n));
                var hex = clamped.toString(16);
                return hex.length === 1 ? '0' + hex : hex;
            };
            return '#' + to(r) + to(g) + to(b);
        }
    };

    root.EditorBackground = EditorBackground;
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
