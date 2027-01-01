/**
 * Visual SVG Studio - lazy-loaded floating editor for SmartSvgWidget.
 * Never loaded in Viewer Mode or at Editor startup.
 */
(function (global) {
    'use strict';

    const LS_BOUNDS = 'dashboardstudio-svg-studio-bounds-v1';
    const MAX_UNDO = 40;
    const BLOAT_WARN_BYTES = 100 * 1024;

    const BEHAVIOR_CATALOG = [
        {
            type: 'text',
            icon: 'ph-text-t',
            title: 'Show Value / Text',
            desc: 'Display a live sensor value or label with prefix, suffix, and decimals.',
            defaultInputType: 'number',
            defaultVal: 21.5
        },
        {
            type: 'color',
            icon: 'ph-palette',
            title: 'Change Color',
            desc: 'Link to a live color or set threshold ranges (cool, normal, hot).',
            defaultInputType: 'number',
            defaultVal: 21.5
        },
        {
            type: 'progress',
            icon: 'ph-chart-donut',
            title: 'Progress / Liquid Fill',
            desc: 'Fill a ring, bar, or tank from 0% to 100% as a value changes.',
            defaultInputType: 'number',
            defaultVal: 65
        },
        {
            type: 'rotate',
            icon: 'ph-compass',
            title: 'Rotate Needle / Dial',
            desc: 'Turn a pointer or shape between two angles with a visual pivot.',
            defaultInputType: 'number',
            defaultVal: 50
        },
        {
            type: 'spin',
            icon: 'ph-fan',
            title: 'Spin Continuously',
            desc: 'Spin a fan, pump, or icon when on or scaled by speed (RPM).',
            defaultInputType: 'boolean',
            defaultVal: true
        },
        {
            type: 'flow',
            icon: 'ph-arrows-left-right',
            title: 'Animated Flow Line',
            desc: 'Moving dashes for solar, battery, or water lines. Reverses when negative.',
            defaultInputType: 'number',
            defaultVal: 1200
        },
        {
            type: 'visibility',
            icon: 'ph-eye',
            title: 'Show / Hide',
            desc: 'Show or hide this part when an alert, switch, or state is active.',
            defaultInputType: 'boolean',
            defaultVal: true
        },
        {
            type: 'opacity',
            icon: 'ph-sun-dim',
            title: 'Fade / Dim Brightness',
            desc: 'Fade opacity smoothly from 0% to 100%, ideal for floor plan lights.',
            defaultInputType: 'number',
            defaultVal: 80
        },
        {
            type: 'state',
            icon: 'ph-stack',
            title: 'Switch States',
            desc: 'Show this part only when a text value matches (like sunny, away, alert).',
            defaultInputType: 'text',
            defaultVal: 'home'
        },
        {
            type: 'animation',
            icon: 'ph-film-strip',
            title: 'Scrub Animation (0-100%)',
            desc: 'Control this animated layer from start (0%) to finish (100%) using a value range.',
            defaultInputType: 'number',
            defaultVal: 50,
            animatedOnly: true
        },
        {
            type: 'slider',
            icon: 'ph-sliders-horizontal',
            title: 'Path Slider (Draggable)',
            desc: 'Drag along any path, arc, or line with an optional sliding knob.',
            defaultInputType: 'number',
            defaultVal: 50,
            pathOnly: true
        },
        {
            type: 'graph',
            icon: 'ph-chart-line-up',
            title: 'Graph / Sparkline',
            desc: 'Plot live CSV, JSON, or Homey Insights series as a line, area, or bar chart.',
            defaultInputType: 'text',
            defaultVal: '18, 21, 19.5, 24, 22, 27, 25',
            noTextTag: true
        },
        {
            type: 'image',
            icon: 'ph-image',
            title: 'Show Image / Photo',
            desc: 'Display a gallery or live URL image auto-fitted inside this shape or frame.',
            defaultInputType: 'image',
            defaultVal: '',
            noTextTag: true
        },
        {
            type: 'action',
            icon: 'ph-hand-tap',
            title: 'Tap Action',
            desc: 'Click this shape to toggle a device, send a topic, or switch pages.',
            defaultInputType: null,
            defaultVal: null
        }
    ];

    const FIELD_TIPS = {
        'Layer Name': 'layer', 'Tap Action': 'connect', 'Use Value From': 'connect', 'Update Field': 'connect',
        'Field Name': 'connect', 'Field Type': 'fieldType', 'Default Value': 'fieldDefault', 'Below This Value': 'warning',
        'Below': 'warning', 'Otherwise': 'warning', 'Require Confirmation': 'confirm', 'Show in Basic Settings': 'basic',
        'Section Name': 'settings', 'Section Icon': 'settings', 'Section': 'settings', 'Display Name': 'settings',
        'Value': 'choices', 'Minimum': 'fieldRange', 'Maximum': 'fieldRange', 'Step': 'fieldRange',
        'Maximum Text Width': 'textWidth', 'Prefix From Field': 'affix', 'Suffix From Field': 'affix',
        'Keep Trailing Zeros': 'zeros', 'Minimum From Field': 'connect', 'Maximum From Field': 'connect',
        'Reverse Direction': 'reverse', 'Stopped At': 'options', 'Full Speed At': 'options',
        'Stop Below': 'flow', 'Dash and Gap': 'flow', 'Show When Value Equals': 'equals',
        'Fallback Image': 'fallback', 'When Empty / Offline': 'fallback', 'Motion Preset': 'motion',
        'Duration (Seconds)': 'motion', 'Widget Name': 'info', 'Author': 'info', 'Tags': 'info',
        'Description': 'info', 'Gallery Categories': 'info', 'Capabilities': 'capabilities',
        'Describe Your Widget': 'describeWidget',
        'Idle Opacity': 'idleOpacity', 'Payload On': 'payloadOn', 'Payload Off': 'payloadOff',
        'Space After Prefix': 'prefixSpace', 'Space Before Suffix': 'suffixSpace', 'Hide Placeholder': 'hidePlaceholder',
        'Margin': 'frameMargin'
    };

    const SINGLE_INSTANCE_BEHAVIORS = {
        text: true,
        progress: true,
        rotate: true,
        spin: true,
        flow: true,
        visibility: true,
        opacity: true,
        animation: true,
        slider: true,
        graph: true,
        image: true,
        action: true
    };

    function nextUniqueId(list, prefix) {
        const used = {};
        (list || []).forEach((item) => {
            if (item && item.id) used[item.id] = true;
        });
        let n = 1;
        while (used[prefix + n]) n += 1;
        return prefix + n;
    }

    const SHAPE_TAGS = {
        path: true, circle: true, rect: true, ellipse: true, line: true,
        polyline: true, polygon: true, text: true, tspan: true, g: true, use: true
    };

    const BACKGROUND_FRAME_ID = '__ds_background_frame__';
    const DEFAULT_FRAME_MARGIN = 0;
    const MIN_FRAME_SIZE = 8;

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined && text !== null) node.textContent = String(text);
        return node;
    }

    function cloneJson(v) {
        return JSON.parse(JSON.stringify(v));
    }

    function formatBytes(bytes) {
        if (bytes < 1024) return bytes + ' B';
        return (bytes / 1024).toFixed(1) + ' KB';
    }

    function toCamelId(str, fallback) {
        const cleaned = String(str || '')
            .trim()
            .replace(/[^a-zA-Z0-9]+(.)/g, function (_, ch) { return ch.toUpperCase(); })
            .replace(/[^a-zA-Z0-9_-]/g, '');
        if (!cleaned) return fallback || 'item';
        return cleaned.charAt(0).toLowerCase() + cleaned.slice(1);
    }

    function friendlyTagLabel(node) {
        if (!node) return 'Shape';
        const tag = node.nodeName.toLowerCase();
        const id = node.getAttribute('id') || '';
        const names = {
            g: 'Group', path: 'Path', circle: 'Circle', rect: 'Rectangle',
            ellipse: 'Ellipse', line: 'Line', polyline: 'Polyline',
            polygon: 'Polygon', text: 'Text', use: 'Symbol'
        };
        const base = names[tag] || tag;
        if (tag === 'text') {
            const snippet = String(node.textContent || '').trim().slice(0, 16);
            if (snippet) return 'Text "' + snippet + '"';
        }
        return id ? (base + ' (' + id + ')') : base;
    }

    function getThemeTokensList() {
        if (typeof MasterLayout !== 'undefined' && Array.isArray(MasterLayout.THEME_TOKEN_DEFS)) {
            return MasterLayout.THEME_TOKEN_DEFS;
        }
        return [
            { key: 'accent', label: 'Accent' },
            { key: 'accentSoft', label: 'Accent Soft' },
            { key: 'surface', label: 'Surface' },
            { key: 'surfaceAlt', label: 'Surface Alternative' },
            { key: 'text', label: 'Text' },
            { key: 'textMuted', label: 'Text Muted' },
            { key: 'controlOff', label: 'Control Off' },
            { key: 'success', label: 'Success' },
            { key: 'warning', label: 'Warning' },
            { key: 'danger', label: 'Danger' }
        ];
    }

    function resolveTokenColor(tokenOrVal) {
        if (typeof BaseWidget !== 'undefined' && typeof BaseWidget.resolveCssColor === 'function') {
            return BaseWidget.resolveCssColor(tokenOrVal);
        }
        return tokenOrVal;
    }

    const NAMED_COLORS = new Set('white black red green blue yellow orange gray grey silver maroon purple navy teal aqua lime fuchsia olive brown pink gold cyan magenta'.split(' '));

    function normalizeColorKey(val) {
        const s = String(val || '').trim().toLowerCase();
        const hex = s.match(/^#([0-9a-f]{3,8})$/);
        if (!hex) return s;
        let h = hex[1];
        if (h.length === 3 || h.length === 4) h = h.split('').map((ch) => ch + ch).join('');
        return '#' + h;
    }

    function isHardcodedColor(val) {
        if (!val) return false;
        const s = String(val).trim().toLowerCase();
        if (!s || s === 'none' || s === 'transparent' || s === 'currentcolor' || s === 'inherit') return false;
        if (s.indexOf('var(') === 0 || s.indexOf('url(') === 0 || s.indexOf('@') === 0) return false;
        if (s.charAt(0) === '#' || s.indexOf('rgb') === 0 || s.indexOf('hsl') === 0) return true;
        return NAMED_COLORS.has(s);
    }

    function cssToRgb(color) {
        const probe = document.createElement('span');
        probe.style.color = color;
        probe.style.position = 'absolute';
        probe.style.left = '-9999px';
        document.body.appendChild(probe);
        const cs = getComputedStyle(probe).color;
        probe.remove();
        const m = String(cs || '').match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
        if (!m) return null;
        return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]) };
    }

    function rgbChannelsOf(color) {
        const s = String(color || '').trim();
        if (!s || s === 'none' || s === 'transparent') return null;
        const hex = s.match(/^#([0-9a-f]{3,8})$/i);
        if (hex) {
            let h = hex[1];
            if (h.length === 3 || h.length === 4) h = h.split('').map((ch) => ch + ch).join('');
            if (h.length < 6) return null;
            return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
        }
        const m = s.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
        if (!m) return null;
        return [Math.round(Number(m[1])), Math.round(Number(m[2])), Math.round(Number(m[3]))];
    }

    function paintsMatch(value, targetRgb) {
        const rgb = rgbChannelsOf(value);
        if (!rgb || !targetRgb) return false;
        return Math.abs(rgb[0] - targetRgb[0]) <= 2
            && Math.abs(rgb[1] - targetRgb[1]) <= 2
            && Math.abs(rgb[2] - targetRgb[2]) <= 2;
    }

    function roundPathNum(n) {
        return Math.round((Number(n) || 0) * 100) / 100;
    }

    function makePenPoint(x, y) {
        return { x: x, y: y, inX: x, inY: y, outX: x, outY: y };
    }

    function mirrorAround(anchor, handle) {
        return { x: anchor.x * 2 - handle.x, y: anchor.y * 2 - handle.y };
    }

    function constrainPenVector(from, to) {
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const len = Math.hypot(dx, dy);
        if (len < 0.001) return { x: to.x, y: to.y };
        const step = Math.PI / 4;
        const snapped = Math.round(Math.atan2(dy, dx) / step) * step;
        return { x: from.x + Math.cos(snapped) * len, y: from.y + Math.sin(snapped) * len };
    }

    function penPointsToModel(points) {
        if (!points || points.length < 2) return null;
        const model = {
            anchors: points.map((p) => ({ x: p.x, y: p.y })),
            segs: [],
            closed: false
        };
        for (let i = 0; i < points.length - 1; i++) {
            const a = points[i];
            const b = points[i + 1];
            const c1 = { x: a.outX, y: a.outY };
            const c2 = { x: b.inX, y: b.inY };
            const linear = Math.hypot(c1.x - a.x, c1.y - a.y) < 0.45 && Math.hypot(c2.x - b.x, c2.y - b.y) < 0.45;
            model.segs.push({ c1: c1, c2: c2, p: { x: b.x, y: b.y }, linear: linear });
        }
        return model;
    }

    function parseEditablePath(raw) {
        const tokens = String(raw || '').trim().match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g);
        if (!tokens || !tokens.length) return null;
        let i = 0;
        let cmd = '';
        let cx = 0;
        let cy = 0;
        let sx = 0;
        let sy = 0;
        const model = { anchors: [], segs: [], closed: false };
        const read = (count) => {
            const out = [];
            for (let n = 0; n < count; n++) {
                if (i >= tokens.length || /[a-zA-Z]/.test(tokens[i])) return null;
                out.push(parseFloat(tokens[i]));
                i += 1;
            }
            return out;
        };
        while (i < tokens.length) {
            if (/[a-zA-Z]/.test(tokens[i])) {
                cmd = tokens[i];
                i += 1;
            }
            if (!cmd) return null;
            const rel = cmd === cmd.toLowerCase();
            const op = cmd.toUpperCase();
            if (op === 'M') {
                const pair = read(2);
                if (!pair) return null;
                cx = rel ? cx + pair[0] : pair[0];
                cy = rel ? cy + pair[1] : pair[1];
                sx = cx;
                sy = cy;
                if (!model.anchors.length) model.anchors.push({ x: cx, y: cy });
                cmd = rel ? 'l' : 'L';
            } else if (op === 'L') {
                const pair = read(2);
                if (!pair) return null;
                const x = rel ? cx + pair[0] : pair[0];
                const y = rel ? cy + pair[1] : pair[1];
                model.segs.push({
                    c1: { x: cx, y: cy },
                    c2: { x: x, y: y },
                    p: { x: x, y: y },
                    linear: true
                });
                model.anchors.push({ x: x, y: y });
                cx = x;
                cy = y;
            } else if (op === 'C') {
                const nums = read(6);
                if (!nums) return null;
                const c1x = rel ? cx + nums[0] : nums[0];
                const c1y = rel ? cy + nums[1] : nums[1];
                const c2x = rel ? cx + nums[2] : nums[2];
                const c2y = rel ? cy + nums[3] : nums[3];
                const x = rel ? cx + nums[4] : nums[4];
                const y = rel ? cy + nums[5] : nums[5];
                model.segs.push({
                    c1: { x: c1x, y: c1y },
                    c2: { x: c2x, y: c2y },
                    p: { x: x, y: y },
                    linear: false
                });
                model.anchors.push({ x: x, y: y });
                cx = x;
                cy = y;
            } else if (op === 'Q') {
                const nums = read(4);
                if (!nums) return null;
                const qx = rel ? cx + nums[0] : nums[0];
                const qy = rel ? cy + nums[1] : nums[1];
                const x = rel ? cx + nums[2] : nums[2];
                const y = rel ? cy + nums[3] : nums[3];
                model.segs.push({
                    c1: { x: cx + (2 / 3) * (qx - cx), y: cy + (2 / 3) * (qy - cy) },
                    c2: { x: x + (2 / 3) * (qx - x), y: y + (2 / 3) * (qy - y) },
                    p: { x: x, y: y },
                    linear: false
                });
                model.anchors.push({ x: x, y: y });
                cx = x;
                cy = y;
            } else if (op === 'Z') {
                model.closed = true;
                cx = sx;
                cy = sy;
            } else {
                return null;
            }
        }
        if (model.anchors.length < 2 || !model.segs.length) return null;
        return model;
    }

    function serializeEditablePath(model) {
        const n = roundPathNum;
        let d = 'M ' + n(model.anchors[0].x) + ' ' + n(model.anchors[0].y);
        model.segs.forEach((seg) => {
            if (seg.linear) d += ' L ' + n(seg.p.x) + ' ' + n(seg.p.y);
            else d += ' C ' + n(seg.c1.x) + ' ' + n(seg.c1.y) + ' ' + n(seg.c2.x) + ' ' + n(seg.c2.y) + ' ' + n(seg.p.x) + ' ' + n(seg.p.y);
        });
        if (model.closed) d += ' Z';
        return d;
    }

    function movePathAnchor(model, index, x, y) {
        const anchor = model.anchors[index];
        if (!anchor) return;
        const dx = x - anchor.x;
        const dy = y - anchor.y;
        anchor.x = x;
        anchor.y = y;
        if (index > 0 && model.segs[index - 1]) {
            const prev = model.segs[index - 1];
            prev.p.x = x;
            prev.p.y = y;
            prev.c2.x += dx;
            prev.c2.y += dy;
        }
        if (model.segs[index]) {
            model.segs[index].c1.x += dx;
            model.segs[index].c1.y += dy;
        }
    }

    function movePathHandle(model, segIndex, which, x, y) {
        const seg = model.segs[segIndex];
        if (!seg) return;
        seg.linear = false;
        if (which === 'c1') {
            seg.c1.x = x;
            seg.c1.y = y;
        } else {
            seg.c2.x = x;
            seg.c2.y = y;
        }
    }

    let aiPromptRequest;
    function loadAiPrompt() {
        if (!aiPromptRequest) {
            aiPromptRequest = fetch('smartsvg-ai-boarding-prompt.txt')
                .then((response) => {
                    if (!response.ok) throw new Error('Failed to load SmartSVG AI instructions');
                    return response.text();
                })
                .then((text) => {
                    const spec = text.trim();
                    if (!spec.startsWith('--- DASHBOARD STUDIO SMARTSVG SPECIFICATION ---')) {
                        throw new Error('Invalid SmartSVG AI instructions');
                    }
                    return spec;
                })
                .catch(() => {
                    aiPromptRequest = null;
                    return null;
                });
        }
        return aiPromptRequest;
    }

    function parseSvgDoc(markup) {
        const parser = new DOMParser();
        const doc = parser.parseFromString(markup, 'image/svg+xml');
        const svg = doc && doc.documentElement && doc.documentElement.nodeName.toLowerCase() === 'svg'
            ? doc.documentElement
            : null;
        if (!svg || doc.getElementsByTagName('parsererror').length > 0) return null;
        return { doc: doc, svg: svg };
    }

    function serializeSvgDoc(svgEl) {
        return new XMLSerializer().serializeToString(svgEl);
    }

    function normalizeImportedSvgMarkup(markup) {
        const parts = SmartSvgWidget._saveRoot(markup);
        const parsed = parseSvgDoc(parts ? parts.open + parts.rest : markup);
        if (!parsed) return markup;
        if (typeof SmartSvgWidget !== 'undefined' && typeof SmartSvgWidget._normalizeRootSvgElement === 'function') {
            SmartSvgWidget._normalizeRootSvgElement(parsed.svg, true);
        } else {
            parsed.svg.removeAttribute('width');
            parsed.svg.removeAttribute('height');
        }
        return serializeSvgDoc(parsed.svg);
    }

    function parseLeadingEditTransform(rawTx) {
        let s = String(rawTx || '').trim();
        let tx = 0;
        let ty = 0;
        let sx = 1;
        let sy = 1;

        const trMatch = s.match(/^translate\(\s*([^,\s)]+)(?:[\s,]+([^,\s)]+))?\s*\)\s*/i);
        if (trMatch) {
            const px = parseFloat(trMatch[1]);
            const py = trMatch[2] !== undefined ? parseFloat(trMatch[2]) : 0;
            if (isFinite(px)) tx = px;
            if (isFinite(py)) ty = py;
            s = s.slice(trMatch[0].length);
        }

        const scMatch = s.match(/^scale\(\s*([^,\s)]+)(?:[\s,]+([^,\s)]+))?\s*\)\s*/i);
        if (scMatch) {
            const psx = parseFloat(scMatch[1]);
            const psy = scMatch[2] !== undefined ? parseFloat(scMatch[2]) : psx;
            if (isFinite(psx)) sx = psx;
            if (isFinite(psy)) sy = psy;
            s = s.slice(scMatch[0].length);
        }

        return { tx: tx, ty: ty, sx: sx, sy: sy, rest: s.trim() };
    }

    function formatLeadingEditTransform(tx, ty, sx, sy, rest) {
        const rx = Math.round((Number(tx) || 0) * 100) / 100;
        const ry = Math.round((Number(ty) || 0) * 100) / 100;
        const rsx = Math.round((isFinite(Number(sx)) ? Number(sx) : 1) * 1000) / 1000;
        const rsy = Math.round((isFinite(Number(sy)) ? Number(sy) : 1) * 1000) / 1000;
        const parts = [];
        if (Math.abs(rx) >= 0.01 || Math.abs(ry) >= 0.01) {
            parts.push('translate(' + rx + ' ' + ry + ')');
        }
        if (Math.abs(rsx - 1) >= 0.001 || Math.abs(rsy - 1) >= 0.001) {
            parts.push('scale(' + rsx + ' ' + rsy + ')');
        }
        const tail = String(rest || '').trim();
        if (tail) parts.push(tail);
        return parts.join(' ');
    }

    function computeScaledTransform(baseTxObj, fX, fY, ax, ay) {
        const clampFX = Math.max(0.05, Math.min(20, isFinite(Number(fX)) ? Number(fX) : 1));
        const clampFY = Math.max(0.05, Math.min(20, isFinite(Number(fY)) ? Number(fY) : 1));
        const tx1 = ax + clampFX * (baseTxObj.tx - ax);
        const ty1 = ay + clampFY * (baseTxObj.ty - ay);
        const sx1 = baseTxObj.sx * clampFX;
        const sy1 = baseTxObj.sy * clampFY;
        return formatLeadingEditTransform(tx1, ty1, sx1, sy1, baseTxObj.rest);
    }

    function screenToElementSpace(elRef, clientX, clientY, svgEl) {
        const refSvg = svgEl || (elRef && elRef.ownerSVGElement) || elRef;
        if (!refSvg || typeof refSvg.createSVGPoint !== 'function') return null;
        const ctm = (elRef && typeof elRef.getScreenCTM === 'function' && elRef.getScreenCTM())
            || (typeof refSvg.getScreenCTM === 'function' && refSvg.getScreenCTM());
        if (!ctm) return null;
        const pt = refSvg.createSVGPoint();
        pt.x = clientX;
        pt.y = clientY;
        const mapped = pt.matrixTransform(ctm.inverse());
        return { x: mapped.x, y: mapped.y };
    }

    function getElementBoxInParentSpace(elNode, svgEl) {
        if (!elNode || typeof elNode.getBoundingClientRect !== 'function') return null;
        const r = elNode.getBoundingClientRect();
        const parentEl = (elNode.parentNode && typeof elNode.parentNode.getScreenCTM === 'function')
            ? elNode.parentNode
            : svgEl;
        const corners = [
            screenToElementSpace(parentEl, r.left, r.top, svgEl),
            screenToElementSpace(parentEl, r.right, r.top, svgEl),
            screenToElementSpace(parentEl, r.left, r.bottom, svgEl),
            screenToElementSpace(parentEl, r.right, r.bottom, svgEl)
        ].filter(Boolean);
        if (!corners.length) return null;
        let minX = corners[0].x;
        let maxX = corners[0].x;
        let minY = corners[0].y;
        let maxY = corners[0].y;
        for (let i = 1; i < corners.length; i++) {
            if (corners[i].x < minX) minX = corners[i].x;
            if (corners[i].x > maxX) maxX = corners[i].x;
            if (corners[i].y < minY) minY = corners[i].y;
            if (corners[i].y > maxY) maxY = corners[i].y;
        }
        const width = maxX - minX;
        const height = maxY - minY;
        return {
            left: minX,
            top: minY,
            right: maxX,
            bottom: maxY,
            width: width,
            height: height,
            cx: minX + width / 2,
            cy: minY + height / 2
        };
    }

    function shiftPivotsForSubtree(sourceNode, blueprint, dx, dy) {
        if (!sourceNode || !blueprint || !Array.isArray(blueprint.behaviors)) return;
        if (!dx && !dy) return;
        const ids = new Set();
        const rootId = sourceNode.getAttribute && sourceNode.getAttribute('id');
        if (rootId) ids.add(rootId);
        if (typeof sourceNode.querySelectorAll === 'function') {
            const descendants = sourceNode.querySelectorAll('[id]');
            for (let i = 0; i < descendants.length; i++) {
                const did = descendants[i].getAttribute('id');
                if (did) ids.add(did);
            }
        }
        if (ids.size === 0) return;
        blueprint.behaviors.forEach((b) => {
            if (!ids.has(b.target)) return;
            if (b.type !== 'rotate' && b.type !== 'spin') return;
            if (Array.isArray(b.pivot) && isFinite(Number(b.pivot[0])) && isFinite(Number(b.pivot[1]))) {
                b.pivot = [
                    Math.round((Number(b.pivot[0]) + dx) * 10) / 10,
                    Math.round((Number(b.pivot[1]) + dy) * 10) / 10
                ];
            }
        });
    }

    const THEME_DEFAULT_HEX = {
        background: '#102447',
        backgroundAccent: '#020C1F',
        surface: '#0F2E52',
        surfaceAlt: '#010E26',
        surfaceHover: '#334155',
        overlay: '#0f172a',
        text: '#f8fafc',
        textMuted: '#94a3b8',
        onSurface: '#f8fafc',
        onAccent: '#083344',
        accent: '#67e8f9',
        accentSoft: '#22d3ee',
        accentSecondary: '#06b6d4',
        accentOff: '#1e3a5f',
        controlOff: '#475569',
        thumb: '#ffffff',
        border: '#1E3A5F',
        borderAccent: '#1A3869',
        icon: '#C7D9FF',
        iconAccent: '#233B70',
        iconMuted: '#64748b',
        success: '#22c55e',
        warning: '#f59e0b',
        danger: '#ef4444',
        glow: '#06b6d4',
        link: '#22d3ee',
        placeholder: '#64748b',
        markerTint1: '#b06d7f',
        markerTint2: '#b89f5c',
        markerTint3: '#6f7eb8',
        markerTint4: '#3d9590'
    };

    function formatThemeCssVar(tok) {
        const clean = String(tok || '').trim();
        const hex = THEME_DEFAULT_HEX[clean] || resolveTokenColor('@' + clean) || '#67e8f9';
        return 'var(--ds-' + clean + ', ' + hex + ')';
    }

    function pickerRawToSvgAttr(rawVal) {
        const s = String(rawVal || '').trim();
        const lower = s.toLowerCase();
        if (!s || lower === 'none' || lower === 'transparent') return 'none';
        if (s.charAt(0) === '@') return formatThemeCssVar(s.slice(1));
        return s;
    }

    function cssRgbToHex(str) {
        const s = String(str || '').trim();
        if (!s || s === 'none' || s === 'transparent') return '';
        const m = s.match(/^rgba?\(\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)(?:\s*[,/]\s*(\d*(?:\.\d+)?))?\s*\)$/i);
        if (!m) return '';
        if (m[4] !== undefined && parseFloat(m[4]) <= 0) return '';
        const toHex = (n) => {
            const c = Math.max(0, Math.min(255, Math.round(Number(n) || 0)));
            return (c < 16 ? '0' : '') + c.toString(16);
        };
        return '#' + toHex(m[1]) + toHex(m[2]) + toHex(m[3]);
    }

    function svgAttrToPickerRaw(attrVal, blueprint) {
        const s = String(attrVal || '').trim();
        const lower = s.toLowerCase();
        if (!s || lower === 'none' || lower === 'transparent') return '';
        const dsMatch = s.match(/^var\(\s*--ds-([a-zA-Z0-9_-]+)/);
        if (dsMatch) return SvgDesign.resolve(null)[dsMatch[1]] || '@' + dsMatch[1];
        const svgMatch = s.match(/^var\(\s*--svg-([a-zA-Z0-9_-]+)/);
        if (svgMatch) {
            const slotId = svgMatch[1];
            const slots = (blueprint && Array.isArray(blueprint.colors)) ? blueprint.colors : [];
            const found = slots.find((c) => c.id === slotId);
            if (found && found.default) return found.default;
        }
        return s;
    }

    function cssRgbToHex(str) {
        const s = String(str || '').trim();
        if (!s || s === 'none' || s === 'transparent') return '';
        const m = s.match(/^rgba?\(\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)(?:\s*[,/]\s*(\d*(?:\.\d+)?))?\s*\)$/i);
        if (!m) return '';
        if (m[4] !== undefined && parseFloat(m[4]) <= 0) return '';
        const toHex = (n) => {
            const c = Math.max(0, Math.min(255, Math.round(Number(n) || 0)));
            return (c < 16 ? '0' : '') + c.toString(16);
        };
        return '#' + toHex(m[1]) + toHex(m[2]) + toHex(m[3]);
    }

    function scalePivotsForSubtree(sourceNode, blueprint, fX, fY, ax, ay) {
        if (!sourceNode || !blueprint || !Array.isArray(blueprint.behaviors)) return;
        if (Math.abs(fX - 1) < 0.001 && Math.abs(fY - 1) < 0.001) return;
        const ids = new Set();
        const rootId = sourceNode.getAttribute && sourceNode.getAttribute('id');
        if (rootId) ids.add(rootId);
        if (typeof sourceNode.querySelectorAll === 'function') {
            const descendants = sourceNode.querySelectorAll('[id]');
            for (let i = 0; i < descendants.length; i++) {
                const did = descendants[i].getAttribute('id');
                if (did) ids.add(did);
            }
        }
        if (ids.size === 0) return;
        blueprint.behaviors.forEach((b) => {
            if (!ids.has(b.target)) return;
            if (b.type !== 'rotate' && b.type !== 'spin') return;
            if (Array.isArray(b.pivot) && isFinite(Number(b.pivot[0])) && isFinite(Number(b.pivot[1]))) {
                b.pivot = [
                    Math.round((ax + fX * (Number(b.pivot[0]) - ax)) * 10) / 10,
                    Math.round((ay + fY * (Number(b.pivot[1]) - ay)) * 10) / 10
                ];
            }
        });
    }

    function formatSlotCssVar(cid, fallbackHex) {
        const resolved = resolveTokenColor(fallbackHex);
        const hex = (resolved && String(resolved).indexOf('@') !== 0) ? String(resolved).trim() : '#67e8f9';
        return 'var(--svg-' + cid + ', ' + hex + ')';
    }

    function describeSvgColor(rawVal, blueprint) {
        const s = String(rawVal || '').trim();
        const lower = s.toLowerCase();
        if (!s || lower === 'none' || lower === 'transparent') {
            return { label: s ? 'Transparent / None' : 'Inherit', preview: 'transparent', isNone: lower === 'none' || lower === 'transparent' };
        }
        const dsMatch = s.match(/^var\(\s*--ds-([a-zA-Z0-9_-]+)/);
        if (dsMatch) {
            const tok = dsMatch[1];
            const defs = getThemeTokensList();
            const found = defs.find((d) => d.key === tok);
            const label = found ? ('Theme · ' + found.label) : ('Theme · ' + tok);
            return { label: label, preview: resolveTokenColor('@' + tok) || THEME_DEFAULT_HEX[tok] || '#67e8f9', tokenKey: tok };
        }
        const svgMatch = s.match(/^var\(\s*--svg-([a-zA-Z0-9_-]+)/);
        if (svgMatch) {
            const slotId = svgMatch[1];
            const slots = (blueprint && Array.isArray(blueprint.colors)) ? blueprint.colors : [];
            const found = slots.find((c) => c.id === slotId);
            const fallback = found ? found.default : '@accent';
            return { label: 'Custom · ' + (found ? found.label : slotId), preview: resolveTokenColor(fallback) || '#67e8f9', slotId: slotId };
        }
        return { label: s, preview: s };
    }

    const SvgStudioEditor = {
        _widget: null,
        _backdrop: null,
        _root: null,
        _subModal: null,
        _activeTab: 'design',
        _cleanMarkup: '',
        _blueprint: null,
        _previewValues: {},
        _selectedOrigId: null,
        _selectedOrigIds: [],
        _hoveredOrigId: null,
        _previewThemeMode: 'auto',
        _testTapMode: false,
        _drawZoneMode: false,
        _boxSelectMode: false,
        _showClickZones: true,
        _testBenchCollapsed: false,
        _scaleAspectLocked: true,
        _resizeHandles: [],
        _trackedColorPickers: [],
        _trackedSelects: [],
        _studioHiddenKeys: new Set(),
        _frameMargin: DEFAULT_FRAME_MARGIN,
        _frameCanvasLock: null,
        _layersCollapsed: false,
        _bannerDismissed: false,
        _undoStack: [],
        _redoStack: [],
        _isDirty: false,
        _rawDirty: false,
        _canvasZoom: 1,
        _sectionCollapsed: {},
        _flashBehIndex: null,
        _runtimeCtx: null,
        _isMaximized: false,
        _preMaxBounds: null,
        _toastTimer: null,
        _onKeyDown: null,

        isOpen: function () {
            return !!this._root;
        },

        _hideEditorTooltip: function () {
            if (typeof EditorTooltip !== 'undefined' && typeof EditorTooltip.hideImmediately === 'function') {
                EditorTooltip.hideImmediately();
            }
        },

        _cleanupTrackedControls: function (scopeEl) {
            if (Array.isArray(this._trackedColorPickers)) {
                const keepPickers = [];
                this._trackedColorPickers.forEach((ctrl) => {
                    if (!ctrl) return;
                    const inScope = !scopeEl || (ctrl.row && scopeEl.contains(ctrl.row));
                    if (inScope) {
                        try {
                            if (typeof ctrl.destroy === 'function') ctrl.destroy();
                        } catch (e) { /* ignore */ }
                    } else {
                        keepPickers.push(ctrl);
                    }
                });
                this._trackedColorPickers = keepPickers;
            }
            if (Array.isArray(this._trackedSelects)) {
                const keepSelects = [];
                this._trackedSelects.forEach((sel) => {
                    if (!sel) return;
                    const inScope = !scopeEl || scopeEl.contains(sel);
                    if (inScope) {
                        try {
                            if (typeof sel._dsCleanup === 'function') sel._dsCleanup();
                        } catch (e) { /* ignore */ }
                    } else {
                        keepSelects.push(sel);
                    }
                });
                this._trackedSelects = keepSelects;
            }
        },

        open: function (widget, options) {
            if (!widget) return;
            const opts = options || {};
            this.close();
            this._hideEditorTooltip();
            this._widget = widget;
            this._activeTab = 'library';
            this._basicPreview = true;
            this._inspectorMode = 'part';
            this._colorDraft = null;
            this._colorFocusId = null;
            this._colorShowAll = true;
            this._behaviorPickerFor = null;
            this._stageCollapsed = false;
            this._docsUserPreview = false;
            this._setupIssueField = null;
            this._librarySession = null;
            this._exportHandle = null;
            this._pendingFocus = opts.focus || (opts.tab === 'library' ? 'browse' : 'current');
            this._fieldFocus = null;
            this._allFields = false;
            this._draft = null;
            this._lastPart = null;
            this._pickerTarget = null;
            this._previewItemIndex = 0;
            this._selectedOrigIds = [];
            this._selectedOrigId = null;
            this._hoveredOrigId = null;
            this._testTapMode = false;
            this._drawZoneMode = false;
            this._drawPathMode = false;
            this._penKind = 'slider';
            this._penPoints = null;
            this._penLive = null;
            this._penHover = null;
            this._drawShape = null;
            this._boxSelectMode = false;
            this._showClickZones = true;
            this._testBenchCollapsed = false;
            this._studioHiddenKeys = new Set();
            this._frameMargin = DEFAULT_FRAME_MARGIN;
            this._frameCanvasLock = null;
            this._frameLockTab = null;
            this._bannerDismissed = false;
            this._updateBannerInfo = (opts.updateInfo && opts.updateInfo.hasUpdate) ? opts.updateInfo : null;
            this._updateBannerDismissed = false;
            this._updateCandidate = null;
            this._requestedUpdateFocus = opts.focus === 'update';
            this._startSelectFn = null;
            this._startUpdateBtn = null;
            this._startUpdatePanel = null;
            this._startUpdatePill = null;
            this._pendingBindingPrune = false;
            this._presetOverride = undefined;
            this._undoStack = [];
            this._redoStack = [];
            this._isDirty = false;
            this._rawDirty = false;
            this._canvasZoom = 1;
            this._sectionCollapsed = {};
            this._flashBehIndex = null;
            this._trackedColorPickers = [];
            this._trackedSelects = [];
            this._previewThemeMode = (typeof ThemeManager !== 'undefined' && ThemeManager.resolveIsLight && ThemeManager.resolveIsLight()) ? 'light' : 'dark';

            const ov = widget.overrides || {};
            const rawSvg = (ov.svgCode && String(ov.svgCode).trim())
                ? ov.svgCode
                : (ov.svgPreset === '' ? SmartSvgWidget.BLANK_SVG : SmartSvgWidget.resolveRawSvgForConfig(ov));
            const parsed = SmartSvgWidget.parsedForWidget(widget, rawSvg);
            this._rawRecovery = parsed.error ? rawSvg : null;
            if (parsed.error) this._activeTab = 'raw';
            else if (['library', 'design', 'settings', 'docs', 'export', 'raw'].indexOf(opts.tab) !== -1) {
                this._activeTab = opts.tab;
            }
            if (this._activeTab === 'settings') this._allFields = true;
            this._cleanMarkup = normalizeImportedSvgMarkup(parsed.cleanSvgMarkup || '');
            this._blueprint = cloneJson(parsed.blueprint);
            this._captureInitialDefaults();
            this._resetPreviewValues(false);

            document.body.classList.add('svg-studio-open');
            this._buildShell();
            this._renderAll();
            if (this._updateBannerInfo && this._updateBannerInfo.hasUpdate) {
                this._renderUpdateBanner();
                this._syncTabBadges();
            }
            if (parsed.error && this._rawStatusEl) {
                this._reportIssues(this._rawStatusEl, [{ text: parsed.error }]);
            }

            void this._checkCommunityUpdate();
        },

        close: function () {
            this._hideEditorTooltip();
            this._closeSubModal();
            this._cleanupTrackedControls();
            if (typeof EditorColorPicker !== 'undefined' && typeof EditorColorPicker.isPanelOpen === 'function' && EditorColorPicker.isPanelOpen()) {
                EditorColorPicker.closePanel();
            }
            if (this._librarySession && typeof this._librarySession.destroy === 'function') {
                try { this._librarySession.destroy(); } catch (e) { /* ignore */ }
            }
            this._librarySession = null;
            if (this._exportHandle && typeof this._exportHandle.destroy === 'function') {
                try { this._exportHandle.destroy(); } catch (e) { /* ignore */ }
            }
            this._exportHandle = null;
            if (this._runtimeCtx) {
                SmartSvgWidget.disposeContext(this._runtimeCtx);
                this._runtimeCtx = null;
            }
            if (this._onKeyDown) {
                document.removeEventListener('keydown', this._onKeyDown, true);
                this._onKeyDown = null;
            }
            if (this._backdrop && this._backdrop.parentNode) this._backdrop.parentNode.removeChild(this._backdrop);
            if (this._root && this._root.parentNode) this._root.parentNode.removeChild(this._root);
            document.body.classList.remove('svg-studio-open');
            this._backdrop = null;
            this._root = null;
            this._draft = null;
            this._widget = null;
            this._updateCandidate = null;
            this._requestedUpdateFocus = false;
            this._startSelectFn = null;
            this._startUpdateBtn = null;
            this._startUpdatePanel = null;
            this._startUpdatePill = null;
        },

        _captureInitialDefaults: function () {
            const bp = this._blueprint || {};
            const inputs = {};
            (Array.isArray(bp.inputs) ? bp.inputs : []).forEach((inp) => {
                if (inp && inp.id) inputs[inp.id] = inp.default;
            });
            const colors = {};
            (Array.isArray(bp.colors) ? bp.colors : []).forEach((col) => {
                if (col && col.id) colors[col.id] = col.default;
            });
            const actions = {};
            (Array.isArray(bp.actions) ? bp.actions : []).forEach((act) => {
                if (act && act.id) {
                    actions[act.id] = {
                        actionType: act.actionType || act.mode || 'topic',
                        stepDelta: act.stepDelta,
                        stepMin: act.stepMin,
                        stepMax: act.stepMax,
                        defaultConfirm: act.defaultConfirm
                    };
                }
            });
            this._initialDefaults = { inputs: inputs, colors: colors, actions: actions };
        },

        _resetPreviewValues: function (useBlueprintDefaults) {
            this._previewValues = {};
            const inputs = this._blueprint.inputs;
            const ov = (this._widget && this._widget.overrides) ? this._widget.overrides : {};
            inputs.forEach((inp) => {
                const k = 'svgIn_' + inp.id;
                this._previewValues[inp.id] = (!useBlueprintDefaults && ov[k] !== undefined) ? ov[k] : inp.default;
            });
        },

        _setSelection: function (ids, keepTab = false) {
            const unique = [];
            (ids || []).forEach((id) => {
                if (id && unique.indexOf(id) === -1) unique.push(id);
            });
            this._pickerTarget = null;
            this._selectedOrigIds = unique;
            this._selectedOrigId = unique.length ? unique[0] : null;
            if (this._inspectorMode === 'colors' && this._activeTab === 'design' && unique.length === 1
                && unique[0] !== BACKGROUND_FRAME_ID) {
                this._colorFocusId = unique[0];
                this._colorShowAll = false;
            }
            void keepTab;
        },

        _toggleSelectionId: function (origId) {
            if (!origId) return;
            const next = this._selectedOrigIds ? this._selectedOrigIds.slice() : [];
            const idx = next.indexOf(origId);
            if (idx !== -1) next.splice(idx, 1);
            else next.unshift(origId);
            this._setSelection(next);
        },

        _snapshot: function () {
            return {
                values: cloneJson(this._previewValues),
                prune: this._pendingBindingPrune,
                presetOverride: this._presetOverride,
                cleanMarkup: this._cleanMarkup,
                blueprint: cloneJson(this._blueprint),
                selectedOrigIds: this._selectedOrigIds.slice(),
                previewItemIndex: this._previewItemIndex
            };
        },

        _pushUndo: function () {
            if (this._draft || (this._editingInput && this._editingInput._undoCaptured)) return;
            if (this._editingInput) this._editingInput._undoCaptured = true;
            this._undoStack.push(this._snapshot());
            if (this._undoStack.length > MAX_UNDO) this._undoStack.shift();
            this._redoStack = [];
            this._isDirty = true;
            this._syncUndoButtons();
        },

        _restoreHistory: function (from, to) {
            if (!from.length || this._draft) return;
            if (this._activeTab === 'raw' && this._rawDirty) {
                if (from === this._redoStack || !this._applyRawTextarea()) return;
                to = this._redoStack;
            }
            to.push(this._snapshot());
            const entry = from.pop();
            this._cleanMarkup = entry.cleanMarkup;
            this._blueprint = entry.blueprint;
            this._previewValues = entry.values;
            this._previewItemIndex = entry.previewItemIndex;
            this._pendingBindingPrune = entry.prune;
            this._presetOverride = entry.presetOverride;
            this._setSelection(entry.selectedOrigIds, true);
            this._isDirty = this._undoStack.length > 0;
            this._renderAll();
        },

        _undo: function () {
            if (this._draft || this._colorDraft) {
                this._showToast('Apply or cancel the preview first.');
                return;
            }
            this._restoreHistory(this._undoStack, this._redoStack);
        },

        _redo: function () {
            if (this._draft || this._colorDraft) {
                this._showToast('Apply or cancel the preview first.');
                return;
            }
            this._restoreHistory(this._redoStack, this._undoStack);
        },

        _syncUndoButtons: function () {
            if (this._btnUndo) this._btnUndo.disabled = this._undoStack.length === 0;
            if (this._btnRedo) this._btnRedo.disabled = this._redoStack.length === 0;
            this._syncDirtyUi();
        },

        _syncDirtyUi: function () {
            if (this._doneDirtyDot) {
                this._doneDirtyDot.hidden = !this._isDirty;
            }
            if (this._rawApplyDot) {
                this._rawApplyDot.hidden = !this._rawDirty;
            }
        },

        _requestClose: function () {
            if (!this._isDirty && !this._rawDirty) {
                this.close();
                return;
            }
            if (typeof CustomDialog !== 'undefined' && typeof CustomDialog.confirm === 'function') {
                void CustomDialog.confirm('You have unsaved edits in SmartSVG Studio. Discard them and close?', 'Discard SmartSVG Changes?').then((ok) => {
                    if (ok && this._root) this.close();
                });
                return;
            }
            if (typeof window.confirm === 'function' && window.confirm('Discard unsaved edits in SmartSVG Studio?')) {
                this.close();
            }
        },

        _prepareSave: function () {
            if (!this._widget) return false;
            if (this._draft || this._colorDraft) {
                this._showToast('Apply or cancel the preview before saving.');
                return false;
            }
            if (this._activeTab === 'raw' && this._rawDirty) return this._applyRawTextarea();
            const issues = this._checkConnections();
            if (issues.length) {
                if (this._activeTab === 'raw') {
                    this._reportIssues(this._rawStatusEl, issues);
                    this._rawTextarea.focus();
                } else {
                    if (issues[0].setup) {
                        this._docsUserPreview = false;
                        this._fieldFocus = 'widget-setup';
                        this._setupIssueField = issues[0].field;
                    }
                    this._activeTab = issues[0].setup ? 'docs' : 'export';
                    this._renderAll();
                    this._showToast('Not saved. ' + issues.length + (issues.length === 1 ? ' error.' : ' errors.') + ' Start in ' + (issues[0].setup ? 'Docs' : 'Export') + ' and try again.');
                }
                return false;
            }
            return true;
        },

        _commitToWidget: async function (closeAfter) {
            if (!this._prepareSave()) return;
            const fullSvg = SmartSvgWidget.serializeSvgWithBlueprint(this._cleanMarkup, this._blueprint);
            if (!fullSvg) {
                this._showToast('Nothing saved. Check that Raw SVG contains a complete <svg>…</svg> drawing.');
                return;
            }

            const defaultsPatch = {};
            const init = this._initialDefaults || { inputs: {}, colors: {}, actions: {} };
            const bindings = (this._widget.bindings && typeof this._widget.bindings === 'object') ? this._widget.bindings : {};
            const hasOwn = (obj, k) => Object.prototype.hasOwnProperty.call(obj, k);

            (Array.isArray(this._blueprint.inputs) ? this._blueprint.inputs : []).forEach((inp) => {
                if (!inp || !inp.id) return;
                const k = 'svgIn_' + inp.id;
                if (bindings[k]) return;
                if (!hasOwn(init.inputs, inp.id) || init.inputs[inp.id] !== inp.default) {
                    defaultsPatch[k] = inp.default;
                }
            });
            (Array.isArray(this._blueprint.colors) ? this._blueprint.colors : []).forEach((col) => {
                if (!col || !col.id) return;
                const k = 'svgCol_' + col.id;
                if (bindings[k]) return;
                if (!hasOwn(init.colors, col.id) || init.colors[col.id] !== col.default) {
                    defaultsPatch[k] = col.default;
                }
            });
            (Array.isArray(this._blueprint.actions) ? this._blueprint.actions : []).forEach((act) => {
                if (!act || !act.id) return;
                const prevAct = init.actions[act.id] || {};
                const curType = act.actionType || act.mode || 'topic';
                if (prevAct.actionType !== curType) defaultsPatch['svgAct_' + act.id + '_actionType'] = curType;
                if (act.stepDelta !== prevAct.stepDelta && act.stepDelta !== undefined) defaultsPatch['svgAct_' + act.id + '_stepDelta'] = act.stepDelta;
                if (act.stepMin !== prevAct.stepMin && act.stepMin !== undefined) defaultsPatch['svgAct_' + act.id + '_stepMin'] = act.stepMin;
                if (act.defaultConfirm !== prevAct.defaultConfirm && act.defaultConfirm !== undefined && !bindings['svgAct_' + act.id + '_confirm']) defaultsPatch['svgAct_' + act.id + '_confirm'] = act.defaultConfirm;
                if (act.stepMax !== prevAct.stepMax && act.stepMax !== undefined) defaultsPatch['svgAct_' + act.id + '_stepMax'] = act.stepMax;
            });

            const wid = this._widget.id;
            if (this._pendingBindingPrune || this._blueprint.repeaters.length || this._widget.overrides.svgRepeaters || this._widget.overrides.svgSetup) {
                const widget = this._widget;
                const previous = SmartSvgWidget.parseSvgBlueprint(widget.overrides.svgCode).blueprint;
                const oldLib = previous.meta.library, newLib = this._blueprint.meta.library;
                const updated = oldLib && newLib && oldLib.id === newLib.id && newLib.version > oldLib.version;
                const keepPreset = this._presetOverride !== undefined
                    ? this._presetOverride
                    : ((this._widget.overrides && this._widget.overrides.svgPreset) ? this._widget.overrides.svgPreset : '');
                const applied = await SmartSvgWidget.applySvgToWidget(this._widget, fullSvg, {
                    presetId: keepPreset,
                    preserveBindings: true
                });
                if (applied === false) return;
                if (Object.keys(defaultsPatch).length > 0 && typeof Dashboard !== 'undefined' && typeof Dashboard.updateWidget === 'function') {
                    Dashboard.updateWidget(wid, defaultsPatch);
                }
                this._captureInitialDefaults();
                this._pendingBindingPrune = false;
                this._isDirty = false;
                this._rawDirty = false;
                this._syncDirtyUi();
                if (closeAfter) {
                    this.close();
                    if (updated) SvgSetup.updated(previous, SmartSvgWidget.parseSvgBlueprint(fullSvg).blueprint, widget);
                } else {
                    this._showToast('Changes applied to widget');
                }
                return;
            }

            const patch = Object.assign({ svgCode: fullSvg }, defaultsPatch);
            if (this._presetOverride !== undefined) patch.svgPreset = this._presetOverride;
            if (typeof Dashboard !== 'undefined' && typeof Dashboard.updateWidget === 'function') {
                Dashboard.updateWidget(wid, patch);
            }
            if (typeof Editor !== 'undefined' && Editor.currentId === wid && typeof Editor.loadWidget === 'function') {
                Editor.loadWidget(wid);
            }
            this._captureInitialDefaults();
            this._isDirty = false;
            this._rawDirty = false;
            this._syncDirtyUi();
            if (closeAfter) {
                this.close();
            } else {
                this._showToast('Changes applied to widget');
            }
        },

        _loadBounds: function () {
            try {
                const raw = localStorage.getItem(LS_BOUNDS);
                if (raw) {
                    const b = JSON.parse(raw);
                    if (b && b.width >= 880 && b.height >= 520) return b;
                }
            } catch (e) { /* ignore */ }
            const w = Math.min(1600, window.innerWidth - 32);
            const h = Math.min(960, window.innerHeight - 32);
            return {
                left: Math.max(16, Math.round((window.innerWidth - w) / 2)),
                top: Math.max(16, Math.round((window.innerHeight - h) / 2)),
                width: Math.max(880, w),
                height: Math.max(520, h)
            };
        },

        _saveBounds: function () {
            if (!this._root || this._isMaximized) return;
            try {
                const r = this._root.getBoundingClientRect();
                localStorage.setItem(LS_BOUNDS, JSON.stringify({
                    left: Math.round(r.left),
                    top: Math.round(r.top),
                    width: Math.round(r.width),
                    height: Math.round(r.height)
                }));
            } catch (e) { /* ignore */ }
        },

        _applyBounds: function (b) {
            if (!this._root || !b) return;
            this._root.style.left = b.left + 'px';
            this._root.style.top = b.top + 'px';
            this._root.style.width = b.width + 'px';
            this._root.style.height = b.height + 'px';
        },

        _buildShell: function () {
            this._backdrop = el('div', 'svg-studio-backdrop');
            this._root = el('div', 'ds-dialog svg-studio-window');
            this._applyBounds(this._loadBounds());

            // Header (reuses Dashboard Studio dialog header + segmented tabs + close button)
            const hdr = el('div', 'ds-dialog-header svg-studio-header svg-studio-compact-bar');
            const titleGrp = el('div', 'ds-dialog-title svg-studio-title-group');
            const ico = el('i', 'ph-bold ph-bezier-curve ds-dialog-title-icon');
            const title = el('span', '', 'SmartSVG Studio');
            this._nameChip = el('span', 'tfe-widget-chip svg-studio-chip');
            this._sizeChip = el('span', 'tfe-widget-chip svg-studio-chip');
            titleGrp.appendChild(ico);
            titleGrp.appendChild(title);
            titleGrp.appendChild(this._nameChip);
            titleGrp.appendChild(this._sizeChip);
            hdr.appendChild(titleGrp);

            // Mode Tabs
            const tabs = el('div', 'ds-trans-segmented svg-studio-tabs');
            this._tabBtns = {};
            const tabDefs = [
                { id: 'library', label: 'Start', icon: 'ph-squares-four', tip: 'smartsvg.library' },
                { id: 'design', label: 'Design', icon: 'ph-cursor-click', tip: 'smartsvg.designTab' },
                { id: 'settings', label: 'Settings', icon: 'ph-sliders', tip: 'smartsvg.settings' },
                { id: 'docs', label: 'Docs', icon: 'ph-book-open', tip: 'smartsvg.describe' },
                { id: 'export', label: 'Export', icon: 'ph-export', tip: 'smartsvg.exportTab' },
                { id: 'raw', label: 'Raw SVG', icon: 'ph-code', tip: 'smartsvg.rawTab' }
            ];
            this._tabBadges = {};
            tabDefs.forEach((td) => {
                const b = el('button', 'ds-trans-tab-btn');
                b.type = 'button';
                if (td.tip) b.dataset.editorTooltip = td.tip;
                b.appendChild(el('i', 'ph-bold ' + td.icon));
                b.appendChild(document.createTextNode(' ' + td.label));
                const badge = el('span', 'svg-studio-tab-badge');
                badge.hidden = true;
                b.appendChild(badge);
                this._tabBadges[td.id] = badge;
                b.onclick = () => {
                    if (this._activeTab === td.id) return;
                    if (this._draft || this._colorDraft) {
                        this._showToast('Apply or cancel the current preview first.');
                        return;
                    }
                    const switchTo = () => {
                        this._pickerTarget = null;
                        this._behaviorPickerFor = null;
                        if (td.id === 'settings') this._allFields = true;
                        if (td.id === 'export' && this._exportMain) this._exportMain.scrollTop = 0;
                        this._activeTab = td.id;
                        this._renderAll();
                    };
                    if (this._activeTab === 'raw' && this._rawDirty) {
                        if (!this._applyRawTextarea()) return;
                    }
                    switchTo();
                };
                this._tabBtns[td.id] = b;
                tabs.appendChild(b);
            });
            hdr.appendChild(tabs);

            // Header Actions (Undo, Redo, Maximize, Done, Close)
            const actions = el('div', 'svg-studio-actions');

            this._btnUndo = el('button', 'btn-tool btn-tool-icon-only');
            this._btnUndo.type = 'button';
            this._btnUndo.title = 'Undo (Ctrl+Z)';
            this._btnUndo.appendChild(el('i', 'ph-bold ph-arrow-counter-clockwise'));
            this._btnUndo.onclick = () => this._undo();
            actions.appendChild(this._btnUndo);

            this._btnRedo = el('button', 'btn-tool btn-tool-icon-only');
            this._btnRedo.type = 'button';
            this._btnRedo.title = 'Redo (Ctrl+Y)';
            this._btnRedo.appendChild(el('i', 'ph-bold ph-arrow-clockwise'));
            this._btnRedo.onclick = () => this._redo();
            actions.appendChild(this._btnRedo);

            const btnMax = el('button', 'btn-tool btn-tool-icon-only');
            btnMax.type = 'button';
            btnMax.title = 'Maximize / Restore';
            btnMax.appendChild(el('i', 'ph-bold ph-arrows-out-simple'));
            btnMax.onclick = () => this._toggleMaximize();
            actions.appendChild(btnMax);

            let btnHelp = null;
            if (typeof HelpSystem !== 'undefined' && typeof HelpSystem.createEditorHelpLink === 'function') {
                btnHelp = HelpSystem.createEditorHelpLink({
                    linkText: 'Help',
                    linkClass: 'btn-tool svg-studio-help-btn',
                    iconPh: 'ph-question',
                    topic: 'Widgets',
                    widgetSub: 'smartsvg'
                });
            } else {
                btnHelp = el('button', 'btn-tool svg-studio-help-btn');
                btnHelp.type = 'button';
                btnHelp.appendChild(el('i', 'ph-bold ph-question'));
                btnHelp.appendChild(document.createTextNode(' Help'));
                btnHelp.onclick = () => {
                    if (typeof HelpSystem !== 'undefined' && typeof HelpSystem.openFromEditorSpec === 'function') {
                        HelpSystem.openFromEditorSpec({ topic: 'Widgets', widgetSub: 'smartsvg' });
                    }
                };
            }
            btnHelp.title = 'Open SmartSVG Widgets documentation';
            actions.appendChild(btnHelp);

            const btnApply = el('button', 'btn-tool');
            btnApply.type = 'button';
            btnApply.dataset.editorTooltip = 'smartsvg.applyStudio';
            btnApply.appendChild(el('i', 'ph-bold ph-floppy-disk'));
            btnApply.appendChild(document.createTextNode(' Apply'));
            btnApply.onclick = () => this._commitToWidget(false);
            actions.appendChild(btnApply);

            const btnDone = el('button', 'btn-tool primary');
            btnDone.type = 'button';
            btnDone.appendChild(el('i', 'ph-bold ph-check'));
            btnDone.appendChild(document.createTextNode(' Done'));
            this._doneDirtyDot = el('span', 'svg-studio-dirty-dot');
            this._doneDirtyDot.hidden = true;
            this._doneDirtyDot.title = 'Unsaved changes';
            btnDone.appendChild(this._doneDirtyDot);
            btnDone.onclick = () => this._commitToWidget(true);
            actions.appendChild(btnDone);

            const btnClose = el('button', 'ds-dialog-close');
            btnClose.type = 'button';
            btnClose.setAttribute('aria-label', 'Close');
            btnClose.appendChild(el('i', 'ph-bold ph-x'));
            btnClose.onclick = () => this._requestClose();
            actions.appendChild(btnClose);

            hdr.appendChild(actions);
            this._root.appendChild(hdr);

            this._colorBanner = null;

            // Community Update Banner (shown conditionally when a newer online version exists)
            this._updateBanner = el('div', 'svg-studio-banner svg-studio-update-banner svg-studio-compact-bar');
            this._updateBanner.hidden = true;
            this._root.appendChild(this._updateBanner);

            // Body
            const body = el('div', 'svg-studio-body');

            // Design keeps the three-column workspace. Other tabs re-parent the canvas.
            this._paneDesign = el('div', 'svg-studio-body');
            this._paneVisual = this._paneDesign;
            this._workspaceEl = el('div', 'svg-studio-workspace');

            // Left Layers
            this._layersPane = el('div', 'svg-studio-layers');
            const layerHdr = el('div', 'svg-studio-pane-hdr');
            layerHdr.appendChild(el('span', '', 'Layers'));
            const layerHdrActs = el('div', 'svg-studio-pane-hdr-actions');
            this._btnGroupLayers = el('button', 'btn-tool primary');
            this._btnGroupLayers.type = 'button';
            this._btnGroupLayers.title = 'Group selected layers (Ctrl+G)';
            this._btnGroupLayers.textContent = 'Group';
            this._btnGroupLayers.hidden = true;
            this._btnGroupLayers.onclick = () => this._groupSelectedElements();

            this._btnShowAllLayers = el('button', 'btn-tool');
            this._btnShowAllLayers.type = 'button';
            this._btnShowAllLayers.title = 'Unhide all peeked layers';
            this._btnShowAllLayers.textContent = 'Show All';
            this._btnShowAllLayers.hidden = true;
            this._btnShowAllLayers.onclick = () => {
                this._studioHiddenKeys.clear();
                this._applyStudioVisualHelpers();
                this._renderLayersTree();
                this._syncOverlays();
            };

            const btnClean = el('button', 'btn-tool');
            btnClean.type = 'button';
            btnClean.title = 'Remove extra editor clutter and comments to shrink file size';
            btnClean.textContent = 'Clean SVG';
            btnClean.onclick = () => this._runCleanSvg();
            layerHdrActs.appendChild(this._btnGroupLayers);
            layerHdrActs.appendChild(this._btnShowAllLayers);
            layerHdrActs.appendChild(btnClean);
            layerHdr.appendChild(layerHdrActs);
            this._layersPane.appendChild(layerHdr);
            this._layersListEl = el('div', 'svg-studio-layers-list');
            this._layersPane.appendChild(this._layersListEl);
            this._workspaceEl.appendChild(this._layersPane);

            // Center Canvas
            const center = el('div', 'svg-studio-center');
            this._center = center;
            const cBar = el('div', 'svg-studio-canvas-toolbar svg-studio-compact-bar');
            const cBarLeft = el('div', 'svg-studio-edit-tools flex items-center gap-1 flex-wrap');
            this._editTools = cBarLeft;
            const btnToggleLayers = el('button', 'btn-tool btn-tool-icon-only');
            btnToggleLayers.type = 'button';
            btnToggleLayers.title = 'Show / Hide Layers';
            btnToggleLayers.appendChild(el('i', 'ph-bold ph-sidebar-simple'));
            btnToggleLayers.onclick = () => {
                this._layersCollapsed = !this._layersCollapsed;
                this._workspaceEl.classList.toggle('is-layers-collapsed', this._layersCollapsed);
                setTimeout(() => this._syncOverlays(), 30);
            };
            cBarLeft.appendChild(btnToggleLayers);
            cBarLeft.appendChild(el('span', 'svg-studio-toolbar-sep'));

            this._btnBoxSelect = el('button', 'btn-tool');
            this._btnBoxSelect.type = 'button';
            this._btnBoxSelect.title = 'Drag a selection box over shapes to move and scale them together (or drag from outside the graphic)';
            this._btnBoxSelect.appendChild(el('i', 'ph-bold ph-selection'));
            this._btnBoxSelect.appendChild(document.createTextNode(' Box Select'));
            this._btnBoxSelect.onclick = () => {
                this._setBoxSelectMode(!this._boxSelectMode);
                if (this._boxSelectMode) {
                    this._showToast('Drag a box over shapes to select and scale them together');
                }
            };
            cBarLeft.appendChild(this._btnBoxSelect);

            this._btnDrawZone = el('button', 'btn-tool');
            this._btnDrawZone.type = 'button';
            this._btnDrawZone.title = 'Draw a transparent clickable zone on top of any artwork';
            this._btnDrawZone.appendChild(el('i', 'ph-bold ph-selection-plus'));
            this._btnDrawZone.appendChild(document.createTextNode(' Click Zone'));
            this._btnDrawZone.onclick = () => {
                this._setDrawZoneMode(!this._drawZoneMode);
                if (this._drawZoneMode) {
                    this._showToast('Drag across any button or area to create a Click Zone');
                }
            };
            cBarLeft.appendChild(this._btnDrawZone);

            this._btnDrawPath = el('button', 'btn-tool');
            this._btnDrawPath.type = 'button';
            this._btnDrawPath.title = 'Draw a slider path by placing points';
            this._btnDrawPath.dataset.editorTooltip = 'smartsvg.dragPath';
            this._btnDrawPath.appendChild(el('i', 'ph-bold ph-pen-nib'));
            this._btnDrawPath.appendChild(document.createTextNode(' Slider Path'));
            this._btnDrawPath.onclick = () => {
                if (this._drawPathMode) {
                    this._setDrawPathMode(false);
                    return;
                }
                this._penKind = 'slider';
                this._setDrawPathMode(true);
                this._showToast('Click to place a point. Drag to pull its curve.');
            };
            cBarLeft.appendChild(this._btnDrawPath);

            const insert = this._makeSelect([
                { value: '', text: 'Add to Canvas' },
                { value: 'text', text: 'Add Text' }, { value: 'image', text: 'Add Image' },
                { value: 'rect', text: 'Rectangle' }, { value: 'circle', text: 'Circle' },
                { value: 'line', text: 'Line' }
            ], '', kind => {
                if (!kind) return;
                insert.value = '';
                this._setDrawZoneMode(false);
                this._setBoxSelectMode(false);
                if (kind === 'line') {
                    this._penKind = 'line';
                    this._setDrawPathMode(true);
                    this._showToast('Click to place a point. Drag to pull its curve.');
                    return;
                }
                this._setDrawPathMode(false);
                if (kind === 'text') this._addTextElement();
                else if (kind === 'image') this._addImageElement();
                else {
                    this._drawShape = kind;
                    this._setDrawZoneMode(true);
                    this._showToast('Drag on the drawing to add a shape. Press Escape to cancel.');
                }
            });
            insert.dataset.editorTooltip = 'smartsvg.draw';
            insert.classList.add('svg-studio-insert');
            this._insertSelect = insert;
            cBarLeft.appendChild(insert);

            cBarLeft.appendChild(el('span', 'svg-studio-toolbar-sep'));

            this._btnShowZones = el('button', 'btn-tool is-pressed');
            this._btnShowZones.type = 'button';
            this._btnShowZones.title = 'Show click zones and slider tracks. Turn off to click shapes underneath';
            this._btnShowZones.appendChild(el('i', 'ph-bold ph-bounding-box'));
            this._btnShowZones.appendChild(document.createTextNode(' Zones'));
            this._btnShowZones.onclick = () => {
                this._showClickZones = !this._showClickZones;
                this._btnShowZones.classList.toggle('is-pressed', this._showClickZones);
                this._applyStudioVisualHelpers();
                this._syncOverlays();
                this._showToast(this._showClickZones ? 'Click Zones visible' : 'Click Zones hidden (click passes through to underlying shapes)');
            };
            cBarLeft.appendChild(this._btnShowZones);

            this._btnTestTap = el('button', 'btn-tool');
            this._btnTestTap.type = 'button';
            this._btnTestTap.title = 'Click rigged zones on the canvas to test live tap actions';
            this._btnTestTap.appendChild(el('i', 'ph-bold ph-hand-tap'));
            this._btnTestTap.appendChild(document.createTextNode(' Test Taps'));
            this._btnTestTap.onclick = () => {
                if (!this._testTapMode) {
                    this._setDrawZoneMode(false);
                    this._setDrawPathMode(false);
                    this._setBoxSelectMode(false);
                }
                this._testTapMode = !this._testTapMode;
                this._btnTestTap.classList.toggle('is-pressed', this._testTapMode);
                if (this._svgMount && this._testTapMode) {
                    this._svgMount.classList.remove('can-move-shape');
                }
                this._applyStudioVisualHelpers();
                this._syncOverlays();
                this._syncCanvasChrome();
                this._showToast(this._testTapMode ? 'Test Taps is on. Clicks try actions and drags follow slider tracks.' : 'Select mode. Drag shapes to move them or use the handles to scale.');
            };
            cBarLeft.appendChild(this._btnTestTap);
            cBar.appendChild(cBarLeft);

            const cBarRight = el('div', 'flex items-center gap-2');
            this._colorChip = el('button', 'btn-tool svg-studio-color-chip');
            this._colorChip.type = 'button';
            this._colorChip.hidden = true;
            this._colorChip.dataset.editorTooltip = 'smartsvg.colorsMode';
            this._colorChip.onclick = () => this._openColorsMode();
            cBarRight.appendChild(this._colorChip);
            const zoomGroup = el('div', 'svg-studio-zoom-group');
            const btnZoomOut = el('button', 'btn-tool btn-tool-icon-only');
            btnZoomOut.type = 'button';
            btnZoomOut.title = 'Zoom Out';
            btnZoomOut.appendChild(el('i', 'ph-bold ph-minus'));
            btnZoomOut.onclick = () => this._setCanvasZoom((this._canvasZoom || 1) - 0.25);

            this._zoomReadout = el('button', 'svg-studio-zoom-readout', '100%');
            this._zoomReadout.type = 'button';
            this._zoomReadout.title = 'Reset Zoom to Fit';
            this._zoomReadout.onclick = () => this._setCanvasZoom(1);

            const btnZoomIn = el('button', 'btn-tool btn-tool-icon-only');
            btnZoomIn.type = 'button';
            btnZoomIn.title = 'Zoom In';
            btnZoomIn.appendChild(el('i', 'ph-bold ph-plus'));
            btnZoomIn.onclick = () => this._setCanvasZoom((this._canvasZoom || 1) + 0.25);

            zoomGroup.appendChild(btnZoomOut);
            zoomGroup.appendChild(this._zoomReadout);
            zoomGroup.appendChild(btnZoomIn);
            cBarRight.appendChild(zoomGroup);

            this._btnPreviewTheme = el('button', 'btn-tool');
            this._btnPreviewTheme.type = 'button';
            this._btnPreviewTheme.title = 'Switch canvas preview backdrop between dark and light';
            this._btnPreviewTheme.onclick = () => {
                this._previewThemeMode = this._previewThemeMode === 'light' ? 'dark' : 'light';
                this._syncPreviewThemeClass();
            };
            cBarRight.appendChild(this._btnPreviewTheme);
            cBar.appendChild(cBarRight);
            center.appendChild(cBar);

            this._canvasStatus = el('div', 'svg-studio-mode-status');
            this._canvasStatus.hidden = true;
            center.appendChild(this._canvasStatus);

            this._canvasStage = el('div', 'svg-studio-canvas-stage');
            this._marqueeBox = el('div', 'svg-studio-marquee-box');
            this._marqueeBox.hidden = true;
            this._previewCard = el('div', 'svg-studio-preview-card');
            this._svgMount = el('div', 'svg-studio-svg-mount');
            this._overlayLayer = el('div', 'svg-studio-overlay-layer');
            this._hitZonesLayer = el('div', 'svg-studio-hitzones-layer');
            this._multiBoxesLayer = el('div', 'svg-studio-multi-layer');
            this._drawPreviewBox = el('div', 'svg-studio-draw-preview');
            this._drawPreviewBox.hidden = true;
            this._hoverBox = el('div', 'svg-studio-hover-box');
            this._hoverBox.hidden = true;
            this._selectBox = el('div', 'svg-studio-select-box');
            this._selectBox.hidden = true;
            this._centerCrosshair = el('div', 'svg-studio-center-crosshair');
            this._centerCrosshair.title = 'Center scaling pivot point';
            this._centerCrosshair.hidden = true;
            this._selectBox.appendChild(this._centerCrosshair);
            this._resizeHandles = [];
            ['nw', 'ne', 'sw', 'se', 'n', 's', 'e', 'w'].forEach((dir) => {
                const rh = el('button', 'svg-studio-resize-handle rh-' + dir);
                rh.type = 'button';
                rh.title = dir.length === 2 ? 'Drag to scale (hold Shift for free aspect)' : 'Drag to stretch';
                rh.setAttribute('data-handle', dir);
                this._bindScaleHandleDrag(rh, dir);
                this._selectBox.appendChild(rh);
                this._resizeHandles.push(rh);
            });
            this._pivotHandle = el('div', 'svg-studio-pivot-handle', '+');
            this._pivotHandle.title = 'Drag to move rotation pivot';
            this._pivotHandle.hidden = true;
            this._pathPreview = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            this._pathPreview.setAttribute('class', 'svg-studio-path-preview');
            this._pathPreview.setAttribute('width', '100%');
            this._pathPreview.setAttribute('height', '100%');
            this._pathPreview.hidden = true;
            this._pathPreviewPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            this._pathPreviewPath.setAttribute('class', 'svg-studio-pen-stroke');
            this._pathPreview.appendChild(this._pathPreviewPath);
            this._pathPreviewRubber = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            this._pathPreviewRubber.setAttribute('class', 'svg-studio-pen-rubber');
            this._pathPreview.appendChild(this._pathPreviewRubber);
            this._pathHandlesLayer = el('div', 'svg-studio-path-layer');
            this._overlayLayer.appendChild(this._hitZonesLayer);
            this._overlayLayer.appendChild(this._multiBoxesLayer);
            this._overlayLayer.appendChild(this._pathPreview);
            this._overlayLayer.appendChild(this._drawPreviewBox);
            this._overlayLayer.appendChild(this._hoverBox);
            this._overlayLayer.appendChild(this._selectBox);
            this._overlayLayer.appendChild(this._pivotHandle);
            this._overlayLayer.appendChild(this._pathHandlesLayer);

            this._previewCard.appendChild(this._svgMount);
            this._previewCard.appendChild(this._overlayLayer);
            this._canvasStage.appendChild(this._previewCard);
            this._canvasStage.appendChild(this._marqueeBox);

            center.appendChild(this._canvasStage);

            this._toastEl = el('div', 'svg-studio-toast');
            this._toastEl.hidden = true;
            center.appendChild(this._toastEl);

            this._breadcrumbEl = el('div', 'svg-studio-breadcrumb');
            center.appendChild(this._breadcrumbEl);

            this._workspaceEl.appendChild(center);

            // Right Inspector
            this._inspectorEl = el('div', 'svg-studio-inspector');
            this._workspaceEl.appendChild(this._inspectorEl);

            this._paneDesign.appendChild(this._workspaceEl);

            // Bottom Live Test Bench (re-parented beside Settings, Docs, and Export)
            this._testBenchEl = el('div', 'svg-studio-testbench svg-studio-compact-bar');
            this._paneDesign.appendChild(this._testBenchEl);
            body.appendChild(this._paneDesign);

            const makeSplit = (mainClass) => {
                const split = el('div', 'svg-studio-split');
                const main = el('div', 'svg-studio-page ' + mainClass);
                const stage = el('div', 'svg-studio-stage-col');
                const toggle = el('button', 'btn-tool svg-studio-preview-toggle');
                toggle.type = 'button';
                toggle.textContent = 'Preview';
                toggle.onclick = () => {
                    this._stageCollapsed = !this._stageCollapsed;
                    this._placeStage();
                    setTimeout(() => this._syncOverlays(), 30);
                };
                stage.appendChild(toggle);
                split.appendChild(main);
                split.appendChild(stage);
                split.hidden = true;
                body.appendChild(split);
                return { split, main, stage, toggle };
            };

            this._paneLibrary = el('div', 'svg-studio-page svg-studio-library');
            this._paneLibrary.hidden = true;
            body.appendChild(this._paneLibrary);

            const settingsSplit = makeSplit('svg-studio-settings');
            this._paneSettings = settingsSplit.split;
            this._paneControls = settingsSplit.main;
            this._settingsStage = settingsSplit.stage;
            this._settingsPreviewBtn = settingsSplit.toggle;

            const docsSplit = makeSplit('svg-studio-describe');
            this._paneDocs = docsSplit.split;
            this._paneDescribe = docsSplit.main;
            this._docsStage = docsSplit.stage;

            const exportSplit = makeSplit('svg-studio-export');
            this._paneExport = exportSplit.split;
            this._exportMain = exportSplit.main;
            this._exportStage = exportSplit.stage;

            this._stageSlots = {
                settings: this._settingsStage,
                docs: this._docsStage,
                export: this._exportStage
            };

            // Raw SVG
            this._paneRaw = el('div', 'svg-studio-raw-pane');
            this._paneRaw.hidden = true;
            body.appendChild(this._paneRaw);

            this._root.appendChild(body);

            const resizeHandle = el('div', 'svg-studio-resize');
            this._root.appendChild(resizeHandle);

            document.body.appendChild(this._backdrop);
            document.body.appendChild(this._root);

            this._bindWindowDrag(hdr);
            this._bindWindowResize(resizeHandle);
            this._bindCanvasEvents();
            this._bindPivotDrag();
            this._syncPreviewThemeClass();

            this._onKeyDown = (e) => {
                if (e.target.closest?.('dialog.ss-dialog')) return;
                if (this._draft) {
                    if (e.key === 'Escape') {
                        if (global.EditorColorPicker?.isPanelOpen?.()) {
                            EditorColorPicker.closePanel();
                            e.preventDefault();
                            e.stopImmediatePropagation();
                            return;
                        }
                        e.preventDefault();
                        e.stopImmediatePropagation();
                        this._finishDraft(false);
                    }
                    return;
                }
                if (e.key === 'Escape') {
                    if (typeof DialogHost !== 'undefined' && (DialogHost.isOpen('svg-gallery') || DialogHost.isOpen('svg-export'))) {
                        return;
                    }
                    e.preventDefault();
                    e.stopPropagation();
                    if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
                    if (typeof EditorColorPicker !== 'undefined' && typeof EditorColorPicker.isPanelOpen === 'function' && EditorColorPicker.isPanelOpen()) {
                        EditorColorPicker.closePanel();
                        return;
                    }
                    if (typeof HelpSystem !== 'undefined' && HelpSystem.isOpen && typeof HelpSystem.toggle === 'function') {
                        HelpSystem.toggle();
                        return;
                    }
                    if (this._pickerTarget) {
                        this._pickerTarget = null;
                        this._syncCanvasChrome();
                        this._showToast('Selection canceled');
                    }
                    else if (this._drawPathMode) this._setDrawPathMode(false);
                    else if (this._drawZoneMode) this._setDrawZoneMode(false);
                    else if (this._boxSelectMode) this._setBoxSelectMode(false);
                    else if (this._subModal) this._closeSubModal();
                    else if (this._selectedOrigIds && this._selectedOrigIds.length > 0) {
                        this._setSelection([]);
                        this._renderLayersTree();
                        this._renderBreadcrumb();
                        this._renderInspector();
                        this._syncOverlays();
                    }
                    else this._requestClose();
                    return;
                }
                const activeEl = document.activeElement;
                const tag = activeEl ? activeEl.tagName : '';
                const isTyping = tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT' || (activeEl && activeEl.isContentEditable);
                if (isTyping) return;
                if (this._drawPathMode && (e.key === 'Enter' || e.key === 'Backspace')) {
                    e.preventDefault();
                    e.stopPropagation();
                    if (e.key === 'Enter') this._setDrawPathMode(false);
                    else this._penRemoveLastPoint();
                    return;
                }

                const lowerKey = String(e.key || '').toLowerCase();
                const modKey = !!(e.ctrlKey || e.metaKey);

                if (modKey && lowerKey === 'z' && !e.shiftKey) {
                    e.preventDefault();
                    e.stopPropagation();
                    if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
                    this._undo();
                } else if (modKey && (lowerKey === 'y' || (e.shiftKey && lowerKey === 'z'))) {
                    e.preventDefault();
                    e.stopPropagation();
                    if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
                    this._redo();
                } else if (modKey && lowerKey === 'a') {
                    if (this._activeTab === 'design' && !this._subModal && !this._testTapMode) {
                        e.preventDefault();
                        e.stopPropagation();
                        if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
                        this._selectAllTopLevel();
                    }
                } else if (modKey && lowerKey === 'd') {
                    e.preventDefault();
                    e.stopPropagation();
                    if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
                    const topIds = this._getTopLevelSelectedIds();
                    if (this._activeTab === 'design' && !this._subModal && topIds.length && !this._isBackgroundSelected()) {
                        if (topIds.length > 1) this._duplicateElements(topIds);
                        else this._duplicateElement(topIds[0]);
                    }
                } else if (modKey && lowerKey === 'g') {
                    e.preventDefault();
                    e.stopPropagation();
                    if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
                    if (this._activeTab === 'design' && !this._subModal && this._selectedOrigIds.length >= 2) {
                        this._groupSelectedElements();
                    }
                } else if (e.key === 'Delete' || e.key === 'Backspace') {
                    e.preventDefault();
                    e.stopPropagation();
                    if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
                    const topIds = this._getTopLevelSelectedIds();
                    if (this._activeTab === 'design' && !this._subModal && !this._testTapMode && topIds.length && !this._isBackgroundSelected()) {
                        if (topIds.length > 1) this._deleteElements(topIds);
                        else this._deleteElement(topIds[0]);
                    }
                } else if (modKey && (lowerKey === 'c' || lowerKey === 'x' || lowerKey === 'v')) {
                    e.stopPropagation();
                    if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
                } else if (this._activeTab === 'design' && !this._subModal && !this._testTapMode && this._selectedOrigId) {
                    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                        e.preventDefault();
                        e.stopPropagation();
                        if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
                        const step = e.shiftKey ? 10 : 1;
                        const ndx = e.key === 'ArrowLeft' ? -step : (e.key === 'ArrowRight' ? step : 0);
                        const ndy = e.key === 'ArrowUp' ? -step : (e.key === 'ArrowDown' ? step : 0);
                        if (this._isBackgroundSelected()) {
                            this._nudgeBackgroundFrame(ndx, ndy);
                        } else {
                            const topIds = this._getTopLevelSelectedIds();
                            if (topIds.length > 1) this._nudgeElements(topIds, ndx, ndy);
                            else this._nudgeElement(this._selectedOrigId, ndx, ndy);
                        }
                    }
                }
            };
            document.addEventListener('keydown', this._onKeyDown, true);
        },

        _toggleMaximize: function () {
            if (!this._root) return;
            if (!this._isMaximized) {
                const r = this._root.getBoundingClientRect();
                this._preMaxBounds = { left: r.left, top: r.top, width: r.width, height: r.height };
                this._isMaximized = true;
                this._root.classList.add('is-maximized');
                this._applyBounds({
                    left: 8,
                    top: 8,
                    width: window.innerWidth - 16,
                    height: window.innerHeight - 16
                });
            } else {
                this._isMaximized = false;
                this._root.classList.remove('is-maximized');
                if (this._preMaxBounds) this._applyBounds(this._preMaxBounds);
            }
            setTimeout(() => this._syncOverlays(), 30);
        },

        _bindWindowDrag: function (hdr) {
            hdr.addEventListener('mousedown', (e) => {
                if (this._isMaximized) return;
                if (e.target.closest('button, select, input')) return;
                e.preventDefault();
                const startX = e.clientX;
                const startY = e.clientY;
                const rect = this._root.getBoundingClientRect();
                const onMove = (me) => {
                    const nx = Math.max(8, Math.min(window.innerWidth - 120, rect.left + (me.clientX - startX)));
                    const ny = Math.max(8, Math.min(window.innerHeight - 80, rect.top + (me.clientY - startY)));
                    this._root.style.left = nx + 'px';
                    this._root.style.top = ny + 'px';
                };
                const onUp = () => {
                    document.removeEventListener('mousemove', onMove);
                    document.removeEventListener('mouseup', onUp);
                    this._saveBounds();
                };
                document.addEventListener('mousemove', onMove);
                document.addEventListener('mouseup', onUp);
            });
        },

        _bindWindowResize: function (handle) {
            handle.addEventListener('mousedown', (e) => {
                if (this._isMaximized) return;
                e.preventDefault();
                const startX = e.clientX;
                const startY = e.clientY;
                const rect = this._root.getBoundingClientRect();
                const onMove = (me) => {
                    const nw = Math.max(880, Math.min(window.innerWidth - rect.left - 8, rect.width + (me.clientX - startX)));
                    const nh = Math.max(520, Math.min(window.innerHeight - rect.top - 8, rect.height + (me.clientY - startY)));
                    this._root.style.width = nw + 'px';
                    this._root.style.height = nh + 'px';
                    this._syncOverlays();
                };
                const onUp = () => {
                    document.removeEventListener('mousemove', onMove);
                    document.removeEventListener('mouseup', onUp);
                    this._saveBounds();
                };
                document.addEventListener('mousemove', onMove);
                document.addEventListener('mouseup', onUp);
            });
        },

        _setCanvasZoom: function (nextZoom) {
            const z = Math.max(0.5, Math.min(3, Math.round((Number(nextZoom) || 1) * 4) / 4));
            const oldZ = this._canvasZoom || 1;
            this._canvasZoom = z;
            if (this._zoomReadout) {
                this._zoomReadout.textContent = Math.round(z * 100) + '%';
            }
            if (this._frameCanvasLock && Math.abs(z - 1) < 0.01) {
                this._clearFrameCanvasLock();
            } else if (this._frameCanvasLock && oldZ > 0) {
                const ratio = z / oldZ;
                this._frameCanvasLock.pxX *= ratio;
                this._frameCanvasLock.pxY *= ratio;
            }
            if (this._previewCard && this._canvasStage) {
                if (Math.abs(z - 1) < 0.01) {
                    this._previewCard.style.width = '';
                    this._previewCard.style.height = '';
                    this._previewCard.style.maxWidth = '';
                    this._previewCard.style.maxHeight = '';
                    this._previewCard.style.transform = '';
                } else if (!this._frameCanvasLock) {
                    const baseW = Math.min(520, Math.max(220, this._canvasStage.clientWidth - 48));
                    const baseH = Math.min(400, Math.max(180, this._canvasStage.clientHeight - 48));
                    this._previewCard.style.width = Math.round(baseW * z) + 'px';
                    this._previewCard.style.height = Math.round(baseH * z) + 'px';
                    this._previewCard.style.maxWidth = 'none';
                    this._previewCard.style.maxHeight = 'none';
                }
            }
            this._syncStudioSvgFrameSize();
            this._syncOverlays();
            setTimeout(() => this._syncOverlays(), 20);
        },

        _syncPreviewThemeClass: function () {
            if (!this._canvasStage) return;
            const isLight = this._previewThemeMode === 'light';
            this._canvasStage.classList.toggle('is-preview-light', isLight);
            this._canvasStage.classList.toggle('is-preview-dark', !isLight);
            if (this._btnPreviewTheme) {
                this._btnPreviewTheme.textContent = '';
                this._btnPreviewTheme.appendChild(el('i', 'ph-bold ' + (isLight ? 'ph-sun' : 'ph-moon')));
                this._btnPreviewTheme.appendChild(document.createTextNode(isLight ? ' Light' : ' Dark'));
            }
        },

        _showToast: function (msg) {
            if (!this._toastEl) return;
            this._toastEl.textContent = msg;
            this._toastEl.hidden = false;
            if (this._toastTimer) clearTimeout(this._toastTimer);
            this._toastTimer = setTimeout(() => {
                if (this._toastEl) this._toastEl.hidden = true;
            }, Math.min(12000, Math.max(2400, String(msg).length * 55)));
        },

        _copyIssues: function (issues, bp) {
            const lines = issues.map((issue, i) => {
                const code = /^code:(\d+)$/.exec(issue.field || '');
                let path = code ? 'setup.code[' + code[1] + ']' : issue.setup ? 'setup.topics' : 'SVG / ds-svg-config';
                const mapping = /^(suffix|formula):(.+)$/.exec(issue.field || '');
                if (mapping) {
                    const [list, input] = JSON.parse(mapping[2]);
                    if (list) path += '.repeaters[' + JSON.stringify(list) + ']';
                    path += '.connections[' + JSON.stringify(input) + '].' + mapping[1];
                } else if (issue.field === 'prefix') path += '.prefix';
                if (code && bp && issue.kind === 'missing-prefix') {
                    const fix = SmartSvgWidget.homeyPrefixFix(bp.setup.code[Number(code[1])], '');
                    if (fix) path += '.source, line ' + fix.line + ' (' + fix.name + ')';
                }
                return (i + 1) + '. ' + path + ' — ' + issue.text;
            });
            this._copyText([
                'Fix these Dashboard Studio validation errors in the SmartSVG you generated earlier in this chat. Return the complete corrected SVG in one code block, ready to import.',
                '', ...lines
            ].join('\n'), 'Copied. Paste this into the chat that generated your SmartSVG.');
        },

        _issuePanel: function (issues, mode) {
            const panel = el('div', 'svg-share-error svg-studio-error-panel');
            const count = issues.length;
            const title = mode === 'export' ? 'Fix Before Exporting' : mode === 'docs' ? 'Setup Error' + (count === 1 ? '' : 's') : 'SVG Error' + (count === 1 ? '' : 's');
            const header = el('div', 'svg-studio-error-header');
            const heading = el('strong', 'svg-studio-error-title');
            const icon = el('i', 'ph-bold ph-warning-circle');
            icon.setAttribute('aria-hidden', 'true');
            heading.append(icon, document.createTextNode(title));
            if (mode === 'export') heading.appendChild(el('span', 'svg-studio-tab-badge', count + (count === 1 ? ' error' : ' errors'))).dataset.level = 'error';
            header.appendChild(heading);
            if (mode !== 'docs') header.appendChild(this._button('Copy Errors for AI', 'review', () => this._copyIssues(issues, this._blueprint), 'ph-copy'));
            panel.appendChild(header);
            for (const issue of issues) {
                const item = el('div', 'svg-studio-error-item');
                const script = /^code:(\d+)$/.exec(issue.field || '');
                const design = issue.b && this._runtimeCtx?.idMap?.[issue.b.target];
                let label = issue.setup ? 'Topic Connections' : design ? 'Design' : 'Raw SVG';
                if (script && mode !== 'raw') {
                    const index = Number(script[1]);
                    const format = this._blueprint.setup?.code?.[index]?.format;
                    label = 'Script ' + (index + 1) + ' · ' + (SmartSvgWidget.setupFormats[format] || 'Companion Scripts');
                } else if (issue.field === 'prefix') label = 'Default Topic Prefix';
                if (mode === 'export' || (mode === 'docs' && (script || issue.field === 'prefix'))) item.appendChild(el('b', '', label));
                const message = el('p');
                // Highlight only the validator's examples. Never include the user's script.
                const example = /("homeassistant\/event\/\[\[ds:prefix\]\]-title"|\[\[ds:prefix\]\])/;
                const text = script && mode !== 'raw'
                    ? issue.text.replace(/^Script [0-9]+ \([^)]+\) /, 'This script ')
                    : issue.text;
                text.split(example).forEach((part, i) => {
                    if (part) message.appendChild(i % 2 ? el('code', '', part) : document.createTextNode(part));
                });
                item.appendChild(message);
                if (mode === 'export') {
                    const jump = issue.setup ? 'Review in Docs' : design ? 'Review in Design' : 'Review Raw SVG';
                    item.appendChild(this._button(jump, 'review', () => {
                        if (issue.setup) {
                            this._docsUserPreview = false;
                            this._setupIssueField = issue.field;
                            this._fieldFocus = 'widget-setup';
                            this._activeTab = 'docs';
                            this._renderAll();
                        } else if (design) this._visitUse(issue.scope, issue.b);
                        else this._tabBtns.raw?.click();
                    }, 'ph-arrow-up-right'));
                }
                panel.appendChild(item);
            }
            return panel;
        },

        _reportIssues: function (host, issues) {
            host.replaceChildren();
            host.hidden = !issues.length;
            if (!issues.length) return;
            host.setAttribute('role', 'status');
            host.classList.add('svg-studio-issues');
            host.appendChild(this._issuePanel(issues, 'raw'));
        },

        _copyText: function (text, successMsg) {
            const value = String(text || '');
            const legacyCopy = () => {
                try {
                    const ta = document.createElement('textarea');
                    ta.value = value;
                    ta.setAttribute('readonly', '');
                    ta.style.position = 'fixed';
                    ta.style.left = '-9999px';
                    ta.style.top = '0';
                    document.body.appendChild(ta);
                    ta.focus();
                    ta.select();
                    if (typeof ta.setSelectionRange === 'function') ta.setSelectionRange(0, value.length);
                    const ok = document.execCommand('copy');
                    document.body.removeChild(ta);
                    return !!ok;
                } catch (_err) {
                    return false;
                }
            };
            const done = () => this._showToast(successMsg || 'Copied to clipboard');
            const fail = () => this._showToast('Copy failed. Allow clipboard access for this site and try again.');
            if (legacyCopy()) {
                done();
                return;
            }
            if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                navigator.clipboard.writeText(value).then(done).catch(fail);
                return;
            }
            fail();
        },

        _renderTabVisibility: function () {
            Object.keys(this._tabBtns).forEach((k) => {
                this._tabBtns[k].classList.toggle('is-active', k === this._activeTab);
            });
            if (this._paneLibrary) this._paneLibrary.hidden = this._activeTab !== 'library';
            if (this._paneDesign) this._paneDesign.hidden = this._activeTab !== 'design';
            if (this._paneSettings) this._paneSettings.hidden = this._activeTab !== 'settings';
            if (this._paneDocs) this._paneDocs.hidden = this._activeTab !== 'docs';
            if (this._paneExport) this._paneExport.hidden = this._activeTab !== 'export';
            if (this._paneRaw) this._paneRaw.hidden = this._activeTab !== 'raw';
            if (this._inspectorEl) this._inspectorEl.hidden = this._activeTab !== 'design';
            this._placeStage();
        },

        _placeStage: function () {
            if (!this._center || !this._testBenchEl) return;
            const tab = this._activeTab;
            const side = this._stageSlots ? this._stageSlots[tab] : null;
            const previewTab = tab === 'design' || tab === 'settings' || tab === 'docs' || tab === 'export';
            if (!previewTab) {
                this._center.hidden = true;
                this._testBenchEl.hidden = true;
                return;
            }
            if (tab === 'design') {
                if (this._center.parentNode !== this._workspaceEl) {
                    this._inspectorEl.before(this._center);
                }
                if (this._testBenchEl.parentNode !== this._paneDesign) {
                    this._paneDesign.appendChild(this._testBenchEl);
                }
                this._center.classList.remove('is-view-stage');
            } else if (side) {
                side.classList.toggle('is-collapsed', !!this._stageCollapsed);
                if (side.parentNode) side.parentNode.classList.toggle('is-stage-collapsed', !!this._stageCollapsed);
                if (this._center.parentNode !== side) side.appendChild(this._center);
                if (this._testBenchEl.parentNode !== side) side.appendChild(this._testBenchEl);
                this._center.classList.add('is-view-stage');
            }
            this._center.hidden = tab !== 'design' && !!this._stageCollapsed;
            this._testBenchEl.hidden = tab !== 'design' && !!this._stageCollapsed;
        },

        _syncTabBadges: function () {
            if (!this._tabBadges) return;
            const colors = this._scanHardcodedColors();
            const review = SmartSvgWidget.reviewSvgSave(this._cleanMarkup, this._blueprint);
            const setBadge = (id, text) => {
                const badge = this._tabBadges[id];
                if (!badge) return;
                badge.hidden = !text;
                badge.textContent = text || '';
            };
            setBadge('design', colors.length ? String(colors.length) : '');
            const hasUpdate = Boolean(this._updateBannerInfo && this._updateBannerInfo.hasUpdate);
            setBadge('library', hasUpdate ? ('v' + this._updateBannerInfo.remoteVersion) : '');
            if (this._tabBadges.library) this._tabBadges.library.dataset.level = hasUpdate ? 'update' : '';
            const setupCount = review.issues.filter(i => i.setup).length;
            setBadge('docs', setupCount ? String(setupCount) : '');
            setBadge('settings', review.issues.length > setupCount ? String(review.issues.length - setupCount) : '');
            for (const id of ['docs', 'settings']) {
                if (this._tabBadges[id]) this._tabBadges[id].dataset.level = 'error';
            }
            const errors = review.issues.length;
            const warnings = review.warnings.length + review.notes.length;
            const count = errors || warnings;
            const label = errors ? 'error' : 'warning';
            setBadge('export', count ? count + ' ' + label + (count === 1 ? '' : 's') : '');
            if (this._tabBadges.export) this._tabBadges.export.dataset.level = label;
        },

        _renderStagePreview: function () {
            if (this._frameCanvasLock) this._clearFrameCanvasLock();
            if (this._previewMountSig !== this._cleanMarkup || !this._runtimeCtx) {
                this._mountPreviewSvg();
                this._previewMountSig = this._cleanMarkup;
            } else {
                this._refreshPreviewRuntime();
            }
            this._renderTestBench();
            this._syncOverlays();
            setTimeout(() => this._syncOverlays(), 30);
        },

        _renderAll: function () {
            this._syncHeaderMeta();
            this._syncUndoButtons();
            this._renderTabVisibility();
            this._syncColorChip();
            this._syncTabBadges();
            if (this._frameLockTab && this._frameLockTab !== this._activeTab && this._frameCanvasLock) {
                this._clearFrameCanvasLock();
            }
            this._frameLockTab = this._activeTab;
            if (this._activeTab === 'design') this._renderVisualAll();
            else if (this._activeTab === 'settings') {
                this._renderControlsTab();
                this._renderStagePreview();
            } else if (this._activeTab === 'docs') {
                this._renderDescribeTab();
                this._renderStagePreview();
            } else if (this._activeTab === 'export') {
                this._renderStagePreview();
                this._renderExportTab();
            }             else if (this._activeTab === 'library') this._renderLibraryTab();
            else if (this._activeTab === 'raw') this._renderRawTab();
            this._syncCanvasChrome();
        },

        _renderVisualAll: function () {
            this._mountPreviewSvg();
            this._previewMountSig = this._cleanMarkup;
            this._renderLayersTree();
            this._renderBreadcrumb();
            this._renderInspector();
            this._renderTestBench();
            this._syncOverlays();
            setTimeout(() => this._syncOverlays(), 10);
        },

        _syncHeaderMeta: function () {
            const full = SmartSvgWidget.serializeSvgWithBlueprint(this._cleanMarkup, this._blueprint);
            const bytes = new Blob([full]).size;
            if (this._nameChip) {
                this._nameChip.textContent = (this._blueprint && this._blueprint.meta && this._blueprint.meta.name) || 'SmartSVG';
            }
            if (this._sizeChip) {
                const hasRaster = this._cleanMarkup.indexOf('data:image/') !== -1;
                this._sizeChip.textContent = formatBytes(bytes) + (hasRaster ? ' (Raster)' : '');
                this._sizeChip.classList.toggle('is-warn', bytes > BLOAT_WARN_BYTES || hasRaster);
                this._sizeChip.title = bytes > BLOAT_WARN_BYTES
                    ? 'Large SVG (>100 KB). Consider using Clean SVG to shrink file size.'
                    : (hasRaster ? 'Contains embedded image data. Pure vectors stay smaller and sharper.' : 'SVG file size');
            }
        },

        _scanHardcodedColors: function () {
            const parsed = parseSvgDoc(this._cleanMarkup);
            if (!parsed) return [];
            const found = {};
            const add = (val, id) => {
                if (!isHardcodedColor(val)) return;
                const key = normalizeColorKey(val);
                if (!found[key]) found[key] = { color: key, count: 0, ids: [] };
                found[key].count += 1;
                if (id && found[key].ids.indexOf(id) === -1) found[key].ids.push(id);
            };
            const nodes = parsed.svg.querySelectorAll('*');
            for (let i = 0; i < nodes.length; i++) {
                const n = nodes[i];
                const id = n.getAttribute('id') || '';
                ['fill', 'stroke', 'stop-color'].forEach((attr) => add(n.getAttribute(attr), id));
                const st = n.getAttribute('style') || '';
                if (st) {
                    const m = st.match(/(?:fill|stroke|stop-color)\s*:\s*([^;]+)/gi) || [];
                    m.forEach((decl) => {
                        const parts = decl.split(':');
                        if (parts[1]) add(parts[1], id);
                    });
                }
            }
            parsed.svg.querySelectorAll('style').forEach((styleEl) => {
                const blocks = String(styleEl.textContent || '').match(/[^{}]+\{[^{}]*\}/g) || [];
                blocks.forEach((block) => {
                    const splitAt = block.indexOf('{');
                    const selector = block.slice(0, splitAt).trim();
                    const body = block.slice(splitAt + 1);
                    const decls = body.match(/(?:fill|stroke|stop-color)\s*:\s*[^;}+]+/gi) || [];
                    if (!selector || !decls.length) return;
                    let matched = [];
                    try { matched = Array.from(parsed.svg.querySelectorAll(selector)); } catch (e) { matched = []; }
                    decls.forEach((decl) => {
                        const parts = decl.split(':');
                        const prop = String(parts[0] || '').trim().toLowerCase();
                        const color = parts.slice(1).join(':');
                        if (!isHardcodedColor(color)) return;
                        matched.forEach((node) => {
                            if (node.getAttribute(prop)) return;
                            add(color, node.getAttribute('id') || '');
                        });
                    });
                });
            });
            return Object.keys(found).map((key) => found[key]);
        },

        _inlineStyleColors: function (svg) {
            svg.querySelectorAll('style').forEach((styleEl) => {
                const blocks = String(styleEl.textContent || '').match(/[^{}]+\{[^{}]*\}/g) || [];
                blocks.forEach((block) => {
                    const splitAt = block.indexOf('{');
                    const selector = block.slice(0, splitAt).trim();
                    const body = block.slice(splitAt + 1);
                    const decls = body.match(/(?:fill|stroke|stop-color)\s*:\s*[^;}+]+/gi) || [];
                    if (!selector || !decls.length) return;
                    let matched = [];
                    try { matched = Array.from(svg.querySelectorAll(selector)); } catch (e) { matched = []; }
                    decls.forEach((decl) => {
                        const parts = decl.split(':');
                        const prop = String(parts[0] || '').trim().toLowerCase();
                        const color = String(parts.slice(1).join(':') || '').trim();
                        if (!isHardcodedColor(color)) return;
                        matched.forEach((node) => {
                            if (!node.getAttribute(prop)) node.setAttribute(prop, color);
                        });
                    });
                });
            });
        },

        _syncColorChip: function () {
            if (!this._colorChip) return;
            const list = this._scanHardcodedColors();
            const show = this._activeTab === 'design' && list.length > 0;
            this._colorChip.hidden = !show;
            this._colorChip.textContent = list.length + ' fixed color' + (list.length === 1 ? '' : 's');
        },

        _ensureColorDraft: function () {
            if (this._colorDraft || this._draft) return;
            this._colorDraft = {
                markup: this._cleanMarkup,
                blueprint: cloneJson(this._blueprint),
                choices: {}
            };
            this._setDraftMode(true);
        },

        _openColorsMode: function () {
            if (this._draft) return;
            this._activeTab = 'design';
            this._inspectorMode = 'colors';
            this._colorShowAll = !this._selectedOrigId;
            this._colorFocusId = this._selectedOrigId || null;
            this._ensureColorDraft();
            this._renderAll();
        },

        _previewColorChoices: function (choices) {
            const draft = this._colorDraft;
            if (!draft) return;
            this._colorDraft.choices = choices;
            this._cleanMarkup = draft.markup;
            this._blueprint = cloneJson(draft.blueprint);
            this._applySmartColorMapping(choices, true);
        },

        _finishColorDraft: function (apply) {
            const draft = this._colorDraft;
            if (!draft) {
                this._inspectorMode = 'part';
                this._renderAll();
                return;
            }
            const markup = this._cleanMarkup;
            const blueprint = cloneJson(this._blueprint);
            this._cleanMarkup = draft.markup;
            this._blueprint = draft.blueprint;
            this._colorDraft = null;
            this._setDraftMode(false);
            this._inspectorMode = 'part';
            if (apply) {
                this._pushUndo();
                this._cleanMarkup = markup;
                this._blueprint = blueprint;
                this._showToast('Theme colors applied');
            }
            this._previewMountSig = '';
            this._renderAll();
        },

        _highlightColorUses: function (color) {
            const svg = this._runtimeCtx && this._runtimeCtx.svgEl;
            if (!svg) return;
            const dimmed = svg.querySelectorAll('[data-ds-color-dim]');
            for (let i = 0; i < dimmed.length; i++) {
                dimmed[i].style.opacity = dimmed[i].dataset.dsColorOpacity || '';
                delete dimmed[i].dataset.dsColorDim;
                delete dimmed[i].dataset.dsColorOpacity;
            }
            if (!color) return;
            const probed = rgbChannelsOf(color) || (function () {
                const rgb = cssToRgb(color);
                return rgb ? [rgb.r, rgb.g, rgb.b] : null;
            }());
            if (!probed) return;
            const gradientIds = {};
            const gradients = svg.querySelectorAll('linearGradient, radialGradient');
            for (let g = 0; g < gradients.length; g++) {
                const grad = gradients[g];
                const gid = grad.getAttribute('id') || '';
                if (!gid) continue;
                const stops = grad.querySelectorAll('stop');
                for (let s = 0; s < stops.length; s++) {
                    const raw = stops[s].getAttribute('stop-color') || '';
                    let painted = raw;
                    if (!painted && typeof getComputedStyle === 'function') {
                        try { painted = getComputedStyle(stops[s]).stopColor || ''; } catch (err) { painted = ''; }
                    }
                    if (paintsMatch(painted, probed) || paintsMatch(raw, probed)) {
                        gradientIds[gid] = true;
                        break;
                    }
                }
            }
            const nodes = svg.querySelectorAll('path,rect,circle,ellipse,line,polyline,polygon,text,tspan,use,image');
            const losers = [];
            let hits = 0;
            for (let n = 0; n < nodes.length; n++) {
                const node = nodes[n];
                if (node.getAttribute('data-ds-runtime') === '1') continue;
                if (node.closest && node.closest('defs')) continue;
                let fill = '';
                let stroke = '';
                try {
                    const cs = getComputedStyle(node);
                    fill = cs.fill || '';
                    stroke = cs.stroke || '';
                } catch (err) { /* ignore */ }
                const fillAttr = node.getAttribute('fill') || '';
                const strokeAttr = node.getAttribute('stroke') || '';
                let hit = paintsMatch(fill, probed) || paintsMatch(stroke, probed)
                    || paintsMatch(fillAttr, probed) || paintsMatch(strokeAttr, probed);
                if (!hit) {
                    const urlMatch = (fillAttr + ' ' + strokeAttr).match(/url\(\s*#([^)]+)\)/);
                    if (urlMatch && gradientIds[urlMatch[1]]) hit = true;
                }
                if (hit) {
                    hits += 1;
                    continue;
                }
                if ((fill === 'none' || !fill) && (stroke === 'none' || !stroke)) continue;
                losers.push(node);
            }
            if (!hits) return;
            losers.forEach((node) => {
                node.dataset.dsColorOpacity = node.style.opacity || '';
                node.dataset.dsColorDim = '1';
                node.style.opacity = '0.16';
            });
        },

        _autoMatchChoices: function (list) {
            const choices = {};
            let bestSat = -1;
            let bestColor = '';
            list.forEach((item) => {
                const rgb = cssToRgb(item.color);
                if (!rgb) {
                    choices[item.color] = 'keep';
                    return;
                }
                const max = Math.max(rgb.r, rgb.g, rgb.b);
                const min = Math.min(rgb.r, rgb.g, rgb.b);
                const lum = (0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b) / 255;
                const sat = max === 0 ? 0 : (max - min) / max;
                let token = 'keep';
                if (rgb.r > 150 && rgb.g < 100 && rgb.b < 100) token = 'ds:danger';
                else if (rgb.r > 170 && rgb.g > 110 && rgb.b < 90) token = 'ds:warning';
                else if (rgb.g > 110 && rgb.r < 130 && rgb.b < 130) token = 'ds:success';
                else if (lum < 0.28) token = 'ds:surface';
                else if (lum > 0.72) token = 'ds:text';
                if (sat > bestSat) {
                    bestSat = sat;
                    bestColor = item.color;
                }
                choices[item.color] = token;
            });
            if (bestColor && bestSat > 0.35 && (!choices[bestColor] || choices[bestColor] === 'keep' || choices[bestColor] === 'ds:text')) {
                choices[bestColor] = 'ds:accent';
            }
            return choices;
        },

        _renderColorsInspector: function () {
            const host = this._inspectorEl;
            this._highlightColorUses('');
            this._cleanupTrackedControls(host);
            host.textContent = '';
            const list = this._scanHardcodedColors();
            host.appendChild(this._inspectorModeSwitch());
            const focus = !this._colorShowAll && (this._colorFocusId || this._selectedOrigId);
            const rows = focus ? list.filter((item) => item.ids.indexOf(focus) !== -1) : list;
            const bar = el('div', 'svg-studio-suggestions');
            const allBtn = this._button(this._colorShowAll ? 'Showing all' : 'Show all', 'colors', () => {
                this._colorShowAll = true;
                this._renderColorsInspector();
            });
            const partBtn = this._button('This part', 'colors', () => {
                if (!this._selectedOrigId && !this._colorFocusId) return;
                this._colorShowAll = false;
                this._colorFocusId = this._selectedOrigId || this._colorFocusId;
                this._renderColorsInspector();
            });
            bar.appendChild(partBtn);
            bar.appendChild(allBtn);
            host.appendChild(bar);
            this._ensureColorDraft();
            const choices = (this._colorDraft && this._colorDraft.choices) || {};
            if (!rows.length) {
                host.appendChild(el('p', 'svg-studio-note', list.length
                    ? 'This part has no fixed fill or stroke. Show all colors to map the rest of the drawing.'
                    : 'No fixed colors left. Theme colors and sidebar colors already cover this drawing.'));
            }
            const tokens = getThemeTokensList();
            rows.forEach((item) => {
                const row = el('div', 'svg-studio-color-row');
                const swatch = el('span', 'ds-color-picker-swatch svg-studio-color-swatch');
                swatch.style.background = item.color;
                row.appendChild(swatch);
                const meta = el('div', 'svg-studio-color-meta');
                meta.appendChild(el('span', 'text-xs font-mono', item.color));
                meta.appendChild(el('span', 'svg-studio-note', item.count + ' part' + (item.count === 1 ? '' : 's')));
                row.appendChild(meta);
                const opts = [
                    { value: 'keep', text: 'Keep' },
                    { value: 'new_slot', text: 'Make Editable' }
                ].concat(tokens.map((t) => ({
                    value: 'ds:' + t.key,
                    text: t.label,
                    swatch: resolveTokenColor('@' + t.key) || ''
                })));
                const current = choices[item.color] || 'keep';
                if (!choices[item.color]) choices[item.color] = current;
                const sel = this._makeSelect(opts, current, (v) => {
                    choices[item.color] = v;
                    this._previewColorChoices(Object.assign({}, choices));
                    this._highlightColorUses(item.color);
                }, { tallMenu: true });
                row.appendChild(sel);
                row.onmouseenter = () => this._highlightColorUses(item.color);
                row.onmouseleave = () => this._highlightColorUses('');
                host.appendChild(row);
            });
            if (this._colorDraft) this._colorDraft.choices = choices;
            const actions = el('div', 'svg-studio-suggestions');
            actions.appendChild(this._button('Auto Match', 'colors', () => {
                const next = this._autoMatchChoices(list);
                this._previewColorChoices(next);
                this._renderColorsInspector();
            }, 'ph-magic-wand'));
            actions.appendChild(this._button('Cancel', 'cancelDraft', () => this._finishColorDraft(false)));
            actions.appendChild(this._button('Apply', 'colors', () => this._finishColorDraft(true), 'ph-check', true));
            host.appendChild(actions);
        },

        _inspectorModeSwitch: function () {
            const modes = el('div', 'ds-trans-segmented svg-studio-suggestions');
            [['part', 'Part'], ['colors', 'Colors']].forEach(([id, label]) => {
                const btn = el('button', 'ds-trans-tab-btn' + (this._inspectorMode === id ? ' is-active' : ''));
                btn.type = 'button';
                btn.textContent = label;
                btn.onclick = () => {
                    if (id === 'colors') this._openColorsMode();
                    else this._finishColorDraft(false);
                };
                modes.appendChild(btn);
            });
            return modes;
        },

        _setBoxSelectMode: function (on) {
            this._boxSelectMode = !!on;
            if (this._boxSelectMode) {
                if (this._drawZoneMode) this._setDrawZoneMode(false);
                if (this._drawPathMode) this._setDrawPathMode(false);
                if (this._testTapMode) {
                    this._testTapMode = false;
                    if (this._btnTestTap) this._btnTestTap.classList.remove('is-pressed');
                }
            }
            if (this._btnBoxSelect) this._btnBoxSelect.classList.toggle('is-pressed', this._boxSelectMode);
            if (this._canvasStage) this._canvasStage.classList.toggle('is-box-selecting', this._boxSelectMode);
            if (this._svgMount && this._boxSelectMode) {
                this._svgMount.classList.remove('can-move-shape');
            }
            if (this._hoverBox && this._boxSelectMode) this._hoverBox.hidden = true;
            this._syncCanvasChrome();
        },

        _setDrawZoneMode: function (on) {
            this._drawZoneMode = !!on;
            if (!on) this._drawShape = null;
            if (this._drawZoneMode) {
                if (this._drawPathMode) this._setDrawPathMode(false);
                if (this._boxSelectMode) this._setBoxSelectMode(false);
                if (this._testTapMode) {
                    this._testTapMode = false;
                    if (this._btnTestTap) this._btnTestTap.classList.remove('is-pressed');
                }
            }
            if (this._btnDrawZone) this._btnDrawZone.classList.toggle('is-pressed', this._drawZoneMode && !this._drawShape);
            if (this._svgMount) {
                this._svgMount.classList.toggle('is-drawing-zone', this._drawZoneMode);
                if (this._drawZoneMode) this._svgMount.classList.remove('can-move-shape');
            }
            if (this._drawPreviewBox) this._drawPreviewBox.hidden = true;
            if (this._hoverBox && this._drawZoneMode) this._hoverBox.hidden = true;
            this._syncCanvasChrome();
        },

        _setDrawPathMode: function (on) {
            if (on && this._drawPathMode) {
                this._syncCanvasChrome();
                this._renderPen();
                return;
            }
            if (!on && this._drawPathMode) {
                const pts = (this._penPoints || []).slice();
                this._penPoints = null;
                this._penLive = null;
                this._penHover = null;
                this._drawPathMode = false;
                if (this._btnDrawPath) this._btnDrawPath.classList.remove('is-pressed');
                if (this._svgMount) this._svgMount.classList.remove('is-drawing-path');
                this._clearPenPreview();
                if (pts.length >= 2) {
                    this._insertPenPath(pts);
                    return;
                }
                if (pts.length) this._showToast('Add at least two points to keep the path.');
                this._syncCanvasChrome();
                this._syncOverlays();
                return;
            }
            this._drawPathMode = !!on;
            if (this._drawPathMode) {
                this._penPoints = [];
                this._penLive = null;
                this._penHover = null;
                if (this._drawZoneMode) this._setDrawZoneMode(false);
                if (this._boxSelectMode) this._setBoxSelectMode(false);
                if (this._testTapMode) {
                    this._testTapMode = false;
                    if (this._btnTestTap) this._btnTestTap.classList.remove('is-pressed');
                }
            }
            if (this._btnDrawPath) this._btnDrawPath.classList.toggle('is-pressed', this._drawPathMode);
            if (this._svgMount) {
                this._svgMount.classList.toggle('is-drawing-path', this._drawPathMode);
                if (this._drawPathMode) this._svgMount.classList.remove('can-move-shape');
            }
            if (!this._drawPathMode) this._clearPenPreview();
            if (this._hoverBox && this._drawPathMode) this._hoverBox.hidden = true;
            this._syncCanvasChrome();
            this._syncOverlays();
        },

        _syncCanvasChrome: function () {
            const show = (node, visible) => {
                if (node) node.hidden = !visible;
            };
            const locked = !!(this._draft && !this._draft.zone);
            const zoneDraft = !!(this._draft && this._draft.zone);
            const colors = !!(this._colorDraft && !this._draft);
            const drawingZone = !!(this._drawZoneMode && !this._drawShape);
            const drawingShape = !!(this._drawZoneMode && this._drawShape);
            const drawingPath = !!this._drawPathMode;
            const testing = !!this._testTapMode;
            const boxing = !!this._boxSelectMode;
            const picking = !!this._pickerTarget;
            const exclusive = locked || colors || drawingZone || drawingShape || drawingPath || testing || boxing || picking || zoneDraft;
            show(this._btnBoxSelect, !exclusive || boxing);
            show(this._btnDrawZone, (!exclusive || drawingZone) && !zoneDraft);
            show(this._btnDrawPath, !exclusive || drawingPath);
            show(this._insertSelect, (!exclusive || drawingShape) && !zoneDraft);
            show(this._btnShowZones, !locked && !drawingZone && !drawingShape && !drawingPath && !boxing && !picking);
            show(this._btnTestTap, (!exclusive || testing) && !zoneDraft && !colors && !locked);
            if (colors) {
                show(this._btnBoxSelect, false);
                show(this._btnDrawZone, false);
                show(this._btnDrawPath, false);
                show(this._insertSelect, false);
                show(this._btnTestTap, false);
                show(this._btnShowZones, true);
            }
            if (zoneDraft) {
                show(this._btnBoxSelect, false);
                show(this._btnDrawPath, false);
                show(this._btnTestTap, false);
                show(this._btnShowZones, true);
            }
            if (this._btnTestTap) {
                this._btnTestTap.classList.toggle('is-pressed', testing);
                this._btnTestTap.classList.toggle('is-test-live', testing);
            }
            if (this._canvasStage) this._canvasStage.classList.toggle('is-test-taps', testing);
            if (this._layersPane) this._layersPane.classList.toggle('is-chrome-locked', !!(this._draft || this._colorDraft));
            const historyLocked = !!(this._draft || this._colorDraft);
            if (this._btnUndo) this._btnUndo.hidden = historyLocked;
            if (this._btnRedo) this._btnRedo.hidden = historyLocked;
            let msg = '';
            if (locked) msg = 'Finish or cancel this setup before editing the drawing.';
            else if (zoneDraft) msg = 'Drag the new zone, or its handles, to move and resize it. Then apply.';
            else if (testing) msg = 'Test Taps is on. Clicks try actions. Drags follow slider tracks.';
            else if (drawingZone) msg = 'Drag a rectangle for the click zone. Escape cancels.';
            else if (drawingShape) msg = 'Drag on the drawing to add the shape. Escape cancels.';
            else if (drawingPath) msg = (this._penKind === 'line' ? 'Line' : 'Slider Path') + ': click a point, drag to curve it. The check, Enter, or Escape finishes.';
            else if (boxing) msg = 'Drag a box around the shapes you want.';
            else if (picking) msg = 'Click the knob that should ride this track. Escape cancels.';
            else if (colors) msg = 'Hover a color to fade every part that does not use it.';
            if (this._canvasStatus) {
                this._canvasStatus.hidden = !msg;
                this._canvasStatus.textContent = msg;
            }
            if (this._editTools) {
                const seps = this._editTools.querySelectorAll('.svg-studio-toolbar-sep');
                const drawHidden = (!this._btnBoxSelect || this._btnBoxSelect.hidden)
                    && (!this._btnDrawZone || this._btnDrawZone.hidden)
                    && (!this._btnDrawPath || this._btnDrawPath.hidden)
                    && (!this._insertSelect || this._insertSelect.hidden);
                const modeHidden = (!this._btnShowZones || this._btnShowZones.hidden)
                    && (!this._btnTestTap || this._btnTestTap.hidden);
                if (seps[0]) seps[0].hidden = drawHidden && modeHidden;
                if (seps[1]) seps[1].hidden = drawHidden || modeHidden;
            }
        },

        _isTransparentHitElement: function (elNode) {
            if (!elNode || !elNode.getAttribute) return false;
            const origId = elNode.getAttribute('data-ds-orig-id') || '';
            const hasActionAttr = !!elNode.getAttribute('data-ds-action-id');
            const isExplicitZone = elNode.getAttribute('data-ds-hit-zone') === '1' || origId.indexOf('hit-') === 0;
            if (!hasActionAttr && !isExplicitZone) return false;
            const fillAttr = String(elNode.getAttribute('fill') || '').trim().toLowerCase();
            const styleFill = String(elNode.style && elNode.style.fill ? elNode.style.fill : '').trim().toLowerCase();
            const eff = styleFill || fillAttr;
            return eff === 'transparent' || eff === 'none' || elNode.getAttribute('fill-opacity') === '0';
        },

        _applyStudioVisualHelpers: function () {
            if (!this._runtimeCtx || !this._runtimeCtx.svgEl) return;
            const hiddenSet = this._studioHiddenKeys;
            const allNodes = this._runtimeCtx.svgEl.querySelectorAll('*');
            for (let i = 0; i < allNodes.length; i++) {
                const n = allNodes[i];
                if (!n.style) continue;
                if (n.getAttribute('data-ds-runtime') === '1') {
                    const isSliderHit = !!(n.getAttribute('data-ds-slider-idx') || (n.closest && n.closest('[data-ds-slider-idx]')));
                    n.style.pointerEvents = (this._testTapMode && isSliderHit) ? '' : 'none';
                    continue;
                }
                const origId = n.getAttribute('data-ds-orig-id') || '';
                const srcPath = n.getAttribute('data-ds-src-path') || '';
                const isHiddenPeek = (origId && hiddenSet.has(origId)) || (srcPath && hiddenSet.has(srcPath));
                n.toggleAttribute('data-ds-peek-hidden', !!isHiddenPeek);
                if (isHiddenPeek) {
                    n.style.pointerEvents = 'none';
                } else {
                    const isTransHit = !this._testTapMode && !this._showClickZones && this._isTransparentHitElement(n);
                    n.style.pointerEvents = isTransHit ? 'none' : '';
                }
            }
            if (this._btnShowAllLayers) {
                this._btnShowAllLayers.hidden = !hiddenSet || hiddenSet.size === 0;
            }
        },

        _mountPreviewSvg: function () {
            if (!this._svgMount) return;
            this._spacingGhost?.remove();
            this._spacingGhost = null;
            if (this._runtimeCtx) {
                SmartSvgWidget.disposeContext(this._runtimeCtx);
            }
            const prefix = 'ds-studio-prev-';
            const mounted = SmartSvgWidget.sanitizeAndNamespaceSvg(this._cleanMarkup, prefix);
            this._svgMount.textContent = '';
            if (!mounted.svgEl) {
                this._svgMount.appendChild(el('div', 'text-xs opacity-60', 'Paste or load an SVG to start editing.'));
                this._runtimeCtx = null;
                return;
            }
            this._svgMount.appendChild(mounted.svgEl);
            mounted.svgEl.style.overflow = 'visible';
            this._runtimeCtx = SmartSvgWidget.createRuntimeContext({
                instancePrefix: prefix,
                svgEl: mounted.svgEl,
                idMap: mounted.idMap,
                blueprint: this._blueprint,
                mode: 'studio'
            });
            this._refreshPreviewRuntime();
        },

        _refreshPreviewRuntime: function () {
            if (!this._runtimeCtx || !this._runtimeCtx.svgEl) return;
            const cfg = this._widget ? this._widget.config : {};
            const previewCfg = Object.assign({}, cfg);
            const bpColors = (this._blueprint && Array.isArray(this._blueprint.colors)) ? this._blueprint.colors : [];
            bpColors.forEach((col) => {
                if (col && col.id) {
                    previewCfg['svgCol_' + col.id] = col.default;
                }
            });
            SmartSvgWidget.syncThemeVarsOnHost(this._svgMount, previewCfg, this._blueprint, this._runtimeCtx.themeCache);
            SmartSvgWidget.applyRuntimeToDom(this._runtimeCtx, previewCfg, this._blueprint, this._previewValues);
            this._syncTestBenchVisibility();
            this._applyStudioVisualHelpers();
            this._syncStudioSvgFrameSize();
        },

        _syncTestBenchVisibility: function () {
            if (!this._testBenchEl || !this._blueprint) return;
            this._testBenchEl.querySelectorAll('.svg-studio-test-item[data-visible-when]').forEach((cell) => {
                const expr = cell.dataset.visibleWhen;
                if (!expr) return;
                const ok = SmartSvgWidget.evalBlueprintVisibleWhen(expr, this._blueprint, this._previewValues, '');
                cell.style.display = ok ? '' : 'none';
            });
        },

        _bindCanvasEvents: function () {
            if (!this._svgMount) return;

            if (this._canvasStage) {
                this._canvasStage.addEventListener('mousedown', (e) => {
                    if (e.button !== 0 || this._testTapMode || this._drawZoneMode || this._drawPathMode || (this._draft && !this._draft.zone)) return;
                    if (!this._runtimeCtx || !this._runtimeCtx.svgEl) return;
                    if (e.target.closest('.svg-studio-resize-handle, .svg-studio-pivot-handle, .svg-studio-spacing-ghost, .svg-studio-path-handle')) return;
                    if (this._boxSelectMode || !this._svgMount.contains(e.target)) {
                        if (this._draft && this._draft.zone) return;
                        e.preventDefault();
                        this._startMarqueeSelection(e);
                    }
                });
            }

            this._svgMount.addEventListener('mousemove', (e) => {
                if (!this._runtimeCtx || !this._runtimeCtx.svgEl) return;
                if (this._drawPathMode) {
                    this._svgMount.classList.remove('can-move-shape');
                    if (this._hoverBox) this._hoverBox.hidden = true;
                    if (!this._penLive) this._penHoverMove(e);
                    return;
                }
                if (this._drawZoneMode || this._boxSelectMode) {
                    this._svgMount.classList.remove('can-move-shape');
                    if (this._hoverBox) this._hoverBox.hidden = true;
                    return;
                }
                const shape = this._findShapeFromEvent(e);
                this._svgMount.classList.toggle('can-move-shape', !!shape && !this._testTapMode);
                const nextId = shape ? (shape.getAttribute('data-ds-orig-id') || ('__path_' + (shape.getAttribute('data-ds-src-path') || ''))) : null;
                if (nextId !== this._hoveredOrigId) {
                    this._hoveredOrigId = nextId;
                    this._updateHoverBox(shape);
                }
            });

            this._svgMount.addEventListener('mouseleave', () => {
                this._hoveredOrigId = null;
                this._svgMount.classList.remove('can-move-shape');
                if (this._hoverBox) this._hoverBox.hidden = true;
            });

            this._svgMount.addEventListener('click', (e) => {
                if (!this._runtimeCtx || !this._runtimeCtx.svgEl || !this._testTapMode) return;
                const actEl = e.target.closest('[data-ds-action-id]');
                if (actEl) {
                    this._simulatePreviewAction(actEl.getAttribute('data-ds-action-id'), SvgRows.context(actEl, this._runtimeCtx));
                }
            });

            this._svgMount.addEventListener('auxclick', (e) => {
                if (e.button === 1) {
                    e.preventDefault();
                    e.stopPropagation();
                }
            });

            this._svgMount.addEventListener('mousedown', (e) => {
                if (this._draft && !this._draft.zone) return;
                const wantsSelectBehind = (e.button === 1) || (e.button === 0 && e.altKey);
                if (wantsSelectBehind && !this._testTapMode && !this._drawZoneMode && !this._drawPathMode && !this._boxSelectMode && !(this._draft && this._draft.zone)) {
                    if (!this._runtimeCtx || !this._runtimeCtx.svgEl) return;
                    e.preventDefault();
                    e.stopPropagation();
                    this._cycleSelectBehindAtPoint(e.clientX, e.clientY);
                    return;
                }
                if (e.button === 0 && this._testTapMode) {
                    const sliderHit = e.target && e.target.closest ? e.target.closest('[data-ds-slider-idx]') : null;
                    if (sliderHit && this._runtimeCtx && this._runtimeCtx.svgEl && this._blueprint) {
                        const sIdx = parseInt(sliderHit.getAttribute('data-ds-slider-idx'), 10);
                        const context = SvgRows.context(sliderHit, this._runtimeCtx);
                        const sb = context.blueprint.behaviors[sIdx];
                        const pathEl = sb && context.idMap[sb.target];
                        if (sb && sb.type === 'slider' && sb.input && pathEl) {
                            e.preventDefault();
                            e.stopPropagation();
                            const studioCfg = this._widget ? this._widget.config : {};
                            const bounds = SmartSvgWidget.resolveBehaviorBounds(sb, studioCfg, context.blueprint, Object.assign({}, context.last, this._previewValues));
                            const min = bounds.min;
                            const max = bounds.max;
                            const step = isFinite(Number(sb.step)) ? Math.abs(Number(sb.step)) : 1;
                            const curNum = isFinite(Number(this._previewValues[sb.input])) ? Number(this._previewValues[sb.input]) : min;
                            let lastPct = max === min ? 0 : Math.max(0, Math.min(1, (curNum - min) / (max - min)));
                            if (sb.reverse) lastPct = 1 - lastPct;

                            const applyTestSliderAt = (cx, cy, isInitial) => {
                                if (!this._runtimeCtx || !this._runtimeCtx.svgEl) return;
                                const localPt = SmartSvgWidget._screenPointToElementLocal(this._runtimeCtx.svgEl, pathEl, cx, cy);
                                if (!localPt) return;
                                const projPct = SmartSvgWidget._projectPointToPathPct(context, sb.target, pathEl, localPt, isInitial ? null : lastPct);
                                lastPct = projPct;
                                const effPct = sb.reverse ? (1 - projPct) : projPct;
                                const snapped = SmartSvgWidget._snapSliderValue(min + (max - min) * effPct, min, max, step);
                                this._previewValues[sb.input] = snapped;
                                this._refreshPreviewRuntime();
                                this._renderTestBench();
                            };

                            if (sliderHit.style) sliderHit.style.cursor = 'grabbing';
                            applyTestSliderAt(e.clientX, e.clientY, true);

                            const onTestMove = (me) => applyTestSliderAt(me.clientX, me.clientY, false);
                            const onTestUp = () => {
                                document.removeEventListener('mousemove', onTestMove);
                                document.removeEventListener('mouseup', onTestUp);
                                if (sliderHit.style) sliderHit.style.cursor = 'grab';
                            };
                            document.addEventListener('mousemove', onTestMove);
                            document.addEventListener('mouseup', onTestUp);
                            return;
                        }
                    }
                    return;
                }
                if (e.button !== 0 || this._testTapMode) return;
                if (!this._runtimeCtx || !this._runtimeCtx.svgEl) return;

                if (this._drawPathMode) {
                    e.preventDefault();
                    e.stopPropagation();
                    this._penPointerDown(e);
                    return;
                }

                if (this._boxSelectMode) {
                    e.preventDefault();
                    e.stopPropagation();
                    this._startMarqueeSelection(e);
                    return;
                }

                if (this._drawZoneMode) {
                    e.preventDefault();
                    e.stopPropagation();
                    this._hideEditorTooltip();
                    const svgEl = this._runtimeCtx.svgEl;
                    const cardRect = this._previewCard.getBoundingClientRect();
                    const p0 = screenToElementSpace(svgEl, e.clientX, e.clientY, svgEl);
                    if (!p0) return;
                    const downX = e.clientX;
                    const downY = e.clientY;

                    const updatePreviewRect = (cx, cy) => {
                        if (!this._drawPreviewBox) return;
                        const l = Math.min(downX, cx) - cardRect.left;
                        const t = Math.min(downY, cy) - cardRect.top;
                        const w = Math.abs(cx - downX);
                        const h = Math.abs(cy - downY);
                        this._drawPreviewBox.hidden = w < 2 && h < 2;
                        this._drawPreviewBox.style.left = l + 'px';
                        this._drawPreviewBox.style.top = t + 'px';
                        this._drawPreviewBox.style.width = w + 'px';
                        this._drawPreviewBox.style.height = h + 'px';
                    };

                    const onDrawMove = (me) => {
                        updatePreviewRect(me.clientX, me.clientY);
                    };

                    const onDrawUp = (ue) => {
                        document.removeEventListener('mousemove', onDrawMove);
                        document.removeEventListener('mouseup', onDrawUp);
                        const p1 = screenToElementSpace(svgEl, ue.clientX, ue.clientY, svgEl);
                        const shape = this._drawShape;
                        this._setDrawZoneMode(false);
                        if (!p1) return;
                        const x = Math.min(p0.x, p1.x);
                        const y = Math.min(p0.y, p1.y);
                        const w = Math.abs(p1.x - p0.x);
                        const h = Math.abs(p1.y - p0.y);
                        if (Math.hypot(ue.clientX - downX, ue.clientY - downY) < 5 || (w < 4 && h < 4)) {
                            this._showToast('Drag a larger area on the drawing.');
                            return;
                        }
                        if (shape) this._insertShape(shape, p0, p1);
                        else this._createClickZoneRect(x, y, Math.max(4, w), Math.max(4, h));
                    };

                    document.addEventListener('mousemove', onDrawMove);
                    document.addEventListener('mouseup', onDrawUp);
                    return;
                }

                const clicked = this._findShapeFromEvent(e);
                if (this._draft && this._draft.zone) {
                    const zoneId = clicked && clicked.getAttribute('data-ds-orig-id');
                    if (zoneId !== this._draft.id) {
                        e.preventDefault();
                        e.stopPropagation();
                        return;
                    }
                }
                if (!clicked) {
                    e.preventDefault();
                    e.stopPropagation();
                    this._startMarqueeSelection(e);
                    return;
                }

                e.preventDefault();
                e.stopPropagation();
                const row = clicked.closest('[data-ds-item]');
                const priorPreview = this._previewItemIndex;
                this._previewItemIndex = row && row._dsContext ? row._dsContext.number : 0;
                let origId = clicked.getAttribute('data-ds-orig-id');
                if (!origId) {
                    origId = this._assignIdAtPath(this._getNodePath(clicked), clicked.nodeName.toLowerCase());
                }
                if (!origId || !this._runtimeCtx || !this._runtimeCtx.idMap) return;

                if (this._activeTab !== 'design') {
                    this._setSelection([origId]);
                    this._renderAll();
                    return;
                }

                if (e.shiftKey || e.ctrlKey || e.metaKey) {
                    this._toggleSelectionId(origId);
                    this._renderLayersTree();
                    this._renderBreadcrumb();
                    this._renderInspector();
                    this._syncOverlays();
                    return;
                }

                if (this._pickerTarget) {
                    const { behavior, scope } = this._pickerTarget;
                    if (origId === behavior.target || scope !== this._partScope(origId)) {
                        this._showToast('The selected layer belongs to a different list item. Choose a layer inside the same template group.');
                        return;
                    }
                    this._pickerTarget = null;
                    this._pushUndo();
                    behavior.knob = origId;
                    this._renderAll();
                    return;
                }
                const alreadyInMulti = (this._selectedOrigIds || []).length > 1 && (this._selectedOrigIds || []).indexOf(origId) !== -1;
                if (!alreadyInMulti && (this._activeTab === 'settings' || this._selectedOrigId !== origId || this._selectedOrigIds.length > 1 || priorPreview !== this._previewItemIndex)) {
                    this._setSelection([origId]);
                    this._renderLayersTree();
                    this._renderBreadcrumb();
                    this._renderInspector();
                    this._syncOverlays();
                }

                const svgEl = this._runtimeCtx.svgEl;
                const moveIds = this._getTopLevelSelectedIds();
                if (!moveIds.length || !svgEl) return;

                this._hideEditorTooltip();
                const parsed = parseSvgDoc(this._cleanMarkup);
                const entries = [];
                moveIds.forEach((mid) => {
                    const mNode = this._runtimeCtx.idMap[mid];
                    const srcNode = parsed ? parsed.svg.querySelector('[id="' + CSS.escape(mid) + '"]') : null;
                    if (!mNode || !srcNode) return;
                    const baseTxObj = parseLeadingEditTransform(srcNode.getAttribute('transform'));
                    const parentEl = (mNode.parentNode && typeof mNode.parentNode.getScreenCTM === 'function') ? mNode.parentNode : svgEl;
                    const startPt = screenToElementSpace(parentEl, e.clientX, e.clientY, svgEl);
                    if (!startPt) return;
                    entries.push({
                        id: mid,
                        parentEl: parentEl,
                        startPt: startPt,
                        baseTx: baseTxObj,
                        dx: 0,
                        dy: 0,
                        newTx: formatLeadingEditTransform(baseTxObj.tx, baseTxObj.ty, baseTxObj.sx, baseTxObj.sy, baseTxObj.rest)
                    });
                });
                if (!entries.length) return;

                const startScreenX = e.clientX;
                const startScreenY = e.clientY;
                let hasMoved = false;

                const onMove = (me) => {
                    if (!hasMoved && Math.hypot(me.clientX - startScreenX, me.clientY - startScreenY) <= 3) return;
                    hasMoved = true;
                    this._svgMount.classList.add('is-dragging-shape');
                    if (this._hoverBox) this._hoverBox.hidden = true;
                    let clientX = me.clientX;
                    let clientY = me.clientY;
                    if (me.shiftKey) {
                        if (Math.abs(clientX - startScreenX) >= Math.abs(clientY - startScreenY)) {
                            clientY = startScreenY;
                        } else {
                            clientX = startScreenX;
                        }
                    }
                    entries.forEach((en) => {
                        const curPt = screenToElementSpace(en.parentEl, clientX, clientY, svgEl);
                        if (!curPt) return;
                        en.dx = curPt.x - en.startPt.x;
                        en.dy = curPt.y - en.startPt.y;
                        en.newTx = formatLeadingEditTransform(en.baseTx.tx + en.dx, en.baseTx.ty + en.dy, en.baseTx.sx, en.baseTx.sy, en.baseTx.rest);
                        this._applyLivePreviewTransform(en.id, en.newTx);
                    });
                    this._syncOverlays();
                };

                const onUp = () => {
                    document.removeEventListener('mousemove', onMove);
                    document.removeEventListener('mouseup', onUp);
                    this._svgMount.classList.remove('is-dragging-shape');
                    if (hasMoved && entries.some((en) => Math.abs(en.dx) > 0.001 || Math.abs(en.dy) > 0.001)) {
                        this._commitMultiElementTransforms(entries);
                    }
                };

                document.addEventListener('mousemove', onMove);
                document.addEventListener('mouseup', onUp);
            });
        },

        _startMarqueeSelection: function (downEvent) {
            if (!this._canvasStage || !this._marqueeBox || !this._runtimeCtx || !this._runtimeCtx.svgEl) return;
            this._hideEditorTooltip();
            const stageRect = this._canvasStage.getBoundingClientRect();
            const scrollLeft = this._canvasStage.scrollLeft || 0;
            const scrollTop = this._canvasStage.scrollTop || 0;
            const downX = downEvent.clientX;
            const downY = downEvent.clientY;
            const appendMode = !!downEvent.shiftKey;

            const updateBox = (cx, cy) => {
                const l = Math.min(downX, cx) - stageRect.left + scrollLeft;
                const t = Math.min(downY, cy) - stageRect.top + scrollTop;
                const w = Math.abs(cx - downX);
                const h = Math.abs(cy - downY);
                this._marqueeBox.hidden = w < 3 && h < 3;
                this._marqueeBox.style.left = l + 'px';
                this._marqueeBox.style.top = t + 'px';
                this._marqueeBox.style.width = w + 'px';
                this._marqueeBox.style.height = h + 'px';
            };

            const onMove = (me) => {
                updateBox(me.clientX, me.clientY);
            };

            const onUp = (ue) => {
                document.removeEventListener('mousemove', onMove);
                document.removeEventListener('mouseup', onUp);
                this._marqueeBox.hidden = true;
                this._setBoxSelectMode(false);

                const moved = Math.hypot(ue.clientX - downX, ue.clientY - downY);
                if (moved < 5) {
                    if (!appendMode) {
                        this._selectBackgroundFrame();
                    }
                    return;
                }

                const selRect = {
                    left: Math.min(downX, ue.clientX),
                    top: Math.min(downY, ue.clientY),
                    right: Math.max(downX, ue.clientX),
                    bottom: Math.max(downY, ue.clientY)
                };
                const svgEl = this._runtimeCtx.svgEl;
                const hits = [];
                const walkLeaf = (node) => {
                    const kids = node.children || [];
                    for (let i = 0; i < kids.length; i++) {
                        const ch = kids[i];
                        const tag = ch.nodeName ? ch.nodeName.toLowerCase() : '';
                        if (tag === 'defs' || tag === 'metadata' || tag === 'style' || tag === 'title' || tag === 'desc') continue;
                        if (!SHAPE_TAGS[tag]) continue;
                        const origId = ch.getAttribute('data-ds-orig-id') || '';
                        const srcPath = this._getNodePath(ch);
                        if ((origId && this._studioHiddenKeys.has(origId)) || (srcPath && this._studioHiddenKeys.has(srcPath))) continue;
                        if (ch.style && (ch.style.display === 'none' || ch.style.visibility === 'hidden')) continue;
                        if (!this._showClickZones && this._isTransparentHitElement(ch)) continue;

                        if (tag === 'g') {
                            walkLeaf(ch);
                            continue;
                        }
                        const r = ch.getBoundingClientRect();
                        if (!r || (r.width === 0 && r.height === 0)) continue;
                        const intersects = !(r.right < selRect.left || r.left > selRect.right || r.bottom < selRect.top || r.top > selRect.bottom);
                        if (intersects) hits.push(ch);
                    }
                };
                walkLeaf(svgEl);

                const hitIds = this._ensureIdsForNodes(hits);
                if (appendMode) {
                    const merged = (this._selectedOrigIds || []).slice();
                    hitIds.forEach((id) => {
                        if (merged.indexOf(id) === -1) merged.push(id);
                    });
                    this._setSelection(merged);
                } else {
                    this._setSelection(hitIds);
                }
                this._renderLayersTree();
                this._renderBreadcrumb();
                this._renderInspector();
                this._syncOverlays();
                if (this._selectedOrigIds.length > 1) {
                    this._showToast('Selected ' + this._selectedOrigIds.length + ' layers (drag to move or pull handles to scale from center)');
                }
            };

            document.addEventListener('mousemove', onMove);
            document.addEventListener('mouseup', onUp);
        },

        _getTopLevelSelectedIds: function () {
            const ids = (this._selectedOrigIds || []).filter((id) => id !== BACKGROUND_FRAME_ID);
            if (ids.length <= 1 || !this._runtimeCtx || !this._runtimeCtx.idMap) return ids;
            const idMap = this._runtimeCtx.idMap;
            return ids.filter((id) => {
                const node = idMap[id];
                if (!node) return false;
                return !ids.some((otherId) => otherId !== id && idMap[otherId] && idMap[otherId].contains(node));
            });
        },

        _ensureIdsForNodes: function (nodeList) {
            if (!nodeList || !nodeList.length) return [];
            const missing = [];
            const resultIds = [];
            nodeList.forEach((n) => {
                const existing = n.getAttribute('data-ds-orig-id');
                if (existing) {
                    resultIds.push(existing);
                } else {
                    const p = this._getNodePath(n);
                    const tag = n.nodeName ? n.nodeName.toLowerCase() : 'shape';
                    if (p) missing.push({ path: p, tag: tag });
                }
            });
            if (!missing.length) return resultIds;

            const parsed = parseSvgDoc(this._cleanMarkup);
            if (!parsed) return resultIds;
            const all = parsed.svg.querySelectorAll('[id]');
            const used = {};
            for (let i = 0; i < all.length; i++) {
                const eid = all[i].getAttribute('id');
                if (eid) used[eid] = true;
            }
            let assignedAny = false;
            missing.forEach((item) => {
                const target = this._resolveNodeAtSrcPath(parsed.svg, item.path);
                if (!target) return;
                let nid = target.getAttribute('id');
                if (!nid) {
                    let num = 1;
                    const pref = (item.tag || 'shape') + '-';
                    while (used[pref + num]) num += 1;
                    nid = pref + num;
                    used[nid] = true;
                    target.setAttribute('id', nid);
                    assignedAny = true;
                }
                if (resultIds.indexOf(nid) === -1) resultIds.push(nid);
            });
            if (assignedAny) {
                this._pushUndo();
                this._cleanMarkup = serializeSvgDoc(parsed.svg);
                this._mountPreviewSvg();
            }
            return resultIds;
        },

        _selectAllTopLevel: function () {
            if (!this._runtimeCtx || !this._runtimeCtx.svgEl) return;
            const topNodes = [];
            const kids = this._runtimeCtx.svgEl.children || [];
            for (let i = 0; i < kids.length; i++) {
                const ch = kids[i];
                const tag = ch.nodeName ? ch.nodeName.toLowerCase() : '';
                if (tag === 'defs' || tag === 'metadata' || tag === 'style' || tag === 'title' || tag === 'desc') continue;
                if (!SHAPE_TAGS[tag]) continue;
                const origId = ch.getAttribute('data-ds-orig-id') || '';
                const srcPath = this._getNodePath(ch);
                if ((origId && this._studioHiddenKeys.has(origId)) || (srcPath && this._studioHiddenKeys.has(srcPath))) continue;
                if (ch.style && (ch.style.display === 'none' || ch.style.visibility === 'hidden')) continue;
                topNodes.push(ch);
            }
            const ids = this._ensureIdsForNodes(topNodes);
            this._setSelection(ids);
            this._renderLayersTree();
            this._renderBreadcrumb();
            this._renderInspector();
            this._syncOverlays();
            this._showToast('Selected ' + ids.length + ' layer' + (ids.length === 1 ? '' : 's'));
        },

        _bindScaleHandleDrag: function (handleEl, dir) {
            handleEl.addEventListener('auxclick', (e) => {
                if (e.button === 1) {
                    e.preventDefault();
                    e.stopPropagation();
                }
            });
            handleEl.addEventListener('mousedown', (e) => {
                if ((e.button === 1 || (e.button === 0 && e.altKey)) && !this._testTapMode) {
                    e.preventDefault();
                    e.stopPropagation();
                    this._cycleSelectBehindAtPoint(e.clientX, e.clientY);
                    return;
                }
                if (e.button === 0 && this._testTapMode) {
                    const sliderHit = e.target && e.target.closest ? e.target.closest('[data-ds-slider-idx]') : null;
                    if (sliderHit && this._runtimeCtx && this._runtimeCtx.svgEl && this._blueprint) {
                        const sIdx = parseInt(sliderHit.getAttribute('data-ds-slider-idx'), 10);
                        const context = SvgRows.context(sliderHit, this._runtimeCtx);
                        const sb = context.blueprint.behaviors[sIdx];
                        const pathEl = sb && context.idMap[sb.target];
                        if (sb && sb.type === 'slider' && sb.input && pathEl) {
                            e.preventDefault();
                            e.stopPropagation();
                            const studioCfg = this._widget ? this._widget.config : {};
                            const bounds = SmartSvgWidget.resolveBehaviorBounds(sb, studioCfg, context.blueprint, Object.assign({}, context.last, this._previewValues));
                            const min = bounds.min;
                            const max = bounds.max;
                            const step = isFinite(Number(sb.step)) ? Math.abs(Number(sb.step)) : 1;
                            const curNum = isFinite(Number(this._previewValues[sb.input])) ? Number(this._previewValues[sb.input]) : min;
                            let lastPct = max === min ? 0 : Math.max(0, Math.min(1, (curNum - min) / (max - min)));
                            if (sb.reverse) lastPct = 1 - lastPct;

                            const applyTestSliderAt = (cx, cy, isInitial) => {
                                if (!this._runtimeCtx || !this._runtimeCtx.svgEl) return;
                                const localPt = SmartSvgWidget._screenPointToElementLocal(this._runtimeCtx.svgEl, pathEl, cx, cy);
                                if (!localPt) return;
                                const projPct = SmartSvgWidget._projectPointToPathPct(context, sb.target, pathEl, localPt, isInitial ? null : lastPct);
                                lastPct = projPct;
                                const effPct = sb.reverse ? (1 - projPct) : projPct;
                                const snapped = SmartSvgWidget._snapSliderValue(min + (max - min) * effPct, min, max, step);
                                this._previewValues[sb.input] = snapped;
                                this._refreshPreviewRuntime();
                                this._renderTestBench();
                            };

                            if (sliderHit.style) sliderHit.style.cursor = 'grabbing';
                            applyTestSliderAt(e.clientX, e.clientY, true);

                            const onTestMove = (me) => applyTestSliderAt(me.clientX, me.clientY, false);
                            const onTestUp = () => {
                                document.removeEventListener('mousemove', onTestMove);
                                document.removeEventListener('mouseup', onTestUp);
                                if (sliderHit.style) sliderHit.style.cursor = 'grab';
                            };
                            document.addEventListener('mousemove', onTestMove);
                            document.addEventListener('mouseup', onTestUp);
                            return;
                        }
                    }
                    return;
                }
                if (e.button !== 0 || this._testTapMode) return;
                if (!this._runtimeCtx || !this._runtimeCtx.svgEl || !this._runtimeCtx.idMap) return;
                if (this._isBackgroundSelected()) {
                    e.preventDefault();
                    e.stopPropagation();
                    this._hideEditorTooltip();
                    this._startBackgroundFrameResize(e, dir);
                    return;
                }
                const topIds = this._getTopLevelSelectedIds();
                if (!topIds.length) return;
                const svgEl = this._runtimeCtx.svgEl;

                e.preventDefault();
                e.stopPropagation();
                this._hideEditorTooltip();

                if (topIds.length >= 2) {
                    const unionRect = this._getUnionScreenRect(topIds);
                    if (!unionRect) return;
                    const halfW = Math.max(2, unionRect.width / 2);
                    const halfH = Math.max(2, unionRect.height / 2);
                    const parsed = parseSvgDoc(this._cleanMarkup);
                    const entries = [];
                    topIds.forEach((sid) => {
                        const mNode = this._runtimeCtx.idMap[sid];
                        const srcNode = parsed ? parsed.svg.querySelector('[id="' + CSS.escape(sid) + '"]') : null;
                        if (!mNode || !srcNode) return;
                        const parentEl = (mNode.parentNode && typeof mNode.parentNode.getScreenCTM === 'function') ? mNode.parentNode : svgEl;
                        const pivotInParent = screenToElementSpace(parentEl, unionRect.cx, unionRect.cy, svgEl);
                        if (!pivotInParent) return;
                        const baseTx = parseLeadingEditTransform(srcNode.getAttribute('transform'));
                        entries.push({
                            id: sid,
                            baseTx: baseTx,
                            pivotInParent: pivotInParent,
                            newTx: formatLeadingEditTransform(baseTx.tx, baseTx.ty, baseTx.sx, baseTx.sy, baseTx.rest)
                        });
                    });
                    if (!entries.length) return;

                    const isCorner = dir.length === 2;
                    let hasScaled = false;
                    let lastFX = 1;
                    let lastFY = 1;

                    const onMove = (me) => {
                        let fX = 1;
                        let fY = 1;
                        if (dir.indexOf('e') !== -1) fX = (me.clientX - unionRect.cx) / halfW;
                        else if (dir.indexOf('w') !== -1) fX = (unionRect.cx - me.clientX) / halfW;
                        if (dir.indexOf('s') !== -1) fY = (me.clientY - unionRect.cy) / halfH;
                        else if (dir.indexOf('n') !== -1) fY = (unionRect.cy - me.clientY) / halfH;

                        if (isCorner && !me.shiftKey) {
                            const uniform = Math.abs(fX - 1) >= Math.abs(fY - 1) ? fX : fY;
                            fX = uniform;
                            fY = uniform;
                        }
                        fX = Math.max(0.05, Math.min(20, fX));
                        fY = Math.max(0.05, Math.min(20, fY));
                        lastFX = fX;
                        lastFY = fY;
                        hasScaled = true;

                        entries.forEach((en) => {
                            en.fX = fX;
                            en.fY = fY;
                            en.newTx = computeScaledTransform(en.baseTx, fX, fY, en.pivotInParent.x, en.pivotInParent.y);
                            this._applyLivePreviewTransform(en.id, en.newTx);
                        });
                        this._syncOverlays();
                    };

                    const onUp = () => {
                        document.removeEventListener('mousemove', onMove);
                        document.removeEventListener('mouseup', onUp);
                        if (hasScaled && (Math.abs(lastFX - 1) > 0.001 || Math.abs(lastFY - 1) > 0.001)) {
                            this._commitMultiElementTransforms(entries);
                        }
                    };

                    document.addEventListener('mousemove', onMove);
                    document.addEventListener('mouseup', onUp);
                    return;
                }

                const origId = topIds[0];
                const elNode = this._runtimeCtx.idMap[origId];
                if (!elNode) return;

                const box0 = getElementBoxInParentSpace(elNode, svgEl);
                if (!box0) return;
                const parsed = parseSvgDoc(this._cleanMarkup);
                const srcNode = parsed ? parsed.svg.querySelector('[id="' + CSS.escape(origId) + '"]') : null;
                const baseTxObj = parseLeadingEditTransform(srcNode ? srcNode.getAttribute('transform') : '');
                const parentEl = (elNode.parentNode && typeof elNode.parentNode.getScreenCTM === 'function') ? elNode.parentNode : svgEl;

                const ax = dir.indexOf('w') !== -1 ? box0.right : (dir.indexOf('e') !== -1 ? box0.left : box0.cx);
                const ay = dir.indexOf('n') !== -1 ? box0.bottom : (dir.indexOf('s') !== -1 ? box0.top : box0.cy);
                const isCorner = dir.length === 2;
                let hasScaled = false;
                let lastFX = 1;
                let lastFY = 1;
                let lastTx = formatLeadingEditTransform(baseTxObj.tx, baseTxObj.ty, baseTxObj.sx, baseTxObj.sy, baseTxObj.rest);

                const onMove = (me) => {
                    const pt = screenToElementSpace(parentEl, me.clientX, me.clientY, svgEl);
                    if (!pt) return;
                    let fX = 1;
                    let fY = 1;
                    if (dir.indexOf('w') !== -1) {
                        fX = box0.width > 0.5 ? ((ax - pt.x) / box0.width) : 1;
                    } else if (dir.indexOf('e') !== -1) {
                        fX = box0.width > 0.5 ? ((pt.x - ax) / box0.width) : 1;
                    }
                    if (dir.indexOf('n') !== -1) {
                        fY = box0.height > 0.5 ? ((ay - pt.y) / box0.height) : 1;
                    } else if (dir.indexOf('s') !== -1) {
                        fY = box0.height > 0.5 ? ((pt.y - ay) / box0.height) : 1;
                    }

                    if (isCorner && !me.shiftKey) {
                        if (box0.width <= 0.5) fX = fY;
                        else if (box0.height <= 0.5) fY = fX;
                        else {
                            const uniform = Math.abs(fX - 1) >= Math.abs(fY - 1) ? fX : fY;
                            fX = uniform;
                            fY = uniform;
                        }
                    }

                    fX = Math.max(0.05, Math.min(20, fX));
                    fY = Math.max(0.05, Math.min(20, fY));
                    lastFX = fX;
                    lastFY = fY;
                    hasScaled = true;
                    lastTx = computeScaledTransform(baseTxObj, fX, fY, ax, ay);
                    this._applyLivePreviewTransform(origId, lastTx);
                    this._syncOverlays();
                };

                const onUp = () => {
                    document.removeEventListener('mousemove', onMove);
                    document.removeEventListener('mouseup', onUp);
                    if (hasScaled) {
                        this._commitMultiElementTransforms([{ id: origId, newTx: lastTx, fX: lastFX, fY: lastFY, pivotInParent: { x: ax, y: ay } }]);
                    }
                };

                document.addEventListener('mousemove', onMove);
                document.addEventListener('mouseup', onUp);
            });
        },

        _getUnionScreenRect: function (ids) {
            if (!ids || !ids.length || !this._runtimeCtx || !this._runtimeCtx.idMap) return null;
            let minL = Infinity;
            let minT = Infinity;
            let maxR = -Infinity;
            let maxB = -Infinity;
            ids.forEach((id) => {
                const n = this._runtimeCtx.idMap[id];
                if (!n || typeof n.getBoundingClientRect !== 'function') return;
                const r = n.getBoundingClientRect();
                if (!r || (r.width === 0 && r.height === 0)) return;
                if (r.left < minL) minL = r.left;
                if (r.top < minT) minT = r.top;
                if (r.right > maxR) maxR = r.right;
                if (r.bottom > maxB) maxB = r.bottom;
            });
            if (!isFinite(minL) || !isFinite(maxR)) return null;
            return {
                left: minL,
                top: minT,
                right: maxR,
                bottom: maxB,
                width: maxR - minL,
                height: maxB - minT,
                cx: (minL + maxR) / 2,
                cy: (minT + maxB) / 2
            };
        },

        _applyLivePreviewTransform: function (origId, newTx) {
            if (!this._runtimeCtx || !this._runtimeCtx.idMap) return;
            const elNode = this._runtimeCtx.idMap[origId];
            if (!elNode) return;
            if (newTx) elNode.setAttribute('transform', newTx);
            else elNode.removeAttribute('transform');
            if (this._runtimeCtx.items) this._runtimeCtx.items.forEach(ctx => {
                const copy = ctx.idMap[origId];
                if (!copy) return;
                if (newTx) copy.setAttribute('transform', newTx);
                else copy.removeAttribute('transform');
                ctx.baseTransformMap = {};
                ctx.behaviorCache = {};
                ctx.bboxMap = {};
                ctx.lenMap = {};
            });
            if (!this._runtimeCtx.baseTransformMap) this._runtimeCtx.baseTransformMap = {};
            this._runtimeCtx.baseTransformMap[origId] = newTx || '';
            this._runtimeCtx.behaviorCache = {};
            this._runtimeCtx.bboxMap = {};
            this._runtimeCtx.lenMap = {};
            this._refreshPreviewRuntime();
        },

        _commitMultiElementTransforms: function (entries) {
            if (!entries || !entries.length) return;
            const parsed = parseSvgDoc(this._cleanMarkup);
            if (!parsed) return;
            this._pushUndo();
            entries.forEach((en) => {
                const srcNode = parsed.svg.querySelector('[id="' + CSS.escape(en.id) + '"]');
                if (!srcNode) return;
                if (en.newTx) srcNode.setAttribute('transform', en.newTx);
                else srcNode.removeAttribute('transform');
                if (en.dx || en.dy) {
                    shiftPivotsForSubtree(srcNode, this._partScope(en.id), en.dx || 0, en.dy || 0);
                }
                if (en.pivotInParent && (Math.abs((en.fX || 1) - 1) > 0.001 || Math.abs((en.fY || 1) - 1) > 0.001)) {
                    scalePivotsForSubtree(srcNode, this._partScope(en.id), en.fX || 1, en.fY || 1, en.pivotInParent.x, en.pivotInParent.y);
                }
            });
            this._cleanMarkup = serializeSvgDoc(parsed.svg);
            this._syncHeaderMeta();
            this._mountPreviewSvg();
            this._renderInspector();
            this._syncOverlays();
        },

        _commitElementTransform: function (origId, newTx, shiftDx, shiftDy) {
            this._commitMultiElementTransforms([{ id: origId, newTx: newTx, dx: shiftDx || 0, dy: shiftDy || 0 }]);
        },

        _nudgeElements: function (ids, dx, dy) {
            if (!ids || !ids.length || (!dx && !dy)) return;
            ids = ids.filter((id) => id !== BACKGROUND_FRAME_ID);
            if (!ids.length) return;
            const parsed = parseSvgDoc(this._cleanMarkup);
            if (!parsed) return;
            const entries = [];
            ids.forEach((id) => {
                const srcNode = parsed.svg.querySelector('[id="' + CSS.escape(id) + '"]');
                if (!srcNode) return;
                const cur = parseLeadingEditTransform(srcNode.getAttribute('transform'));
                entries.push({
                    id: id,
                    newTx: formatLeadingEditTransform(cur.tx + dx, cur.ty + dy, cur.sx, cur.sy, cur.rest),
                    dx: dx,
                    dy: dy
                });
            });
            if (entries.length) this._commitMultiElementTransforms(entries);
        },

        _nudgeElement: function (origId, dx, dy) {
            this._nudgeElements([origId], dx, dy);
        },

        _deleteElements: function (ids) {
            if (!ids || !ids.length) return;
            const parsed = parseSvgDoc(this._cleanMarkup);
            if (!parsed) return;
            const toRemove = [];
            const deletedIds = new Set();
            ids.forEach((id) => {
                const srcNode = parsed.svg.querySelector('[id="' + CSS.escape(id) + '"]');
                if (!srcNode || srcNode === parsed.svg) return;
                const tag = srcNode.nodeName ? srcNode.nodeName.toLowerCase() : '';
                if (tag === 'defs' || tag === 'style' || tag === 'metadata') return;
                toRemove.push(srcNode);
                const selfId = srcNode.getAttribute('id');
                if (selfId) deletedIds.add(selfId);
                const desc = srcNode.querySelectorAll('[id]');
                for (let i = 0; i < desc.length; i++) {
                    const did = desc[i].getAttribute('id');
                    if (did) deletedIds.add(did);
                }
            });
            if (!toRemove.length) return;
            this._pushUndo();
            toRemove.forEach((n) => {
                if (n.parentNode) n.parentNode.removeChild(n);
            });
            if (deletedIds.size > 0 && Array.isArray(this._blueprint.behaviors)) {
                this._blueprint.repeaters = this._blueprint.repeaters.filter(r => !deletedIds.has(r.templateId));
                [this._blueprint, ...this._blueprint.repeaters].forEach(scope => {
                    scope.behaviors = scope.behaviors.filter(b => !deletedIds.has(b.target) && !deletedIds.has(b.knob));
                });
            }
            const rem = (this._selectedOrigIds || []).filter((id) => !deletedIds.has(id));
            this._setSelection(rem);
            this._cleanMarkup = serializeSvgDoc(parsed.svg);
            this._renderAll();
            this._showToast('Deleted ' + toRemove.length + ' layers (Ctrl+Z to undo)');
        },

        _duplicateElements: function (ids) {
            if (!ids || !ids.length) return;
            if (ids.length === 1) {
                this._duplicateElement(ids[0]);
                return;
            }
            const parsed = parseSvgDoc(this._cleanMarkup);
            if (!parsed) return;
            const allWithId = parsed.svg.querySelectorAll('[id]');
            const used = {};
            for (let i = 0; i < allWithId.length; i++) {
                const eid = allWithId[i].getAttribute('id');
                if (eid) used[eid] = true;
            }
            const pickUnique = (baseId) => {
                const cleanBase = String(baseId || 'copy').replace(/-\d+$/, '');
                let n = 1;
                while (used[cleanBase + '-' + n]) n += 1;
                const nextId = cleanBase + '-' + n;
                used[nextId] = true;
                return nextId;
            };
            const newIds = [];
            this._pushUndo();
            ids.forEach((id) => {
                const srcNode = parsed.svg.querySelector('[id="' + CSS.escape(id) + '"]');
                if (!srcNode || !srcNode.parentNode) return;
                const clone = srcNode.cloneNode(true);
                const newRootId = pickUnique(id);
                clone.setAttribute('id', newRootId);
                const desc = clone.querySelectorAll('[id]');
                for (let d = 0; d < desc.length; d++) {
                    desc[d].setAttribute('id', pickUnique(desc[d].getAttribute('id')));
                }
                const curTx = parseLeadingEditTransform(clone.getAttribute('transform'));
                const nextTx = formatLeadingEditTransform(curTx.tx + 10, curTx.ty + 10, curTx.sx, curTx.sy, curTx.rest);
                if (nextTx) clone.setAttribute('transform', nextTx);
                if (srcNode.nextSibling) srcNode.parentNode.insertBefore(clone, srcNode.nextSibling);
                else srcNode.parentNode.appendChild(clone);
                newIds.push(newRootId);
            });
            this._cleanMarkup = serializeSvgDoc(parsed.svg);
            this._setSelection(newIds);
            this._renderAll();
            this._showToast('Duplicated ' + newIds.length + ' layers');
        },

        _deleteElement: function (origId, srcPath) {
            if (origId === BACKGROUND_FRAME_ID) return;
            const parsed = parseSvgDoc(this._cleanMarkup);
            if (!parsed) return;
            let srcNode = origId ? parsed.svg.querySelector('[id="' + CSS.escape(origId) + '"]') : null;
            if (!srcNode && srcPath) {
                srcNode = this._resolveNodeAtSrcPath(parsed.svg, srcPath);
            }
            if (!srcNode || srcNode === parsed.svg) return;
            const tag = srcNode.nodeName ? srcNode.nodeName.toLowerCase() : '';
            if (tag === 'defs' || tag === 'style' || tag === 'metadata') return;

            const deletedIds = new Set();
            const selfId = srcNode.getAttribute('id');
            if (selfId) deletedIds.add(selfId);
            const descendants = srcNode.querySelectorAll('[id]');
            for (let i = 0; i < descendants.length; i++) {
                const did = descendants[i].getAttribute('id');
                if (did) deletedIds.add(did);
            }

            this._pushUndo();
            if (srcNode.parentNode) srcNode.parentNode.removeChild(srcNode);
            if (deletedIds.size > 0 && Array.isArray(this._blueprint.behaviors)) {
                this._blueprint.repeaters = this._blueprint.repeaters.filter(r => !deletedIds.has(r.templateId));
                [this._blueprint, ...this._blueprint.repeaters].forEach(scope => {
                    scope.behaviors = scope.behaviors.filter(b => !deletedIds.has(b.target) && !deletedIds.has(b.knob));
                });
            }
            if (this._selectedOrigId && (this._selectedOrigId === origId || deletedIds.has(this._selectedOrigId))) {
                const rem = (this._selectedOrigIds || []).filter((id) => id !== origId && !deletedIds.has(id));
                this._setSelection(rem);
            }
            this._cleanMarkup = serializeSvgDoc(parsed.svg);
            this._renderAll();
            this._showToast('Deleted "' + (selfId || tag) + '" (Ctrl+Z to undo)');
        },

        _generateUniqueId: function (parsedSvg, prefix) {
            const all = parsedSvg.querySelectorAll('[id]');
            const used = {};
            for (let i = 0; i < all.length; i++) {
                const id = all[i].getAttribute('id');
                if (id) used[id] = true;
            }
            let n = 1;
            const base = prefix || 'item-';
            while (used[base + n]) n += 1;
            return base + n;
        },

        _isBackgroundSelected: function () {
            return this._selectedOrigId === BACKGROUND_FRAME_ID;
        },

        _selectBackgroundFrame: function () {
            this._setSelection([BACKGROUND_FRAME_ID]);
            this._renderLayersTree();
            this._renderBreadcrumb();
            this._renderInspector();
            this._syncOverlays();
        },

        _roundFrameValue: function (n) {
            return Math.round((Number(n) || 0) * 100) / 100;
        },

        _formatViewBox: function (vb) {
            return [
                this._roundFrameValue(vb.x),
                this._roundFrameValue(vb.y),
                this._roundFrameValue(Math.max(MIN_FRAME_SIZE, vb.width)),
                this._roundFrameValue(Math.max(MIN_FRAME_SIZE, vb.height))
            ].join(' ');
        },

        _readMarkupViewBox: function () {
            const parsed = parseSvgDoc(this._cleanMarkup);
            if (parsed && parsed.svg) return this._getSvgViewBoxRect(parsed.svg);
            if (this._runtimeCtx && this._runtimeCtx.svgEl) return this._getSvgViewBoxRect(this._runtimeCtx.svgEl);
            return { x: 0, y: 0, width: 200, height: 200 };
        },

        _applyLiveViewBox: function (vb) {
            if (!this._runtimeCtx || !this._runtimeCtx.svgEl || !vb) return;
            this._runtimeCtx.svgEl.setAttribute('viewBox', this._formatViewBox(vb));
            if (this._runtimeCtx.originalBox) {
                this._runtimeCtx.originalBox = {
                    x: vb.x, y: vb.y, width: vb.width, height: vb.height
                };
            }
        },

        _svgScreenScale: function (svgEl) {
            if (!svgEl) return null;
            const ctm = typeof svgEl.getScreenCTM === 'function' ? svgEl.getScreenCTM() : null;
            if (ctm && ctm.a && ctm.d) {
                const origin = svgEl.createSVGPoint();
                origin.x = 0;
                origin.y = 0;
                const screen = origin.matrixTransform(ctm);
                return { pxX: ctm.a, pxY: ctm.d, screenX0: screen.x, screenY0: screen.y };
            }
            const vb = this._getSvgViewBoxRect(svgEl);
            const rect = svgEl.getBoundingClientRect();
            if (!rect.width || !rect.height || !vb.width || !vb.height) return null;
            const px = Math.min(rect.width / vb.width, rect.height / vb.height);
            const contentW = vb.width * px;
            const contentH = vb.height * px;
            return {
                pxX: px,
                pxY: px,
                screenX0: rect.left + (rect.width - contentW) / 2 - vb.x * px,
                screenY0: rect.top + (rect.height - contentH) / 2 - vb.y * px
            };
        },

        _captureFrameCanvasLock: function () {
            const svgEl = this._runtimeCtx && this._runtimeCtx.svgEl;
            if (!svgEl) return null;
            return this._svgScreenScale(svgEl);
        },

        _beginFrameCanvasLock: function () {
            const lock = this._captureFrameCanvasLock();
            if (lock) this._frameCanvasLock = lock;
        },

        _clearFrameCanvasLock: function () {
            this._frameCanvasLock = null;
            if (this._svgMount) this._svgMount.classList.remove('is-frame-canvas-locked');
            if (this._previewCard) {
                this._previewCard.style.transform = '';
                if (Math.abs((this._canvasZoom || 1) - 1) < 0.01) {
                    this._previewCard.style.width = '';
                    this._previewCard.style.height = '';
                    this._previewCard.style.maxWidth = '';
                    this._previewCard.style.maxHeight = '';
                }
            }
            const svgEl = this._runtimeCtx && this._runtimeCtx.svgEl;
            if (svgEl && svgEl.style) {
                svgEl.style.width = '';
                svgEl.style.height = '';
                svgEl.style.maxWidth = '';
                svgEl.style.maxHeight = '';
            }
            this._syncStudioSvgFrameSize();
        },

        _getViewBoxScreenRect: function (svgEl) {
            if (!svgEl) return null;
            const vb = this._getSvgViewBoxRect(svgEl);
            const scale = this._svgScreenScale(svgEl);
            if (!vb || !scale || !(vb.width > 0) || !(vb.height > 0)) return null;
            return {
                left: scale.screenX0 + vb.x * scale.pxX,
                top: scale.screenY0 + vb.y * scale.pxY,
                width: vb.width * scale.pxX,
                height: vb.height * scale.pxY
            };
        },

        _syncStudioSvgFrameSize: function () {
            if (this._svgMount && this._svgMount.classList.contains('is-frame-resizing')) return;
            if (this._frameCanvasLock) {
                this._applyFrameCanvasLock();
                return;
            }
            const svgEl = this._runtimeCtx && this._runtimeCtx.svgEl;
            if (!svgEl || !this._svgMount || !svgEl.style) return;
            const vb = this._getSvgViewBoxRect(svgEl);
            const mountW = this._svgMount.clientWidth;
            const mountH = this._svgMount.clientHeight;
            if (!(vb.width > 0) || !(vb.height > 0) || !(mountW > 0) || !(mountH > 0)) return;
            const scale = Math.min(mountW / vb.width, mountH / vb.height);
            const width = Math.max(8, vb.width * scale);
            const height = Math.max(8, vb.height * scale);
            const nextW = width + 'px';
            const nextH = height + 'px';
            if (svgEl.style.width !== nextW) svgEl.style.width = nextW;
            if (svgEl.style.height !== nextH) svgEl.style.height = nextH;
            if (svgEl.style.maxWidth !== 'none') svgEl.style.maxWidth = 'none';
            if (svgEl.style.maxHeight !== 'none') svgEl.style.maxHeight = 'none';
        },

        _applyFrameCanvasLock: function () {
            const lock = this._frameCanvasLock;
            const svgEl = this._runtimeCtx && this._runtimeCtx.svgEl;
            if (!lock || !svgEl || !this._previewCard || !this._svgMount) return;
            const vb = this._getSvgViewBoxRect(svgEl);
            if (!vb.width || !vb.height) return;
            const width = Math.max(8, vb.width * lock.pxX);
            const height = Math.max(8, vb.height * lock.pxY);
            this._svgMount.classList.add('is-frame-canvas-locked');
            this._previewCard.style.width = Math.round(width + 24) + 'px';
            this._previewCard.style.height = Math.round(height + 24) + 'px';
            this._previewCard.style.maxWidth = 'none';
            this._previewCard.style.maxHeight = 'none';
            this._previewCard.style.transform = '';
            svgEl.style.width = width + 'px';
            svgEl.style.height = height + 'px';
            svgEl.style.maxWidth = 'none';
            svgEl.style.maxHeight = 'none';
            const scale = this._svgScreenScale(svgEl);
            if (!scale) return;
            const curX0 = scale.screenX0;
            const curY0 = scale.screenY0;
            const dx = lock.screenX0 - curX0;
            const dy = lock.screenY0 - curY0;
            if (Math.abs(dx) > 0.2 || Math.abs(dy) > 0.2) {
                this._previewCard.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
            }
        },

        _commitViewBox: function (vb) {
            if (!vb || !(vb.width > 0) || !(vb.height > 0)) return;
            const parsed = parseSvgDoc(this._cleanMarkup);
            if (!parsed || !parsed.svg) return;
            const next = this._formatViewBox(vb);
            if (!this._frameCanvasLock) this._beginFrameCanvasLock();
            if (parsed.svg.getAttribute('viewBox') === next) {
                this._clearLiveFrameResizeStyles();
                this._renderVisualAll();
                return;
            }
            this._pushUndo();
            parsed.svg.setAttribute('viewBox', next);
            this._cleanMarkup = serializeSvgDoc(parsed.svg);
            this._clearLiveFrameResizeStyles();
            this._setSelection([BACKGROUND_FRAME_ID]);
            this._renderAll();
        },

        _clearLiveFrameResizeStyles: function () {
            if (this._svgMount) this._svgMount.classList.remove('is-frame-resizing');
            const svgEl = this._runtimeCtx && this._runtimeCtx.svgEl;
            if (!svgEl || !svgEl.style) return;
            svgEl.style.position = '';
            svgEl.style.left = '';
            svgEl.style.top = '';
            this._syncStudioSvgFrameSize();
        },

        _placeLiveFrameSvg: function (vb, layout) {
            const svgEl = this._runtimeCtx && this._runtimeCtx.svgEl;
            if (!svgEl || !this._svgMount || !layout) return;
            this._svgMount.classList.add('is-frame-resizing');
            svgEl.style.position = 'absolute';
            svgEl.style.width = Math.max(8, vb.width * layout.pxX) + 'px';
            svgEl.style.height = Math.max(8, vb.height * layout.pxY) + 'px';
            const mountRect = this._svgMount.getBoundingClientRect();
            svgEl.style.left = (layout.screenX0 + vb.x * layout.pxX - mountRect.left) + 'px';
            svgEl.style.top = (layout.screenY0 + vb.y * layout.pxY - mountRect.top) + 'px';
        },

        _viewBoxFromHandle: function (vb0, dir, svgX, svgY, keepAspect) {
            let left = vb0.x;
            let top = vb0.y;
            let right = vb0.x + vb0.width;
            let bottom = vb0.y + vb0.height;
            if (dir.indexOf('w') !== -1) left = svgX;
            if (dir.indexOf('e') !== -1) right = svgX;
            if (dir.indexOf('n') !== -1) top = svgY;
            if (dir.indexOf('s') !== -1) bottom = svgY;
            if (right < left) {
                const swap = left;
                left = right;
                right = swap;
            }
            if (bottom < top) {
                const swapY = top;
                top = bottom;
                bottom = swapY;
            }
            if (right - left < MIN_FRAME_SIZE) {
                if (dir.indexOf('w') !== -1) left = right - MIN_FRAME_SIZE;
                else right = left + MIN_FRAME_SIZE;
            }
            if (bottom - top < MIN_FRAME_SIZE) {
                if (dir.indexOf('n') !== -1) top = bottom - MIN_FRAME_SIZE;
                else bottom = top + MIN_FRAME_SIZE;
            }
            if (keepAspect && dir.length === 2 && vb0.width > 0 && vb0.height > 0) {
                const aspect = vb0.width / vb0.height;
                let width = right - left;
                let height = bottom - top;
                if (width / height > aspect) height = width / aspect;
                else width = height * aspect;
                if (dir.indexOf('w') !== -1) left = right - width;
                else right = left + width;
                if (dir.indexOf('n') !== -1) top = bottom - height;
                else bottom = top + height;
            }
            return {
                x: left,
                y: top,
                width: Math.max(MIN_FRAME_SIZE, right - left),
                height: Math.max(MIN_FRAME_SIZE, bottom - top)
            };
        },

        _startBackgroundFrameResize: function (downEvent, dir) {
            const svgEl = this._runtimeCtx && this._runtimeCtx.svgEl;
            if (!svgEl) return;
            const vb0 = this._getSvgViewBoxRect(svgEl);
            const svgRect = svgEl.getBoundingClientRect();
            const scale0 = this._svgScreenScale(svgEl);
            if (!svgRect.width || !svgRect.height || !vb0.width || !vb0.height || !scale0) return;
            this._beginFrameCanvasLock();
            const layout = {
                vb: vb0,
                svgRect: svgRect,
                pxX: scale0.pxX,
                pxY: scale0.pxY,
                screenX0: scale0.screenX0,
                screenY0: scale0.screenY0
            };
            let nextVb = vb0;
            let moved = false;
            const onMove = (me) => {
                const svgX = (me.clientX - layout.screenX0) / layout.pxX;
                const svgY = (me.clientY - layout.screenY0) / layout.pxY;
                nextVb = this._viewBoxFromHandle(vb0, dir, svgX, svgY, !!me.shiftKey);
                moved = true;
                this._applyLiveViewBox(nextVb);
                this._placeLiveFrameSvg(nextVb, layout);
                this._syncOverlays();
            };
            const onUp = () => {
                document.removeEventListener('mousemove', onMove);
                document.removeEventListener('mouseup', onUp);
                if (moved) this._commitViewBox(nextVb);
                else this._clearLiveFrameResizeStyles();
            };
            document.addEventListener('mousemove', onMove);
            document.addEventListener('mouseup', onUp);
        },

        _nudgeBackgroundFrame: function (dx, dy) {
            const vb = this._readMarkupViewBox();
            this._commitViewBox({
                x: vb.x + dx,
                y: vb.y + dy,
                width: vb.width,
                height: vb.height
            });
        },

        // Measure a private copy. Seeking animations or adding motion poses must never
        // change the live preview, its behavior caches, or the user's SVG.
        _prepareFitDrawing: function (ctx, root) {
            const svg = ctx.svgEl.cloneNode(true);
            const vb = this._getSvgViewBoxRect(ctx.svgEl);
            svg.style.width = vb.width + 'px';
            svg.style.height = vb.height + 'px';
            svg.style.position = 'static';
            svg.style.overflow = 'visible';
            const style = getComputedStyle(ctx.svgEl);
            svg.style.fontFamily = style.fontFamily;
            svg.style.fontSize = style.fontSize;
            svg.style.color = style.color;
            for (const key of style) {
                if (key.startsWith('--ds-') || key.startsWith('--svg-')) svg.style.setProperty(key, style.getPropertyValue(key));
            }
            svg.querySelectorAll('[data-ds-hit-zone="1"], [data-ds-peek-hidden], [data-ds-runtime="1"]').forEach(node => {
                if (!node.matches('defs,style,clipPath,[data-ds-graph-idx],[data-ds-img-idx]') && !node.closest('defs')) node.remove();
            });
            // SVG images cannot load external resources. Reserve a linked photo's
            // viewport without making a network request or tainting the canvas.
            for (const img of svg.querySelectorAll('image')) {
                const href = img.getAttribute('href') || img.getAttribute('xlink:href');
                if (!href || /^(data:|#)/i.test(href)) continue;
                img.removeAttributeNS('http://www.w3.org/1999/xlink', 'href');
                img.setAttribute('href', 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><rect width="1" height="1"/></svg>'));
                img.setAttribute('preserveAspectRatio', 'none');
            }
            root.appendChild(svg);
            // Keep large transparent hit areas from lowering the resolution of
            // the paint scan. The renderer handles masks, clipping and opacity.
            const noPaint = (paint, opacity) => paint === 'none' || /^rgba\(.+, 0\)$/.test(paint) || Number(opacity) === 0;
            const hidden = [];
            for (const node of svg.querySelectorAll('g,rect,circle,ellipse,path,line,polyline,polygon,text,image,use')) {
                if (node.closest('defs,clipPath,mask,marker,symbol,pattern') || node.querySelector('animate,set') || node.getAnimations().length) continue;
                const cs = getComputedStyle(node);
                if (Number(cs.opacity) === 0 || (node.localName !== 'g' && cs.visibility === 'hidden') ||
                    (node.matches('rect,circle,ellipse,path,line,polyline,polygon') &&
                        noPaint(cs.fill, cs.fillOpacity) && noPaint(cs.stroke, cs.strokeOpacity))) hidden.push(node);
            }
            hidden.forEach(node => node.style.setProperty('display', 'none', 'important'));
            const contexts = ctx.items ? [ctx, ...ctx.items.values()] : [ctx];
            for (const scope of contexts) {
                for (const behavior of scope.blueprint.behaviors || []) {
                    const live = scope.idMap[behavior.target];
                    const target = live && root.getElementById(live.id);
                    if (!target) continue;
                    if (behavior.type === 'rotate' || behavior.type === 'spin') {
                        this._addRotationPoses(scope, behavior, live, target);
                    } else if (behavior.type === 'slider' && behavior.knob) {
                        const knob = scope.idMap[behavior.knob];
                        if (knob) this._addSliderPoses(target, root.getElementById(knob.id));
                    } else if (behavior.type === 'progress' && behavior.mode === 'fill') {
                        const clip = scope.clipRectMap && scope.clipRectMap[behavior.target];
                        if (clip) target.setAttribute('clip-path', clip.parentNode.getAttribute('clip-path') || 'none');
                    } else if (behavior.type === 'progress' || behavior.type === 'flow') {
                        target.style.strokeDasharray = 'none';
                    }
                }
            }
            return svg;
        },

        _addRotationPoses: function (scope, behavior, live, target) {
            const base = scope.baseTransformMap?.[behavior.target] ?? live.getAttribute('transform') ?? '';
            const box = scope.bboxMap?.[behavior.target] || live.getBBox();
            const pivot = behavior.pivot;
            const [px, py] = Array.isArray(pivot) && isFinite(Number(pivot[0])) && isFinite(Number(pivot[1]))
                ? pivot.map(Number) : [box.x + box.width / 2, box.y + box.height / 2];
            const full = behavior.type === 'spin' || behavior.clamp === false;
            const start = full ? 0 : Number(behavior.from) || 0;
            const end = full || !isFinite(Number(behavior.to)) ? 360 : Number(behavior.to);
            const sweep = Math.max(-360, Math.min(360, end - start));
            target.setAttribute('transform', 'rotate(' + start + ' ' + px + ' ' + py + ') ' + base);
            // Reuse the actual painted subtree, including its local transforms.
            // At 3 degree intervals the maximum radial miss is < 0.035% of radius.
            const steps = Math.ceil(Math.abs(sweep) / 3);
            const animated = target.getAnimations({ subtree: true }).length || target.querySelector('animate,animateMotion,animateTransform,set');
            let movingParent = false;
            for (let p = target.parentElement; p && !movingParent; p = p.parentElement) {
                movingParent = p.getAnimations().length || p.querySelector(':scope > :is(animate,animateMotion,animateTransform,set)');
            }
            for (let i = 1; i <= steps; i++) {
                if (i === steps && Math.abs(sweep) === 360) break;
                const pose = this._svgNode(target.parentNode, 'use', {
                    href: '#' + target.id, transform: 'rotate(' + (sweep * i / steps) + ' ' + px + ' ' + py + ')'
                });
                if (!animated && !movingParent) pose.setAttribute('data-ds-fit-static', '');
            }
        },

        _addSliderPoses: function (path, knob) {
            if (!knob || !path.getTotalLength) return;
            const length = path.getTotalLength();
            if (!(length > 0)) return;
            const parent = knob.parentNode.getCTM();
            const local = parent.inverse().multiply(knob.getCTM());
            const box = knob.getBBox();
            const center = new DOMPoint(box.x + box.width / 2, box.y + box.height / 2).matrixTransform(local);
            const pathToParent = path.parentNode === knob.parentNode ? path.ownerSVGElement.createSVGMatrix() : parent.inverse().multiply(path.getCTM());
            // A translating knob only needs its four extreme positions. Keep the
            // offsets in parent space, but compare them along the drawing axes.
            const steps = Math.min(4096, Math.max(64, Math.ceil(length * 2)));
            const extrema = [];
            for (let i = 0; i <= steps; i++) {
                const pt = path.getPointAtLength(length * i / steps).matrixTransform(pathToParent);
                const screen = pt.matrixTransform(parent);
                [screen.x, -screen.x, screen.y, -screen.y].forEach((value, k) => {
                    if (!extrema[k] || value > extrema[k].value) extrema[k] = { value, pt };
                });
            }
            for (const { pt } of extrema) {
                this._svgNode(knob.parentNode, 'use', {
                    href: '#' + knob.id, transform: 'translate(' + (pt.x - center.x) + ' ' + (pt.y - center.y) + ')'
                });
            }
        },

        _fitAnimationFrames: function (svg) {
            const offsets = new Set([0]);
            const tracks = [];
            const animatedNodes = new Set();
            let coupled = false;
            let cycle = 0;
            let steps = 32;
            for (const node of svg.querySelectorAll('*')) {
                const animations = node.getAnimations().filter(anim => anim.animationName);
                if (!animations.length) continue;
                // An animated parent and child can move in opposite directions.
                // Sampling them only at the same percentage can cancel both moves.
                animatedNodes.add(node);
                for (let p = node.parentElement; p && !coupled; p = p.parentElement) {
                    if (animatedNodes.has(p)) coupled = true;
                }
                if (animations.length > 1) coupled = true;
                const timings = animations.map(anim => {
                    const timing = anim.effect.getComputedTiming();
                    const alternate = timing.direction.startsWith('alternate');
                    cycle = Math.max(cycle, timing.duration * (alternate ? 2 : 1));
                    for (const key of anim.effect.getKeyframes()) {
                        offsets.add(timing.direction.endsWith('reverse') ? 1 - key.computedOffset : key.computedOffset);
                        if (key.rotate || /rotate/.test(key.transform)) steps = 72;
                    }
                    return timing;
                });
                const iterations = node.style.animationIterationCount;
                node.style.animationPlayState = 'paused';
                node.style.animationFillMode = 'both';
                tracks.push((pct, time) => {
                    node.style.animationIterationCount = time === undefined ? '1' : iterations;
                    node.style.animationDelay = timings.map(({ duration, delay }) =>
                        (time === undefined ? -duration * pct : delay - time) + 'ms'
                    ).join(', ');
                });
            }
            for (const node of svg.querySelectorAll('animate,animateTransform,animateMotion,set')) {
                let duration;
                try { duration = node.getSimpleDuration(); } catch (_) { continue; }
                if (!isFinite(duration) || duration <= 0) continue;
                const times = node.getAttribute('keyTimes');
                if (times) times.split(';').forEach(t => offsets.add(Number(t)));
                else if (node.hasAttribute('values')) {
                    const last = node.getAttribute('values').split(';').length - 1;
                    for (let i = 1; i < last; i++) offsets.add(i / last);
                }
                if (node.getAttribute('type') === 'rotate') steps = 72;
                node.setAttribute('repeatCount', '1');
                node.setAttribute('fill', 'freeze');
                tracks.push(pct => node.setAttribute('begin', (-duration * pct) + 's'));
            }
            if (tracks.length) {
                for (let i = 1; i <= steps; i++) offsets.add(i / steps);
            }
            const frame = (pct, time) => () => {
                for (const seek of tracks) seek(pct, time);
            };
            const frames = Array.from(offsets, pct => frame(pct));
            if (coupled && cycle) {
                for (let i = 0; i <= steps; i++) frames.push(frame(i / steps, cycle * i / steps));
            }
            return frames;
        },

        _measureDesignBounds: async function () {
            const ctx = this._runtimeCtx;
            if (!ctx || !ctx.svgEl) return null;
            const host = document.createElement('div');
            host.style.cssText = 'position:fixed;inset:0 auto auto 0;opacity:0;pointer-events:none;contain:strict';
            document.body.appendChild(host);
            try {
                const svg = this._prepareFitDrawing(ctx, host.attachShadow({ mode: 'closed' }));
                const frames = this._fitAnimationFrames(svg);
                // Geometry only chooses a search area, never the final edges.
                // Include paint outside the old viewBox, even for a cropped SVG.
                let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
                for (const seek of frames) {
                    seek();
                    const box = svg.getBBox();
                    left = Math.min(left, box.x);
                    top = Math.min(top, box.y);
                    right = Math.max(right, box.x + box.width);
                    bottom = Math.max(bottom, box.y + box.height);
                }
                const vb = this._getSvgViewBoxRect(svg);
                const outer = document.createElementNS(svg.namespaceURI, 'svg');
                svg.setAttribute('x', vb.x);
                svg.setAttribute('y', vb.y);
                svg.setAttribute('width', vb.width);
                svg.setAttribute('height', vb.height);
                outer.appendChild(svg);
                let pad = Math.max(16, (right - left) / 8, (bottom - top) / 8);
                for (let attempt = 0; attempt < 4; attempt++, pad *= 4) {
                    const x = Math.floor(left - pad), y = Math.floor(top - pad);
                    const w = Math.ceil(right + pad) - x, h = Math.ceil(bottom + pad) - y;
                    const scale = Math.min(frames.length > 1 ? 2 : 4, 2048 / Math.max(w, h));
                    const canvas = document.createElement('canvas');
                    canvas.width = Math.ceil(w * scale);
                    canvas.height = Math.ceil(h * scale);
                    const pen = canvas.getContext('2d', { willReadFrequently: true });
                    outer.setAttribute('width', canvas.width);
                    outer.setAttribute('height', canvas.height);
                    outer.setAttribute('viewBox', [x, y, canvas.width / scale, canvas.height / scale].join(' '));
                    const staticPoses = frames.length > 1 ? outer.querySelectorAll('[data-ds-fit-static]') : [];
                    for (const seek of frames) {
                        if (this._runtimeCtx !== ctx) return null;
                        seek();
                        const image = new Image();
                        image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(outer));
                        await image.decode();
                        pen.drawImage(image, 0, 0);
                        // Static rotation sweeps are already painted after the first frame.
                        if (seek === frames[0]) staticPoses.forEach(node => node.style.display = 'none');
                    }
                    staticPoses.forEach(node => node.style.display = '');
                    const bounds = this._paintedPixelBounds(pen, canvas.width, canvas.height);
                    if (!bounds) return null;
                    if (!bounds.minX || !bounds.minY || bounds.maxX === canvas.width || bounds.maxY === canvas.height) continue;
                    return {
                        minX: x + bounds.minX / scale, minY: y + bounds.minY / scale,
                        maxX: x + bounds.maxX / scale, maxY: y + bounds.maxY / scale
                    };
                }
                throw new Error('Drawing extends beyond measurement area');
            } finally {
                host.remove();
            }
        },

        _paintedPixelBounds: function (pen, width, height) {
            const pixels = pen.getImageData(0, 0, width, height).data;
            let minX = width, minY = height, maxX = 0, maxY = 0;
            for (let y = 0; y < height; y++) {
                for (let x = 0, i = y * width * 4 + 3; x < width; x++, i += 4) {
                    if (!pixels[i]) continue;
                    minX = Math.min(minX, x);
                    minY = Math.min(minY, y);
                    maxX = Math.max(maxX, x + 1);
                    maxY = y + 1;
                }
            }
            return maxX ? { minX, minY, maxX, maxY } : null;
        },

        _autoSizeBackgroundFrame: async function (button) {
            const ctx = this._runtimeCtx;
            if (!ctx || this._fittingContext === ctx) return;
            this._fittingContext = ctx;
            if (button) {
                button.disabled = true;
                button.lastChild.textContent = 'Measuring…';
            }
            let bounds;
            try {
                bounds = await this._measureDesignBounds();
            } catch (error) {
                console.warn('SmartSVG Auto Size', error);
                if (this._runtimeCtx === ctx) this._showToast('Auto Size could not measure the artwork. Check the viewBox and distant layers, or set the frame manually.');
                return;
            } finally {
                if (button) {
                    button.disabled = false;
                    button.lastChild.textContent = 'Auto Size';
                }
                if (this._fittingContext === ctx) this._fittingContext = null;
            }
            if (this._runtimeCtx !== ctx || !ctx.svgEl.isConnected || !this._isBackgroundSelected() || (button && !button.isConnected)) return;
            if (!bounds) {
                this._showToast('Auto Size needs visible artwork. Show a layer or add a shape first.');
                return;
            }
            const margin = Math.max(0, Number(this._frameMargin) || 0);
            const width = Math.max(MIN_FRAME_SIZE, bounds.maxX - bounds.minX + margin * 2);
            const height = Math.max(MIN_FRAME_SIZE, bounds.maxY - bounds.minY + margin * 2);
            this._commitViewBox({
                x: (bounds.minX + bounds.maxX - width) / 2,
                y: (bounds.minY + bounds.maxY - height) / 2,
                width, height
            });
            this._showToast('Background frame fitted to the drawing.');
        },

        _beginLayerNameEdit: function (row, nameEl, origId, srcPath, tag) {
            if (!row || !nameEl || this._draft || this._colorDraft) return;
            let idToUse = origId;
            if (!idToUse) idToUse = this._assignIdAtPath(srcPath, tag);
            if (!idToUse) return;
            if (!row.isConnected || !nameEl.isConnected) {
                this._renderLayersTree();
                row = this._layersListEl.querySelector('.svg-studio-layer-item[data-orig-id="' + CSS.escape(idToUse) + '"]');
                nameEl = row && row.querySelector('.svg-studio-layer-name');
                if (!row || !nameEl) return;
            }
            const input = el('input', 'svg-studio-layer-name-input');
            input.type = 'text';
            input.value = this._partLabel(idToUse);
            input.setAttribute('aria-label', 'Layer Name');
            const finish = (save) => {
                if (input._done) return;
                input._done = true;
                if (save) {
                    const next = String(input.value || '').trim();
                    const doc = parseSvgDoc(this._cleanMarkup);
                    const layer = doc && doc.doc.getElementById(idToUse);
                    if (layer) {
                        const prev = layer.getAttribute('data-ds-name') || '';
                        if (next !== prev) {
                            this._pushUndo();
                            if (next) layer.setAttribute('data-ds-name', next);
                            else layer.removeAttribute('data-ds-name');
                            this._cleanMarkup = serializeSvgDoc(doc.svg);
                        }
                    }
                }
                this._renderAll();
            };
            input.onkeydown = (e) => {
                e.stopPropagation();
                if (e.key === 'Enter') {
                    e.preventDefault();
                    finish(true);
                } else if (e.key === 'Escape') {
                    e.preventDefault();
                    finish(false);
                }
            };
            input.onblur = () => finish(true);
            input.onclick = (e) => e.stopPropagation();
            input.onmousedown = (e) => e.stopPropagation();
            row.replaceChild(input, nameEl);
            input.focus();
            input.select();
        },

        _renderBackgroundInspector: function () {
            const vb = this._readMarkupViewBox();
            this._inspectorEl.appendChild(this._inspectorModeSwitch());
            const grp = this._makeControlGroup({
                key: 'backgroundFrame',
                title: 'Background Frame',
                icon: 'ph-bounding-box',
                metaText: Math.round(vb.width) + ' × ' + Math.round(vb.height),
                collapsible: false
            });
            grp.content.appendChild(el('p', 'svg-studio-note',
                'This outline is the widget drawing area. The artwork stays in place when you move or resize it. Fill and stroke come from the widget container, so the frame itself stays transparent.'
            ));
            const posRow = el('div', 'svg-studio-grid-2');
            const applyLive = (next) => {
                if (!this._frameCanvasLock) this._beginFrameCanvasLock();
                this._applyLiveViewBox(next);
                this._applyFrameCanvasLock();
                this._syncOverlays();
            };
            const xInp = this._makeInput('number', this._roundFrameValue(vb.x), (v) => {
                const nv = parseFloat(v);
                if (!isFinite(nv)) return;
                this._commitViewBox({ x: nv, y: vb.y, width: vb.width, height: vb.height });
            }, (v) => {
                const nv = parseFloat(v);
                if (!isFinite(nv)) return;
                applyLive({ x: nv, y: vb.y, width: vb.width, height: vb.height });
            });
            const yInp = this._makeInput('number', this._roundFrameValue(vb.y), (v) => {
                const nv = parseFloat(v);
                if (!isFinite(nv)) return;
                this._commitViewBox({ x: vb.x, y: nv, width: vb.width, height: vb.height });
            }, (v) => {
                const nv = parseFloat(v);
                if (!isFinite(nv)) return;
                applyLive({ x: vb.x, y: nv, width: vb.width, height: vb.height });
            });
            const xField = this._labeledField('X', xInp);
            const yField = this._labeledField('Y', yInp);
            xField.dataset.editorTooltip = 'smartsvg.backgroundFrame';
            yField.dataset.editorTooltip = 'smartsvg.backgroundFrame';
            posRow.appendChild(xField);
            posRow.appendChild(yField);
            grp.content.appendChild(posRow);
            const sizeRow = el('div', 'svg-studio-grid-2');
            const wInp = this._makeInput('number', this._roundFrameValue(vb.width), (v) => {
                const nv = parseFloat(v);
                if (!isFinite(nv) || nv < MIN_FRAME_SIZE) return;
                this._commitViewBox({ x: vb.x, y: vb.y, width: nv, height: vb.height });
            }, (v) => {
                const nv = parseFloat(v);
                if (!isFinite(nv) || nv < MIN_FRAME_SIZE) return;
                applyLive({ x: vb.x, y: vb.y, width: nv, height: vb.height });
            });
            const hInp = this._makeInput('number', this._roundFrameValue(vb.height), (v) => {
                const nv = parseFloat(v);
                if (!isFinite(nv) || nv < MIN_FRAME_SIZE) return;
                this._commitViewBox({ x: vb.x, y: vb.y, width: vb.width, height: nv });
            }, (v) => {
                const nv = parseFloat(v);
                if (!isFinite(nv) || nv < MIN_FRAME_SIZE) return;
                applyLive({ x: vb.x, y: vb.y, width: vb.width, height: nv });
            });
            const wField = this._labeledField('Width', wInp);
            const hField = this._labeledField('Height', hInp);
            wField.dataset.editorTooltip = 'smartsvg.frameSize';
            hField.dataset.editorTooltip = 'smartsvg.frameSize';
            sizeRow.appendChild(wField);
            sizeRow.appendChild(hField);
            grp.content.appendChild(sizeRow);
            const frameTitle = grp.group.querySelector('.section-title');
            if (frameTitle) frameTitle.dataset.editorTooltip = 'smartsvg.backgroundFrame';
            this._inspectorEl.appendChild(grp.group);

            const autoGrp = this._makeControlGroup({
                key: 'backgroundAutoSize',
                title: 'Auto Size',
                icon: 'ph-arrows-out',
                collapsible: false
            });
            autoGrp.content.appendChild(el('p', 'svg-studio-note',
                'Fit the frame around the visible drawing. Hidden helpers and unused click zones are left out. Moving parts keep enough room for their full motion.'
            ));
            const marginInp = this._makeInput('number', this._frameMargin, (v) => {
                const nv = parseFloat(v);
                this._frameMargin = isFinite(nv) ? Math.max(0, nv) : DEFAULT_FRAME_MARGIN;
            });
            marginInp.min = '0';
            marginInp.step = '1';
            autoGrp.content.appendChild(this._labeledField('Margin', marginInp));
            const fit = this._button('Auto Size', 'autoSize', () => this._autoSizeBackgroundFrame(fit), 'ph-arrows-out', true);
            autoGrp.content.appendChild(fit);
            const autoTitle = autoGrp.group.querySelector('.section-title');
            if (autoTitle) autoTitle.dataset.editorTooltip = 'smartsvg.autoSize';
            this._inspectorEl.appendChild(autoGrp.group);
        },

        _getSvgViewBoxRect: function (svgEl) {
            if (svgEl && svgEl.viewBox && svgEl.viewBox.baseVal && svgEl.viewBox.baseVal.width > 0) {
                const vb = svgEl.viewBox.baseVal;
                return { x: vb.x, y: vb.y, width: vb.width, height: vb.height };
            }
            return {
                x: 0,
                y: 0,
                width: (svgEl && parseFloat(svgEl.getAttribute('width'))) || 200,
                height: (svgEl && parseFloat(svgEl.getAttribute('height'))) || 200
            };
        },

        _svgNode: function (parent, tag, attributes) {
            const node = parent.ownerDocument.createElementNS('http://www.w3.org/2000/svg', tag);
            for (const [k,v] of Object.entries(attributes)) node.setAttribute(k, String(v));
            parent.appendChild(node);
            return node;
        },

        _insertShape: function (kind, start, end) {
            const doc = parseSvgDoc(this._cleanMarkup);
            if (!doc) return;
            const x1 = Math.round(start.x), x2 = Math.round(end.x), y1 = Math.round(start.y), y2 = Math.round(end.y);
            const x = Math.min(x1,x2), y = Math.min(y1,y2);
            const width = Math.abs(x2-x1), height = Math.abs(y2-y1);
            const id = this._generateUniqueId(doc.svg, kind + '-');
            const attrs = { id, fill: formatThemeCssVar('accent') };
            if (kind === 'rect') Object.assign(attrs, { x, y, width: Math.max(1,width), height: Math.max(1,height) });
            if (kind === 'circle') Object.assign(attrs, { cx: x + width/2, cy: y + height/2, r: Math.max(1,Math.min(width,height)/2) });
            this._pushUndo();
            this._svgNode(doc.svg, kind, attrs);
            this._cleanMarkup = serializeSvgDoc(doc.svg);
            this._setSelection([id]);
            this._renderAll();
        },

        _clipToShape: function (id, maskId) {
            const doc = parseSvgDoc(this._cleanMarkup);
            const target = doc?.doc.getElementById(id), mask = doc?.doc.getElementById(maskId);
            if (!target || !mask || target.parentNode !== mask.parentNode) return;
            if (this._blueprint.behaviors.some(b => b.target === maskId || b.knob === maskId)) {
                this._showToast('The clipping area needs a fixed outline. Select a shape without a changing geometry or animation.');
                return;
            }
            this._pushUndo();
            const parent = target.parentNode;
            const defs = doc.svg.querySelector('defs') || this._svgNode(doc.svg, 'defs', {});
            const clip = this._svgNode(defs, 'clipPath', { id: this._generateUniqueId(doc.svg,'clip-') });
            clip.appendChild(mask);
            const wrap = this._svgNode(parent, 'g', { id: this._generateUniqueId(doc.svg, 'clipped-'), 'clip-path': 'url(#' + clip.id + ')' });
            parent.insertBefore(wrap, target);
            wrap.appendChild(target);
            this._cleanMarkup = serializeSvgDoc(doc.svg);
            this._setSelection([wrap.id]);
            this._renderAll();
        },

        _addStepPair: function (field) {
            const doc = parseSvgDoc(this._cleanMarkup);
            if (!doc) return;
            this._pushUndo();
            const vb = this._getSvgViewBoxRect(doc.svg);
            const size = Math.min(vb.width / 4, vb.height / 5, 48);
            const pair = this._svgNode(doc.svg, 'g', { id: this._generateUniqueId(doc.svg, 'controls-'),
                'data-ds-name': field.label + ' Controls', transform: 'translate(' + (vb.x + vb.width/2) + ' ' + (vb.y + vb.height - size * 0.6) + ')' });
            for (const sign of [-1, 1]) {
                const x = sign * size * 0.62;
                const button = this._svgNode(pair, 'g', { id: this._generateUniqueId(doc.svg, 'step-') });
                this._svgNode(button, 'rect', { x: x-size/2, y: -size/2, width: size, height: size, rx: size/4,
                    style: 'rx:var(--ds-button-radius, 8px)', fill: 'var(--ds-button-bg, #0F2E52)',
                    stroke: 'var(--ds-button-border, #1E3A5F)', 'stroke-width': 'var(--ds-button-border-width, 1)',
                    'stroke-opacity': 'var(--ds-button-border-opacity, 1)' });
                this._svgNode(button, 'text', { x, y: 0, 'dominant-baseline': 'central', 'text-anchor': 'middle',
                    'font-size': size * 0.65, 'font-family': 'var(--ds-font, Inter, sans-serif)', fill: 'var(--ds-button-text, #F8FAFC)' }).textContent = sign < 0 ? '−' : '+';
                const id = this._generateUniqueId(doc.svg, 'tap-');
                const label = (sign < 0 ? 'Decrease ' : 'Increase ') + field.label;
                this._svgNode(button, 'rect', { id, x: x-size/2, y: -size/2, width: size, height: size,
                    fill: 'transparent', 'data-ds-hit-zone': 1, 'data-ds-name': label });
                const action = this._createActionForShape(id);
                const act = this._blueprint.actions.find(a => a.id === action);
                Object.assign(act, { label, section: field.section, mode: 'step', actionType: 'step', targetInput: field.id,
                    stepDelta: sign * (field.step || 1), stepMin: field.min ?? 0, stepMax: field.max ?? 100 });
                this._blueprint.behaviors.push({ type: 'action', action, target: id });
            }
            this._cleanMarkup = serializeSvgDoc(doc.svg);
            this._setSelection([pair.id]);
            this._renderAll();
            this._showToast('Move the buttons together, then use Test Taps to try them.');
        },

        _motionControls: function (id, host) {
            const doc = parseSvgDoc(this._cleanMarkup);
            const node = doc?.doc.getElementById(id);
            if (!node) return;
            const key = node.getAttribute('data-ds-motion');
            const style = key && doc.doc.getElementById(key);
            const owned = style?.localName === 'style' && /^studioMotion\d+$/.test(key);
            if (!owned && SmartSvgWidget._getAnimatedNodes(this._runtimeCtx.idMap[id]).length) return;
            const kind = owned ? node.getAttribute('data-ds-effect') : '';
            const seconds = Number(node.getAttribute('data-ds-seconds')) || 2;
            const apply = (effect, duration) => {
                if (!Number.isFinite(duration) || duration <= 0) return this._showToast('Choose a duration above zero.');
                if (!effect && this._partScope(id).behaviors.some(b => b.type === 'animation' && b.target === id)) {
                    return this._showToast('Remove Scrub Animation before removing the motion.');
                }
                this._pushUndo();
                if (owned) {
                    node.classList.remove(key);
                    if (!doc.svg.getElementsByClassName(key).length) style.remove();
                    for (const attr of ['data-ds-motion','data-ds-effect','data-ds-seconds']) node.removeAttribute(attr);
                }
                if (effect) {
                    const name = this._generateUniqueId(doc.svg, 'studioMotion');
                    const frames = effect === 'pulse' ? '0%,100%{opacity:1}50%{opacity:0.25}' : '0%{opacity:0}100%{opacity:1}';
                    const css = this._svgNode(doc.svg, 'style', { id: name });
                    css.textContent = '@keyframes ' + name + '{' + frames + '} .' + name + '{animation:' + name + ' ' + duration + 's ease-in-out infinite alternate}';
                    node.classList.add(name);
                    node.setAttribute('data-ds-motion', name);
                    node.setAttribute('data-ds-effect', effect);
                    node.setAttribute('data-ds-seconds', duration);
                }
                this._cleanMarkup = serializeSvgDoc(doc.svg);
                this._renderAll();
            };
            host.appendChild(this._labeledField('Motion Preset', this._makeSelect([
                { value: '', text: 'None' }, { value: 'pulse', text: 'Pulse' }, { value: 'fade', text: 'Fade In and Out' }
            ], kind, v => apply(v, seconds))));
            if (owned) host.appendChild(this._labeledField('Duration (Seconds)', this._editValue('number', seconds, v => apply(kind, v))));
        },

        _penSvgPoint: function (clientX, clientY, shiftFrom) {
            const svgEl = this._runtimeCtx && this._runtimeCtx.svgEl;
            if (!svgEl) return null;
            const pt = screenToElementSpace(svgEl, clientX, clientY, svgEl);
            if (!pt) return null;
            if (shiftFrom) return constrainPenVector(shiftFrom, pt);
            return pt;
        },

        _penScreenPoint: function (x, y) {
            const svgEl = this._runtimeCtx && this._runtimeCtx.svgEl;
            const card = this._previewCard && this._previewCard.getBoundingClientRect();
            if (!svgEl || !card || !svgEl.getScreenCTM || !svgEl.createSVGPoint) return null;
            const ctm = svgEl.getScreenCTM();
            if (!ctm) return null;
            const pt = svgEl.createSVGPoint();
            pt.x = x;
            pt.y = y;
            const s = pt.matrixTransform(ctm);
            return { x: s.x - card.left, y: s.y - card.top };
        },

        _penPointerDown: function (downEvent) {
            if (!this._runtimeCtx || !this._runtimeCtx.svgEl) return;
            if (downEvent.target && downEvent.target.closest && downEvent.target.closest('.svg-studio-pen-finish')) return;
            const last = (this._penPoints || [])[(this._penPoints || []).length - 1];
            const raw = this._penSvgPoint(downEvent.clientX, downEvent.clientY, null);
            if (!raw) return;
            const now = Date.now();
            if (last && !downEvent.shiftKey && (now - (this._penLastAt || 0)) < 380 && Math.hypot(raw.x - last.x, raw.y - last.y) < 2.5 && (this._penPoints || []).length >= 2) {
                this._setDrawPathMode(false);
                return;
            }
            const placed = downEvent.shiftKey && last ? this._penSvgPoint(downEvent.clientX, downEvent.clientY, last) : raw;
            this._hideEditorTooltip();
            this._penLive = makePenPoint(placed.x, placed.y);
            this._penDown = { x: downEvent.clientX, y: downEvent.clientY };
            const onMove = (me) => {
                if (!this._penLive) return;
                const anchor = { x: this._penLive.x, y: this._penLive.y };
                let handle = this._penSvgPoint(me.clientX, me.clientY, me.shiftKey ? anchor : null);
                if (!handle) return;
                const dragged = Math.hypot(me.clientX - this._penDown.x, me.clientY - this._penDown.y) > 4;
                if (!dragged) handle = anchor;
                this._penLive.outX = handle.x;
                this._penLive.outY = handle.y;
                const incoming = mirrorAround(anchor, handle);
                this._penLive.inX = incoming.x;
                this._penLive.inY = incoming.y;
                this._renderPen();
            };
            const onUp = () => {
                document.removeEventListener('mousemove', onMove);
                document.removeEventListener('mouseup', onUp);
                if (!this._penLive || !this._drawPathMode) return;
                if (!this._penPoints) this._penPoints = [];
                this._penPoints.push(this._penLive);
                this._penLive = null;
                this._penLastAt = Date.now();
                this._renderPen();
            };
            document.addEventListener('mousemove', onMove);
            document.addEventListener('mouseup', onUp);
            this._renderPen();
        },

        _penHoverMove: function (moveEvent) {
            if (!this._drawPathMode || this._penLive || !(this._penPoints || []).length) return;
            const last = this._penPoints[this._penPoints.length - 1];
            const pt = this._penSvgPoint(moveEvent.clientX, moveEvent.clientY, moveEvent.shiftKey ? last : null);
            if (!pt) return;
            this._penHover = makePenPoint(pt.x, pt.y);
            this._renderPen();
        },

        _penRemoveLastPoint: function () {
            if (!this._penPoints || !this._penPoints.length) return;
            this._penPoints.pop();
            this._penHover = null;
            this._renderPen();
        },

        _clearPenPreview: function () {
            if (this._pathPreviewPath) this._pathPreviewPath.setAttribute('d', '');
            if (this._pathPreviewRubber) this._pathPreviewRubber.setAttribute('d', '');
            if (!this._pathPreview) return;
            this._pathPreview.setAttribute('hidden', '');
            this._pathPreview.style.display = 'none';
        },

        _showPenPreview: function (visible) {
            if (!this._pathPreview) return;
            if (!visible) {
                this._clearPenPreview();
                return;
            }
            this._pathPreview.removeAttribute('hidden');
            this._pathPreview.style.display = '';
        },

        _renderPen: function () {
            if (!this._pathPreview || !this._pathPreviewPath || !this._pathHandlesLayer) return;
            if (!this._drawPathMode) {
                this._clearPenPreview();
                return;
            }
            const committed = (this._penPoints || []).slice();
            const live = this._penLive ? [this._penLive] : [];
            const drawn = committed.concat(live);
            const hover = !this._penLive && this._penHover && committed.length ? [this._penHover] : [];
            const solid = penPointsToModel(drawn);
            const rubber = hover.length ? penPointsToModel(committed.concat(hover)) : null;
            this._showPenPreview(!!(solid || rubber));
            this._pathPreviewPath.setAttribute('d', solid ? this._penModelScreenD(solid) : '');
            if (this._pathPreviewRubber) {
                const rubberD = rubber && rubber.segs.length ? this._penModelScreenD({
                    anchors: [rubber.anchors[rubber.anchors.length - 2], rubber.anchors[rubber.anchors.length - 1]],
                    segs: [rubber.segs[rubber.segs.length - 1]]
                }) : '';
                this._pathPreviewRubber.setAttribute('d', rubberD);
            }
            this._pathHandlesLayer.textContent = '';
            drawn.forEach((pt) => {
                const at = this._penScreenPoint(pt.x, pt.y);
                const out = this._penScreenPoint(pt.outX, pt.outY);
                const inn = this._penScreenPoint(pt.inX, pt.inY);
                if (at && out && Math.hypot(out.x - at.x, out.y - at.y) > 6) this._penGuide(at, out);
                if (at && inn && Math.hypot(inn.x - at.x, inn.y - at.y) > 6) this._penGuide(at, inn);
                if (at) {
                    const node = el('span', 'svg-studio-path-handle is-anchor is-preview');
                    node.style.left = at.x + 'px';
                    node.style.top = at.y + 'px';
                    this._pathHandlesLayer.appendChild(node);
                }
            });
            const last = committed[committed.length - 1];
            if (last && committed.length >= 2 && !this._penLive) {
                const at = this._penScreenPoint(last.x, last.y);
                if (at) {
                    const done = el('button', 'svg-studio-pen-finish');
                    done.type = 'button';
                    done.title = 'Finish path';
                    done.style.left = (at.x + 18) + 'px';
                    done.style.top = (at.y - 22) + 'px';
                    done.appendChild(el('i', 'ph-bold ph-check'));
                    done.addEventListener('mousedown', (ev) => {
                        ev.preventDefault();
                        ev.stopPropagation();
                    });
                    done.addEventListener('click', (ev) => {
                        ev.preventDefault();
                        ev.stopPropagation();
                        this._setDrawPathMode(false);
                    });
                    this._pathHandlesLayer.appendChild(done);
                }
            }
        },

        _penGuide: function (a, b) {
            const line = el('div', 'svg-studio-path-line');
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            line.style.left = a.x + 'px';
            line.style.top = a.y + 'px';
            line.style.width = Math.hypot(dx, dy) + 'px';
            line.style.transform = 'rotate(' + (Math.atan2(dy, dx) * 180 / Math.PI) + 'deg)';
            this._pathHandlesLayer.appendChild(line);
            const knob = el('span', 'svg-studio-path-handle is-preview');
            knob.style.left = b.x + 'px';
            knob.style.top = b.y + 'px';
            this._pathHandlesLayer.appendChild(knob);
        },

        _penModelScreenD: function (model) {
            if (!model || !model.anchors.length) return '';
            const place = (x, y) => this._penScreenPoint(x, y);
            const a0 = place(model.anchors[0].x, model.anchors[0].y);
            if (!a0) return '';
            let d = 'M ' + a0.x.toFixed(1) + ' ' + a0.y.toFixed(1);
            (model.segs || []).forEach((seg) => {
                const c1 = place(seg.c1.x, seg.c1.y);
                const c2 = place(seg.c2.x, seg.c2.y);
                const p = place(seg.p.x, seg.p.y);
                if (!c1 || !c2 || !p) return;
                if (seg.linear) d += ' L ' + p.x.toFixed(1) + ' ' + p.y.toFixed(1);
                else d += ' C ' + [c1.x, c1.y, c2.x, c2.y, p.x, p.y].map((n) => n.toFixed(1)).join(' ');
            });
            return d;
        },

        _insertPenPath: function (points) {
            const model = penPointsToModel(points);
            const doc = parseSvgDoc(this._cleanMarkup);
            if (!doc || !model) return;
            const slider = this._penKind !== 'line';
            const id = this._generateUniqueId(doc.svg, slider ? 'slider-path-' : 'line-');
            const vb = this._getSvgViewBoxRect(doc.svg);
            const stroke = Math.max(2, Math.round(Math.min(vb.width, vb.height) * 0.012));
            this._pushUndo();
            this._svgNode(doc.svg, 'path', {
                id: id,
                d: serializeEditablePath(model),
                fill: 'none',
                stroke: formatThemeCssVar('accent'),
                'stroke-width': stroke,
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
                'pointer-events': 'stroke',
                'data-ds-drag-path': '1',
                'data-ds-name': slider ? 'Slider Path' : 'Line'
            });
            this._cleanMarkup = serializeSvgDoc(doc.svg);
            this._setSelection([id]);
            this._renderAll();
            this._showToast(slider
                ? 'Slider path placed. Drag the stroke to move it, a square to move one point, and a round handle to bend it. Then choose Use as Slider Track.'
                : 'Line placed as a curve path. Drag the stroke to move it, a square to move one point, and a round handle to bend it.');
        },

        _convertLineToPath: function (id) {
            const doc = parseSvgDoc(this._cleanMarkup);
            const node = doc && doc.doc.getElementById(id);
            if (!node || String(node.localName || '').toLowerCase() !== 'line') return;
            const x1 = parseFloat(node.getAttribute('x1')) || 0;
            const y1 = parseFloat(node.getAttribute('y1')) || 0;
            const x2 = parseFloat(node.getAttribute('x2')) || 0;
            const y2 = parseFloat(node.getAttribute('y2')) || 0;
            const path = doc.doc.createElementNS('http://www.w3.org/2000/svg', 'path');
            path.setAttribute('id', id);
            path.setAttribute('d', 'M ' + x1 + ' ' + y1 + ' L ' + x2 + ' ' + y2);
            path.setAttribute('fill', 'none');
            path.setAttribute('data-ds-drag-path', '1');
            ['stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'transform', 'data-ds-name', 'opacity'].forEach((attr) => {
                if (node.hasAttribute(attr)) path.setAttribute(attr, node.getAttribute(attr));
            });
            if (!path.getAttribute('stroke')) path.setAttribute('stroke', formatThemeCssVar('accent'));
            if (!path.getAttribute('stroke-width')) path.setAttribute('stroke-width', '3');
            path.setAttribute('pointer-events', 'stroke');
            if (!path.getAttribute('data-ds-name')) path.setAttribute('data-ds-name', 'Line');
            this._pushUndo();
            node.parentNode.replaceChild(path, node);
            this._cleanMarkup = serializeSvgDoc(doc.svg);
            this._setSelection([id]);
            this._renderAll();
            this._showToast('Line converted to a curve path. Drag a round handle to bend it.');
        },

        _commitPathData: function (id, d) {
            const parsed = parseSvgDoc(this._cleanMarkup);
            if (!parsed || !id) return;
            const src = parsed.svg.querySelector('[id="' + CSS.escape(id) + '"]');
            if (!src || (src.getAttribute('d') || '') === d) return;
            this._pushUndo();
            src.setAttribute('d', d);
            this._cleanMarkup = serializeSvgDoc(parsed.svg);
            this._mountPreviewSvg();
            this._syncOverlays();
        },

        _dragPathHandle: function (kind, index) {
            const id = this._selectedOrigId;
            const node = this._runtimeCtx && this._runtimeCtx.idMap ? this._runtimeCtx.idMap[id] : null;
            const svgEl = this._runtimeCtx && this._runtimeCtx.svgEl;
            if (!node || !svgEl) return;
            const model = parseEditablePath(node.getAttribute('d') || '');
            if (!model) return;
            const applyPoint = (clientX, clientY) => {
                const local = screenToElementSpace(node, clientX, clientY, svgEl);
                if (!local) return;
                if (kind === 'anchor') movePathAnchor(model, index, local.x, local.y);
                else movePathHandle(model, index, kind, local.x, local.y);
                node.setAttribute('d', serializeEditablePath(model));
                this._syncPathHandles();
            };
            const onMove = (me) => applyPoint(me.clientX, me.clientY);
            const onUp = (ue) => {
                document.removeEventListener('mousemove', onMove);
                document.removeEventListener('mouseup', onUp);
                applyPoint(ue.clientX, ue.clientY);
                this._commitPathData(id, node.getAttribute('d') || '');
            };
            document.addEventListener('mousemove', onMove);
            document.addEventListener('mouseup', onUp);
        },

        _syncPathHandles: function () {
            if (!this._pathHandlesLayer || !this._previewCard) return;
            if (this._drawPathMode) {
                this._renderPen();
                return;
            }
            this._clearPenPreview();
            this._pathHandlesLayer.textContent = '';
            if (this._testTapMode || this._drawZoneMode || this._boxSelectMode || this._pickerTarget) return;
            if (this._draft && !this._draft.zone) return;
            if (!this._selectedOrigId || (this._selectedOrigIds || []).length !== 1) return;
            const node = this._runtimeCtx && this._runtimeCtx.idMap ? this._runtimeCtx.idMap[this._selectedOrigId] : null;
            if (!node || !node.nodeName || node.nodeName.toLowerCase() !== 'path') return;
            const model = parseEditablePath(node.getAttribute('d') || '');
            if (!model) return;
            const marked = node.getAttribute('data-ds-drag-path') === '1';
            if (!marked && model.segs.length > 6) return;
            const card = this._previewCard.getBoundingClientRect();
            const place = (x, y) => {
                const svg = node.ownerSVGElement;
                const ctm = node.getScreenCTM && node.getScreenCTM();
                if (!svg || !ctm || !svg.createSVGPoint) return null;
                const pt = svg.createSVGPoint();
                pt.x = x;
                pt.y = y;
                const s = pt.matrixTransform(ctm);
                return { x: s.x - card.left, y: s.y - card.top };
            };
            const addLine = (a, b) => {
                if (!a || !b) return;
                const line = el('div', 'svg-studio-path-line');
                const dx = b.x - a.x;
                const dy = b.y - a.y;
                line.style.left = a.x + 'px';
                line.style.top = a.y + 'px';
                line.style.width = Math.hypot(dx, dy) + 'px';
                line.style.transform = 'rotate(' + (Math.atan2(dy, dx) * 180 / Math.PI) + 'deg)';
                this._pathHandlesLayer.appendChild(line);
            };
            const addHandle = (kind, index, pt, anchor) => {
                if (!pt) return;
                const btn = el('button', 'svg-studio-path-handle' + (anchor ? ' is-anchor' : ''));
                btn.type = 'button';
                btn.title = anchor ? 'Drag to move this point' : 'Drag to bend the curve';
                btn.style.left = pt.x + 'px';
                btn.style.top = pt.y + 'px';
                btn.addEventListener('mousedown', (ev) => {
                    if (ev.button !== 0) return;
                    ev.preventDefault();
                    ev.stopPropagation();
                    this._dragPathHandle(kind, index);
                });
                this._pathHandlesLayer.appendChild(btn);
            };
            const nudge = (from, toward, px) => {
                if (!from || !toward) return from;
                const dx = toward.x - from.x;
                const dy = toward.y - from.y;
                const len = Math.hypot(dx, dy) || 1;
                return { x: from.x + dx / len * px, y: from.y + dy / len * px };
            };
            model.segs.forEach((seg, si) => {
                const from = place(model.anchors[si].x, model.anchors[si].y);
                let c1 = place(seg.c1.x, seg.c1.y);
                let c2 = place(seg.c2.x, seg.c2.y);
                const to = place(seg.p.x, seg.p.y);
                const flat = seg.linear || (from && c1 && Math.hypot(from.x - c1.x, from.y - c1.y) < 5);
                if (flat) {
                    c1 = nudge(from, to, 22);
                    c2 = nudge(to, from, 22);
                }
                addLine(from, c1);
                addLine(to, c2);
                addHandle('c1', si, c1, false);
                addHandle('c2', si, c2, false);
            });
            model.anchors.forEach((anchor, ai) => {
                addHandle('anchor', ai, place(anchor.x, anchor.y), true);
            });
        },

        _createClickZoneRect: function (x, y, w, h) {
            const parsed = parseSvgDoc(this._cleanMarkup);
            if (!parsed) return;
            const before = { markup: this._cleanMarkup, selection: this._selectedOrigIds.slice(), zones: this._showClickZones };
            const newId = this._generateUniqueId(parsed.svg, 'hit-zone-');
            const rect = parsed.doc.createElementNS('http://www.w3.org/2000/svg', 'rect');
            rect.setAttribute('id', newId);
            rect.setAttribute('x', String(Math.round(x * 10) / 10));
            rect.setAttribute('y', String(Math.round(y * 10) / 10));
            rect.setAttribute('width', String(Math.round(w * 10) / 10));
            rect.setAttribute('height', String(Math.round(h * 10) / 10));
            rect.setAttribute('rx', '6');
            rect.setAttribute('fill', 'transparent');
            rect.setAttribute('data-ds-hit-zone', '1');
            parsed.svg.appendChild(rect);
            this._cleanMarkup = serializeSvgDoc(parsed.svg);


            this._showClickZones = true;
            if (this._btnShowZones) this._btnShowZones.classList.add('is-pressed');
            this._setSelection([newId]);
            this._renderAll();
            this._zoneCarry = before;
            this._startDraft(newId, BEHAVIOR_CATALOG.find(c => c.type === 'action'));
        },

        _addTextElement: function () {
            const parsed = parseSvgDoc(this._cleanMarkup);
            if (!parsed) return;
            this._pushUndo();
            const newId = this._generateUniqueId(parsed.svg, 'label-');
            const vb = this._getSvgViewBoxRect(parsed.svg);
            const cx = Math.round((vb.x + vb.width / 2) * 10) / 10;
            const cy = Math.round((vb.y + vb.height / 2) * 10) / 10;
            const fontSize = Math.max(11, Math.min(28, Math.round(Math.min(vb.width, vb.height) * 0.09)));

            const txt = parsed.doc.createElementNS('http://www.w3.org/2000/svg', 'text');
            txt.setAttribute('id', newId);
            txt.setAttribute('x', String(cx));
            txt.setAttribute('y', String(cy));
            txt.setAttribute('text-anchor', 'middle');
            txt.setAttribute('dominant-baseline', 'central');
            txt.setAttribute('font-size', String(fontSize));
            txt.setAttribute('font-weight', '700');
            txt.setAttribute('fill', 'var(--ds-text, #f8fafc)');
            txt.setAttribute('font-family', 'var(--ds-font, Inter, sans-serif)');
            txt.textContent = 'Value';
            parsed.svg.appendChild(txt);
            this._cleanMarkup = serializeSvgDoc(parsed.svg);
            this._setSelection([newId]);
            this._renderAll();
            this._showToast('Select Show Live Value or Editable Label to connect this text.');
        },

        _addImageElement: function () {
            const parsed = parseSvgDoc(this._cleanMarkup);
            if (!parsed) return;
            this._pushUndo();
            const newId = this._generateUniqueId(parsed.svg, 'image-');
            const vb = this._getSvgViewBoxRect(parsed.svg);
            const size = Math.max(44, Math.round(Math.min(vb.width, vb.height) * 0.38));
            const x = Math.round((vb.x + (vb.width - size) / 2) * 10) / 10;
            const y = Math.round((vb.y + (vb.height - size) / 2) * 10) / 10;

            const rect = parsed.doc.createElementNS('http://www.w3.org/2000/svg', 'rect');
            rect.setAttribute('id', newId);
            rect.setAttribute('x', String(x));
            rect.setAttribute('y', String(y));
            rect.setAttribute('width', String(size));
            rect.setAttribute('height', String(size));
            rect.setAttribute('rx', '10');
            rect.setAttribute('fill', 'var(--ds-surfaceAlt, #010E26)');
            rect.setAttribute('stroke', 'var(--ds-borderAccent, #1A3869)');
            rect.setAttribute('stroke-width', '1.5');
            parsed.svg.appendChild(rect);
            this._cleanMarkup = serializeSvgDoc(parsed.svg);

            const catEntry = BEHAVIOR_CATALOG.find((c) => c.type === 'image') || { type: 'image', title: 'Show Image', defaultInputType: 'image', defaultVal: '' };
            const inputId = this._createInputForBehavior(newId, catEntry);
            this._blueprint.behaviors.push({
                target: newId,
                type: 'image',
                input: inputId,
                fit: 'cover',
                clip: true,
                fallback: ''
            });
            this._setSelection([newId]);
            this._renderAll();
            this._showToast('Added image frame "' + newId + '" (resize or pick an image in Test Bench / sidebar)');
        },

        _duplicateElement: function (origId) {
            if (origId === BACKGROUND_FRAME_ID) return;
            const parsed = parseSvgDoc(this._cleanMarkup);
            if (!parsed) return;
            const srcNode = parsed.svg.querySelector('[id="' + CSS.escape(origId) + '"]');
            if (!srcNode || !srcNode.parentNode) return;

            this._pushUndo();
            const clone = srcNode.cloneNode(true);
            const allWithId = parsed.svg.querySelectorAll('[id]');
            const used = {};
            for (let i = 0; i < allWithId.length; i++) {
                const eid = allWithId[i].getAttribute('id');
                if (eid) used[eid] = true;
            }
            const pickUnique = (baseId) => {
                const cleanBase = String(baseId || 'copy').replace(/-\d+$/, '');
                let n = 1;
                while (used[cleanBase + '-' + n]) n += 1;
                const nextId = cleanBase + '-' + n;
                used[nextId] = true;
                return nextId;
            };
            const newRootId = pickUnique(origId);
            clone.setAttribute('id', newRootId);
            const desc = clone.querySelectorAll('[id]');
            for (let d = 0; d < desc.length; d++) {
                desc[d].setAttribute('id', pickUnique(desc[d].getAttribute('id')));
            }
            const curTx = parseLeadingEditTransform(clone.getAttribute('transform'));
            const nextTx = formatLeadingEditTransform(curTx.tx + 8, curTx.ty + 8, curTx.sx, curTx.sy, curTx.rest);
            if (nextTx) clone.setAttribute('transform', nextTx);

            if (srcNode.nextSibling) srcNode.parentNode.insertBefore(clone, srcNode.nextSibling);
            else srcNode.parentNode.appendChild(clone);

            this._cleanMarkup = serializeSvgDoc(parsed.svg);
            this._setSelection([newRootId]);
            this._renderAll();
            this._showToast('Duplicated as "' + newRootId + '"');
        },

        _reorderElement: function (origId, mode) {
            const parsed = parseSvgDoc(this._cleanMarkup);
            if (!parsed) return;
            const srcNode = parsed.svg.querySelector('[id="' + CSS.escape(origId) + '"]');
            if (!srcNode || !srcNode.parentNode) return;
            const parent = srcNode.parentNode;
            const shapeSiblings = [];
            const kids = parent.children || [];
            for (let i = 0; i < kids.length; i++) {
                const t = kids[i].nodeName ? kids[i].nodeName.toLowerCase() : '';
                if (SHAPE_TAGS[t]) shapeSiblings.push(kids[i]);
            }
            const idx = shapeSiblings.indexOf(srcNode);
            if (idx === -1 || shapeSiblings.length < 2) return;

            this._pushUndo();
            if (mode === 'back' && idx > 0) {
                parent.insertBefore(srcNode, shapeSiblings[0]);
            } else if (mode === 'backward' && idx > 0) {
                parent.insertBefore(srcNode, shapeSiblings[idx - 1]);
            } else if (mode === 'forward' && idx < shapeSiblings.length - 1) {
                const after = shapeSiblings[idx + 1];
                parent.insertBefore(srcNode, after.nextSibling);
            } else if (mode === 'front' && idx < shapeSiblings.length - 1) {
                const last = shapeSiblings[shapeSiblings.length - 1];
                parent.insertBefore(srcNode, last.nextSibling);
            } else {
                this._undoStack.pop();
                return;
            }
            this._cleanMarkup = serializeSvgDoc(parsed.svg);
            this._renderVisualAll();
        },

        _groupSelectedElements: function () {
            const ids = (this._selectedOrigIds || []).slice();
            if (ids.length < 2) return;
            const parsed = parseSvgDoc(this._cleanMarkup);
            if (!parsed) return;

            const nodes = ids
                .map((id) => parsed.svg.querySelector('[id="' + CSS.escape(id) + '"]'))
                .filter(Boolean);
            const topNodes = nodes.filter((n) => !nodes.some((other) => other !== n && other.contains(n)));
            if (topNodes.length < 2) {
                this._showToast('Select 2 or more separate layers to group.');
                return;
            }
            const parent = topNodes[0].parentNode || parsed.svg;
            const ordered = [];
            const allInParent = Array.prototype.slice.call(parsed.svg.querySelectorAll('*'));
            allInParent.forEach((n) => {
                if (topNodes.indexOf(n) !== -1) ordered.push(n);
            });

            this._pushUndo();
            const groupId = this._generateUniqueId(parsed.svg, 'group-');
            const grp = parsed.doc.createElementNS('http://www.w3.org/2000/svg', 'g');
            grp.setAttribute('id', groupId);
            parent.insertBefore(grp, ordered[0]);
            ordered.forEach((n) => grp.appendChild(n));

            this._cleanMarkup = serializeSvgDoc(parsed.svg);
            this._setSelection([groupId]);
            this._renderAll();
            this._showToast('Grouped ' + ordered.length + ' layers into "' + groupId + '"');
            return groupId;
        },

        _ungroupElement: function (origId) {
            if (this._blueprint.repeaters.some(r => r.templateId === origId)) return this._showToast('Remove the repeater before ungrouping its template.');
            const parsed = parseSvgDoc(this._cleanMarkup);
            if (!parsed) return;
            const grp = parsed.svg.querySelector('[id="' + CSS.escape(origId) + '"]');
            if (!grp || grp.nodeName.toLowerCase() !== 'g' || !grp.parentNode) return;

            this._pushUndo();
            const gTx = String(grp.getAttribute('transform') || '').trim();
            const parent = grp.parentNode;
            const movedIds = [];
            const children = Array.prototype.slice.call(grp.children || []);
            children.forEach((ch) => {
                if (gTx) {
                    const chTx = String(ch.getAttribute('transform') || '').trim();
                    ch.setAttribute('transform', gTx + (chTx ? (' ' + chTx) : ''));
                }
                const cid = ch.getAttribute('id');
                if (cid) movedIds.push(cid);
                parent.insertBefore(ch, grp);
            });
            parent.removeChild(grp);
            const scope = this._partScope(origId);
            scope.behaviors = scope.behaviors.filter(b => b.target !== origId);
            this._cleanMarkup = serializeSvgDoc(parsed.svg);
            this._setSelection(movedIds.length ? [movedIds[0]] : []);
            this._renderAll();
            this._showToast('Ungrouped "' + origId + '"');
        },

        _simulatePreviewAction: function (aid, context) {
            const scope = context ? context.blueprint : this._blueprint;
            const act = (scope.actions || []).find((a) => a.id === aid);
            if (!act) {
                this._showToast('Tap Action triggered: ' + aid);
                return;
            }
            const tInpId = act.targetInput;
            const inpDef = tInpId ? scope.inputs.concat(this._blueprint.inputs).find((i) => i.id === tInpId) : null;
            if (tInpId && this._previewValues[tInpId] === undefined && context && context.last) this._previewValues[tInpId] = context.last[tInpId];
            if (act.actionType === 'step' && tInpId) {
                const delta = isFinite(Number(act.stepDelta)) ? Number(act.stepDelta) : 1;
                const minV = isFinite(Number(act.stepMin)) ? Number(act.stepMin) : (inpDef && inpDef.min != null ? inpDef.min : 0);
                const maxV = isFinite(Number(act.stepMax)) ? Number(act.stepMax) : (inpDef && inpDef.max != null ? inpDef.max : 100);
                const cur = Number(this._previewValues[tInpId] !== undefined ? this._previewValues[tInpId] : (inpDef ? inpDef.default : 0)) || 0;
                const next = Math.max(minV, Math.min(maxV, Math.round((cur + delta) * 1000) / 1000));
                this._previewValues[tInpId] = next;
                this._refreshPreviewRuntime();
                this._renderTestBench();
                this._showToast((inpDef ? inpDef.label : tInpId) + ' -> ' + next);
                return;
            }
            if (act.actionType === 'toggle' && tInpId) {
                const cur = this._previewValues[tInpId] !== undefined ? this._previewValues[tInpId] : (inpDef ? inpDef.default : false);
                if (inpDef && inpDef.type === 'number') {
                    const next = Number(cur) > 0 ? 0 : (Number(inpDef.default) || 100);
                    this._previewValues[tInpId] = next;
                } else {
                    this._previewValues[tInpId] = !(cur === true || cur === 'true');
                }
                this._refreshPreviewRuntime();
                this._renderTestBench();
                this._showToast(act.label + ' -> ' + this._previewValues[tInpId]);
                return;
            }
            this._showToast('Preview only · ' + act.label + ' · ' + ({ topic: 'Send Topic', page: 'Go to Page', url: 'Open URL' }[act.actionType] || act.actionType));
        },

        _findShapeFromNode: function (node) {
            if (!this._runtimeCtx || !this._runtimeCtx.svgEl) return null;
            let cur = node;
            while (cur && cur !== this._runtimeCtx.svgEl) {
                const tag = cur.nodeName ? cur.nodeName.toLowerCase() : '';
                if (SHAPE_TAGS[tag] && (!cur.closest || !cur.closest('defs'))) {
                    if (tag === 'tspan' && cur.parentNode && cur.parentNode.nodeName && cur.parentNode.nodeName.toLowerCase() === 'text') {
                        return cur.parentNode;
                    }
                    return cur;
                }
                cur = cur.parentNode;
            }
            return null;
        },

        _findShapeFromEvent: function (e) {
            return this._findShapeFromNode(e ? e.target : null);
        },

        _collectShapesAtPoint: function (clientX, clientY) {
            if (!this._runtimeCtx || !this._runtimeCtx.svgEl || typeof document.elementsFromPoint !== 'function') return [];
            const svgEl = this._runtimeCtx.svgEl;
            const rawEls = document.elementsFromPoint(clientX, clientY) || [];
            const stack = [];
            const seenNodes = new Set();
            for (let i = 0; i < rawEls.length; i++) {
                const hit = rawEls[i];
                if (!hit || hit === svgEl || !svgEl.contains(hit)) continue;
                const shape = this._findShapeFromNode(hit);
                if (!shape || seenNodes.has(shape)) continue;
                if (shape.style && (shape.style.display === 'none' || shape.style.visibility === 'hidden')) continue;
                seenNodes.add(shape);
                stack.push(shape);
            }
            return stack;
        },

        _cycleSelectBehindAtPoint: function (clientX, clientY) {
            const stack = this._collectShapesAtPoint(clientX, clientY);
            if (!stack.length) {
                this._setSelection([]);
                this._renderLayersTree();
                this._renderBreadcrumb();
                this._renderInspector();
                this._syncOverlays();
                return;
            }
            let curIdx = -1;
            if (this._selectedOrigId) {
                for (let i = 0; i < stack.length; i++) {
                    if (stack[i].getAttribute('data-ds-orig-id') === this._selectedOrigId) {
                        curIdx = i;
                        break;
                    }
                }
            }
            let nextIdx;
            if (curIdx !== -1) {
                nextIdx = (curIdx + 1) % stack.length;
            } else {
                nextIdx = stack.length > 1 ? 1 : 0;
            }
            const nextShape = stack[nextIdx];
            let origId = nextShape.getAttribute('data-ds-orig-id');
            if (!origId) {
                origId = this._assignIdAtPath(this._getNodePath(nextShape), nextShape.nodeName.toLowerCase());
            }
            if (!origId) return;
            this._setSelection([origId]);
            this._renderLayersTree();
            this._renderBreadcrumb();
            this._renderInspector();
            this._syncOverlays();
            if (stack.length > 1) {
                this._showToast('Layer ' + (nextIdx + 1) + ' of ' + stack.length + ': ' + origId);
            } else {
                this._showToast('Selected: ' + origId);
            }
        },

        _getNodePath: function (targetNode) {
            if (!targetNode) return '';
            const stamped = targetNode.getAttribute('data-ds-src-path');
            if (stamped !== null && stamped !== undefined) return stamped;
            return '';
        },

        _resolveNodeAtSrcPath: function (svgRoot, srcPath) {
            if (!svgRoot || !srcPath) return null;
            const parts = String(srcPath).split('.');
            let cur = svgRoot;
            for (let p = 0; p < parts.length; p++) {
                const wantIdx = parseInt(parts[p], 10);
                if (!isFinite(wantIdx) || wantIdx < 0) return null;
                const kids = cur.children || [];
                let seen = 0;
                let found = null;
                for (let k = 0; k < kids.length; k++) {
                    const ch = kids[k];
                    const tag = ch.nodeName ? ch.nodeName.toLowerCase() : '';
                    if (tag === 'metadata' || ch.getAttribute('data-ds-runtime') === '1') continue;
                    if (seen === wantIdx) {
                        found = ch;
                        break;
                    }
                    seen += 1;
                }
                if (!found) return null;
                cur = found;
            }
            return cur;
        },

        _assignIdAtPath: function (srcPath, tagHint) {
            if (!srcPath) return null;
            const parsed = parseSvgDoc(this._cleanMarkup);
            if (!parsed) return null;
            const target = this._resolveNodeAtSrcPath(parsed.svg, srcPath);
            if (!target) return null;
            if (tagHint && target.nodeName.toLowerCase() !== tagHint) return null;

            const existingId = target.getAttribute('id');
            if (existingId) return existingId;

            const all = parsed.svg.querySelectorAll('[id]');
            const used = {};
            for (let i = 0; i < all.length; i++) {
                const id = all[i].getAttribute('id');
                if (id) used[id] = true;
            }
            let n = 1;
            const prefix = (tagHint || 'shape') + '-';
            while (used[prefix + n]) n += 1;
            const newId = prefix + n;
            this._pushUndo();
            target.setAttribute('id', newId);
            this._cleanMarkup = serializeSvgDoc(parsed.svg);
            this._mountPreviewSvg();
            return newId;
        },

        _updateHoverBox: function (shape) {
            if (!this._hoverBox || !this._previewCard) return;
            if (!shape || shape.getAttribute('data-ds-orig-id') === this._selectedOrigId) {
                this._hoverBox.hidden = true;
                return;
            }
            const cardRect = this._previewCard.getBoundingClientRect();
            const r = shape.getBoundingClientRect();
            if (!r || (r.width === 0 && r.height === 0)) {
                this._hoverBox.hidden = true;
                return;
            }
            this._hoverBox.hidden = false;
            this._hoverBox.style.left = (r.left - cardRect.left) + 'px';
            this._hoverBox.style.top = (r.top - cardRect.top) + 'px';
            this._hoverBox.style.width = Math.max(4, r.width) + 'px';
            this._hoverBox.style.height = Math.max(4, r.height) + 'px';
        },

        _syncOverlays: function () {
            if (!this._selectBox || !this._pivotHandle || !this._previewCard) return;
            this._syncStudioSvgFrameSize();
            this._syncClickZoneOverlays();
            this._syncPathHandles();
            if ((this._draft && !this._draft.zone) || this._drawZoneMode || this._drawPathMode || this._boxSelectMode) {
                this._selectBox.hidden = true;
                this._pivotHandle.hidden = true;
                if (this._multiBoxesLayer) this._multiBoxesLayer.textContent = '';
                return;
            }
            const cardRect = this._previewCard.getBoundingClientRect();
            const topIds = this._getTopLevelSelectedIds();

            if (this._multiBoxesLayer) {
                this._multiBoxesLayer.textContent = '';
                if (topIds.length >= 2) {
                    topIds.forEach((sid) => {
                        const sNode = (this._runtimeCtx && this._runtimeCtx.idMap) ? this._runtimeCtx.idMap[sid] : null;
                        if (!sNode) return;
                        const sr = sNode.getBoundingClientRect();
                        if (!sr || (sr.width === 0 && sr.height === 0)) return;
                        const mb = el('div', 'svg-studio-multi-box');
                        mb.style.left = (sr.left - cardRect.left - 1) + 'px';
                        mb.style.top = (sr.top - cardRect.top - 1) + 'px';
                        mb.style.width = Math.max(4, sr.width + 2) + 'px';
                        mb.style.height = Math.max(4, sr.height + 2) + 'px';
                        this._multiBoxesLayer.appendChild(mb);
                    });
                }
            }

            if (topIds.length >= 2) {
                const uRect = this._getUnionScreenRect(topIds);
                if (uRect) {
                    this._selectBox.hidden = false;
                    this._selectBox.style.left = (uRect.left - cardRect.left - 2) + 'px';
                    this._selectBox.style.top = (uRect.top - cardRect.top - 2) + 'px';
                    this._selectBox.style.width = Math.max(6, uRect.width + 4) + 'px';
                    this._selectBox.style.height = Math.max(6, uRect.height + 4) + 'px';
                    if (this._centerCrosshair) this._centerCrosshair.hidden = !!this._testTapMode;
                    (this._resizeHandles || []).forEach((rh) => {
                        rh.hidden = !!this._testTapMode;
                    });
                } else {
                    this._selectBox.hidden = true;
                }
                this._pivotHandle.hidden = true;
                return;
            }

            if (this._centerCrosshair) this._centerCrosshair.hidden = true;

            if (this._isBackgroundSelected()) {
                const svgEl = this._runtimeCtx && this._runtimeCtx.svgEl;
                const r = this._getViewBoxScreenRect(svgEl);
                if (r && (r.width > 0 || r.height > 0)) {
                    this._selectBox.hidden = false;
                    this._selectBox.style.left = (r.left - cardRect.left) + 'px';
                    this._selectBox.style.top = (r.top - cardRect.top) + 'px';
                    this._selectBox.style.width = r.width + 'px';
                    this._selectBox.style.height = r.height + 'px';
                    (this._resizeHandles || []).forEach((rh) => {
                        rh.hidden = !!this._testTapMode;
                    });
                } else {
                    this._selectBox.hidden = true;
                }
                this._pivotHandle.hidden = true;
                return;
            }

            const elNode = (this._selectedOrigId && this._runtimeCtx && this._runtimeCtx.idMap)
                ? this._runtimeCtx.idMap[this._selectedOrigId]
                : null;
            if (!elNode) {
                this._selectBox.hidden = true;
                this._pivotHandle.hidden = true;
                return;
            }
            const r = elNode.getBoundingClientRect();
            if (r && (r.width > 0 || r.height > 0)) {
                this._selectBox.hidden = false;
                this._selectBox.style.left = (r.left - cardRect.left - 2) + 'px';
                this._selectBox.style.top = (r.top - cardRect.top - 2) + 'px';
                this._selectBox.style.width = Math.max(6, r.width + 4) + 'px';
                this._selectBox.style.height = Math.max(6, r.height + 4) + 'px';
                (this._resizeHandles || []).forEach((rh) => {
                    rh.hidden = !!this._testTapMode;
                });
            } else {
                this._selectBox.hidden = true;
            }

            const rotBeh = this._partScope(this._selectedOrigId).behaviors.find(
                (b) => b.target === this._selectedOrigId && (b.type === 'rotate' || b.type === 'spin')
            );
            if (!rotBeh || !this._runtimeCtx || !this._runtimeCtx.svgEl) {
                this._pivotHandle.hidden = true;
                return;
            }
            const svgEl = this._runtimeCtx.svgEl;
            const ctm = svgEl.getScreenCTM();
            if (!ctm) {
                this._pivotHandle.hidden = true;
                return;
            }
            let px;
            let py;
            if (Array.isArray(rotBeh.pivot) && isFinite(Number(rotBeh.pivot[0])) && isFinite(Number(rotBeh.pivot[1]))) {
                px = Number(rotBeh.pivot[0]);
                py = Number(rotBeh.pivot[1]);
            } else {
                const box = elNode.getBBox();
                px = box.x + box.width / 2;
                py = box.y + box.height / 2;
            }
            const pt = svgEl.createSVGPoint();
            pt.x = px;
            pt.y = py;
            const screenPt = pt.matrixTransform(ctm);
            this._pivotHandle.hidden = false;
            this._pivotHandle.style.left = (screenPt.x - cardRect.left) + 'px';
            this._pivotHandle.style.top = (screenPt.y - cardRect.top) + 'px';
        },

        _syncClickZoneOverlays: function () {
            if (!this._hitZonesLayer || !this._previewCard) return;
            this._hitZonesLayer.textContent = '';
            if (!this._showClickZones || !this._runtimeCtx || !this._runtimeCtx.svgEl) return;

            const cardRect = this._previewCard.getBoundingClientRect();
            const actLabels = {};
            ((this._blueprint && this._blueprint.actions) || []).forEach((a) => {
                if (a && a.id) actLabels[a.id] = a.label || a.id;
            });
            const actionTargets = {};
            ((this._blueprint && this._blueprint.behaviors) || []).forEach((b) => {
                if (b && b.type === 'action' && b.target) {
                    actionTargets[b.target] = actLabels[b.action] || b.action || 'Tap';
                }
            });

            const allNodes = this._runtimeCtx.svgEl.querySelectorAll('*');
            for (let i = 0; i < allNodes.length; i++) {
                const n = allNodes[i];
                if (n.getAttribute('data-ds-runtime') === '1') {
                    const isSliderHit = !!(n.getAttribute('data-ds-slider-idx') || (n.closest && n.closest('[data-ds-slider-idx]')));
                    n.style.pointerEvents = (this._testTapMode && isSliderHit) ? '' : 'none';
                    continue;
                }
                const origId = n.getAttribute('data-ds-orig-id') || '';
                const srcPath = n.getAttribute('data-ds-src-path') || '';
                const isExplicitZone = n.getAttribute('data-ds-hit-zone') === '1' || (origId && actionTargets[origId]);
                if (!isExplicitZone && !this._isTransparentHitElement(n)) continue;
                if ((origId && this._studioHiddenKeys.has(origId)) || (srcPath && this._studioHiddenKeys.has(srcPath))) continue;
                if (n.style && n.style.display === 'none') continue;

                const r = n.getBoundingClientRect();
                if (!r || r.width < 2 || r.height < 2) continue;
                const label = actionTargets[origId] || origId || 'Click Zone';
                const box = el('div', 'svg-studio-hitzone-box');
                box.style.left = (r.left - cardRect.left) + 'px';
                box.style.top = (r.top - cardRect.top) + 'px';
                box.style.width = r.width + 'px';
                box.style.height = r.height + 'px';
                box.title = label;
                if (r.width >= 68 && r.height >= 26) {
                    box.appendChild(el('span', 'svg-studio-hitzone-tag', label));
                } else {
                    const dot = el('span', 'svg-studio-hitzone-dot');
                    dot.title = label;
                    box.appendChild(dot);
                }
                this._hitZonesLayer.appendChild(box);
            }

            const guideSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            guideSvg.setAttribute('class', 'svg-studio-track-svg');
            guideSvg.setAttribute('width', '100%');
            guideSvg.setAttribute('height', '100%');
            const seenTracks = {};
            const appendTrack = (node) => {
                if (!node || typeof node.getTotalLength !== 'function' || !node.ownerSVGElement) return;
                let len = 0;
                try { len = node.getTotalLength(); } catch (err) { return; }
                if (!len || !isFinite(len)) return;
                const ctm = node.getScreenCTM();
                const root = node.ownerSVGElement;
                if (!ctm || !root.createSVGPoint) return;
                const steps = Math.max(16, Math.min(120, Math.ceil(len / 6)));
                let d = '';
                for (let s = 0; s <= steps; s++) {
                    const p = node.getPointAtLength(len * (s / steps));
                    const sp = root.createSVGPoint();
                    sp.x = p.x;
                    sp.y = p.y;
                    const scr = sp.matrixTransform(ctm);
                    d += (s ? 'L' : 'M') + (scr.x - cardRect.left).toFixed(1) + ' ' + (scr.y - cardRect.top).toFixed(1) + ' ';
                }
                const guide = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                guide.setAttribute('class', 'svg-studio-track-guide');
                guide.setAttribute('d', d);
                guideSvg.appendChild(guide);
            };
            const scopes = [this._blueprint].concat((this._blueprint && this._blueprint.repeaters) || []);
            scopes.forEach((scope) => {
                ((scope && scope.behaviors) || []).forEach((b) => {
                    if (!b || b.type !== 'slider' || !b.target || seenTracks[b.target]) return;
                    seenTracks[b.target] = true;
                    const matches = this._runtimeCtx.svgEl.querySelectorAll('[data-ds-orig-id="' + CSS.escape(b.target) + '"]');
                    if (matches.length) {
                        for (let m = 0; m < matches.length; m++) appendTrack(matches[m]);
                    } else if (this._runtimeCtx.idMap && this._runtimeCtx.idMap[b.target]) {
                        appendTrack(this._runtimeCtx.idMap[b.target]);
                    }
                });
            });
            if (guideSvg.childNodes.length) this._hitZonesLayer.appendChild(guideSvg);
        },

        _bindPivotDrag: function () {
            if (!this._pivotHandle) return;
            this._pivotHandle.addEventListener('mousedown', (e) => {
                if (!this._selectedOrigId || !this._runtimeCtx || !this._runtimeCtx.svgEl) return;
                e.preventDefault();
                e.stopPropagation();
                const rotBeh = this._partScope(this._selectedOrigId).behaviors.find(
                    (b) => b.target === this._selectedOrigId && (b.type === 'rotate' || b.type === 'spin')
                );
                if (!rotBeh) return;
                this._pushUndo();
                const svgEl = this._runtimeCtx.svgEl;
                const onMove = (me) => {
                    const ctm = svgEl.getScreenCTM();
                    if (!ctm) return;
                    const pt = svgEl.createSVGPoint();
                    pt.x = me.clientX;
                    pt.y = me.clientY;
                    const svgPt = pt.matrixTransform(ctm.inverse());
                    rotBeh.pivot = [Math.round(svgPt.x * 10) / 10, Math.round(svgPt.y * 10) / 10];
                    if (this._runtimeCtx.behaviorCache) this._runtimeCtx.behaviorCache = {};
                    this._refreshPreviewRuntime();
                    this._syncOverlays();
                };
                const onUp = () => {
                    document.removeEventListener('mousemove', onMove);
                    document.removeEventListener('mouseup', onUp);
                    this._renderInspector();
                };
                document.addEventListener('mousemove', onMove);
                document.addEventListener('mouseup', onUp);
            });
        },

        _renderLayersTree: function () {
            if (!this._layersListEl) return;
            this._layersListEl.textContent = '';
            if (!this._runtimeCtx || !this._runtimeCtx.svgEl) return;

            const riggedMap = {};
            const behTitleMap = {};
            BEHAVIOR_CATALOG.forEach((c) => { behTitleMap[c.type] = c.title; });
            this._blueprint.behaviors.concat(...this._blueprint.repeaters.map(r => r.behaviors)).forEach((b) => {
                if (!b.target) return;
                if (!riggedMap[b.target]) riggedMap[b.target] = [];
                riggedMap[b.target].push(behTitleMap[b.type] || b.type);
            });

            const frameRow = el('div', 'svg-studio-layer-item is-background-frame' +
                (this._isBackgroundSelected() ? ' is-selected' : ''));
            frameRow.style.paddingLeft = '8px';
            frameRow.appendChild(el('i', 'ph-bold ph-bounding-box'));
            frameRow.appendChild(el('span', 'svg-studio-layer-name', 'Background Frame'));
            frameRow.dataset.editorTooltip = 'smartsvg.backgroundFrame';
            frameRow.onclick = () => {
                if (this._draft) return;
                this._selectBackgroundFrame();
            };
            frameRow.tabIndex = 0;
            frameRow.onkeydown = (e) => {
                if (e.target === frameRow && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    frameRow.click();
                }
            };
            this._layersListEl.appendChild(frameRow);

            const walk = (node, depth) => {
                const children = node.children || [];
                for (let i = 0; i < children.length; i++) {
                    const ch = children[i];
                    if (ch.getAttribute && ch.getAttribute('data-ds-runtime') === '1') continue;
                    if (ch.hasAttribute('data-ds-item')) {
                        if (ch._dsContext && ch._dsContext.number === 1) walk(ch, depth);
                        continue;
                    }
                    const tag = ch.nodeName.toLowerCase();
                    if (tag === 'defs' || tag === 'metadata' || tag === 'style' || tag === 'title' || tag === 'desc') continue;
                    if (!SHAPE_TAGS[tag]) continue;
                    const origId = ch.getAttribute('data-ds-orig-id') || '';
                    const srcPath = this._getNodePath(ch);
                    const peekKey = origId || srcPath;
                    const isPrimary = !!(origId && origId === this._selectedOrigId);
                    const isMulti = !!(origId && (this._selectedOrigIds || []).indexOf(origId) !== -1);
                    const isHiddenPeek = !!(peekKey && this._studioHiddenKeys.has(peekKey));

                    const row = el('div', 'svg-studio-layer-item' +
                        (isPrimary ? ' is-selected' : '') +
                        (!isPrimary && isMulti ? ' is-multi-selected' : '') +
                        (isHiddenPeek ? ' is-hidden-peek' : ''));
                    row.style.paddingLeft = (8 + depth * 14) + 'px';
                    if (origId) row.dataset.origId = origId;

                    const iconName = tag === 'g' ? 'ph-folders' : (tag === 'text' ? 'ph-text-t' : 'ph-polygon');
                    row.appendChild(el('i', 'ph-bold ' + iconName));
                    const nameEl = el('span', 'svg-studio-layer-name', origId ? this._partLabel(origId, ch) : friendlyTagLabel(ch));
                    row.appendChild(nameEl);
                    if (this._blueprint.repeaters.some(r => r.templateId === origId)) row.appendChild(el('span', 'text-xs', 'Repeater'));
                    const isCssAnimated = typeof SmartSvgWidget !== 'undefined' && typeof SmartSvgWidget._getAnimatedNodes === 'function' && SmartSvgWidget._getAnimatedNodes(ch).length > 0;
                    if (isCssAnimated) {
                        const animBadge = el('span', 'svg-studio-layer-anim-badge');
                        animBadge.title = 'CSS animation detected — select and choose "Scrub Animation (0-100%)" to scrub manually';
                        animBadge.appendChild(el('i', 'ph-bold ph-film-strip'));
                        row.appendChild(animBadge);
                    }
                    const behNames = origId ? riggedMap[origId] : null;
                    if (behNames && behNames.length === 1) {
                        const dot = el('span', 'svg-studio-rig-dot');
                        dot.title = 'Dynamic: ' + behNames[0];
                        row.appendChild(dot);
                    } else if (behNames && behNames.length > 1) {
                        const cnt = el('span', 'svg-studio-rig-count', String(behNames.length));
                        cnt.title = 'Dynamic (' + behNames.length + '): ' + behNames.join(', ');
                        row.appendChild(cnt);
                    }
                    const layerActs = el('span', 'svg-studio-layer-actions');
                    const btnEdit = el('button', 'svg-studio-layer-edit');
                    btnEdit.type = 'button';
                    btnEdit.title = 'Edit label';
                    btnEdit.dataset.editorTooltip = 'smartsvg.editLabel';
                    btnEdit.appendChild(el('i', 'ph-bold ph-pencil-simple'));
                    btnEdit.onclick = (e) => {
                        e.stopPropagation();
                        this._beginLayerNameEdit(row, nameEl, origId, srcPath, tag);
                    };
                    const btnPeek = el('button', 'svg-studio-layer-eye');
                    btnPeek.type = 'button';
                    btnPeek.title = isHiddenPeek ? 'Show layer in preview' : 'Temporarily hide layer in preview (eye peek)';
                    btnPeek.appendChild(el('i', 'ph-bold ' + (isHiddenPeek ? 'ph-eye-slash' : 'ph-eye')));
                    btnPeek.onclick = (e) => {
                        e.stopPropagation();
                        if (this._draft || this._colorDraft) return;
                        const nextKey = origId || srcPath;
                        if (this._studioHiddenKeys.has(nextKey)) {
                            this._studioHiddenKeys.delete(nextKey);
                        } else {
                            this._studioHiddenKeys.add(nextKey);
                        }
                        this._applyStudioVisualHelpers();
                        this._renderLayersTree();
                        this._syncOverlays();
                    };
                    const btnDelLayer = el('button', 'svg-studio-layer-del');
                    btnDelLayer.type = 'button';
                    btnDelLayer.title = 'Delete layer';
                    btnDelLayer.appendChild(el('i', 'ph-bold ph-trash'));
                    btnDelLayer.onclick = (e) => {
                        e.stopPropagation();
                        if (this._draft || this._colorDraft) return;
                        this._deleteElement(origId, srcPath);
                    };
                    layerActs.appendChild(btnEdit);
                    layerActs.appendChild(btnPeek);
                    layerActs.appendChild(btnDelLayer);
                    row.appendChild(layerActs);
                    row.onclick = (e) => {
                        if (this._draft) return;
                        if (e.target && e.target.closest && e.target.closest('.svg-studio-layer-name-input')) return;
                        let idToSel = origId;
                        if (!idToSel) {
                            idToSel = this._assignIdAtPath(srcPath, tag);
                        }
                        if (e.shiftKey || e.ctrlKey || e.metaKey) {
                            this._toggleSelectionId(idToSel);
                        } else {
                            this._setSelection(idToSel ? [idToSel] : []);
                        }
                        this._renderLayersTree();
                        this._renderBreadcrumb();
                        this._renderInspector();
                        this._syncOverlays();
                    };
                    row.tabIndex = 0;
                    row.onfocus = row.onmouseenter = () => this._updateHoverBox(ch);
                    row.onblur = row.onmouseleave = () => this._updateHoverBox(null);
                    row.onkeydown = e => {
                        if (e.target === row && (e.key === 'Enter' || e.key === ' ')) {
                            e.preventDefault();
                            row.click();
                        }
                    };
                    this._layersListEl.appendChild(row);
                    if (tag === 'g') walk(ch, depth + 1);
                }
            };
            walk(this._runtimeCtx.svgEl, 0);
            if (this._layersListEl.childElementCount <= 1) {
                this._layersListEl.appendChild(el('p', 'svg-studio-note', 'This canvas is empty. Use Add to Canvas, or open Library to load a drawing.'));
            }
            if (this._btnGroupLayers) {
                const groupIds = (this._selectedOrigIds || []).filter((id) => id !== BACKGROUND_FRAME_ID);
                this._btnGroupLayers.hidden = groupIds.length < 2;
            }
            if (this._btnShowAllLayers) {
                this._btnShowAllLayers.hidden = !this._studioHiddenKeys || this._studioHiddenKeys.size === 0;
            }
        },

        _renderBreadcrumb: function () {
            if (!this._breadcrumbEl) return;
            this._breadcrumbEl.textContent = '';
            const trail = el('div', 'svg-studio-crumb-trail');
            const rootBtn = el('button', 'svg-studio-crumb-btn', 'SVG Root');
            rootBtn.type = 'button';
            rootBtn.onclick = () => {
                this._setSelection([]);
                this._renderLayersTree();
                this._renderBreadcrumb();
                this._renderInspector();
                this._syncOverlays();
            };
            trail.appendChild(rootBtn);

            if (this._isBackgroundSelected()) {
                trail.appendChild(el('span', 'opacity-40', '>'));
                const frameBtn = el('button', 'svg-studio-crumb-btn is-current', 'Background Frame');
                frameBtn.type = 'button';
                frameBtn.onclick = () => this._selectBackgroundFrame();
                trail.appendChild(frameBtn);
            } else if (this._selectedOrigId && this._runtimeCtx && this._runtimeCtx.idMap) {
                const target = this._runtimeCtx.idMap[this._selectedOrigId];
                if (target) {
                    const chain = [];
                    let cur = target;
                    while (cur && cur !== this._runtimeCtx.svgEl) {
                        chain.unshift(cur);
                        cur = cur.parentNode;
                    }
                    chain.forEach((node, idx) => {
                        trail.appendChild(el('span', 'opacity-40', '>'));
                        const origId = node.getAttribute('data-ds-orig-id');
                        const btn = el('button', 'svg-studio-crumb-btn' + (idx === chain.length - 1 ? ' is-current' : ''), origId ? this._partLabel(origId, node) : node.nodeName.toLowerCase());
                        btn.type = 'button';
                        btn.onclick = () => {
                            let idToSel = origId;
                            if (!idToSel) {
                                idToSel = this._assignIdAtPath(this._getNodePath(node), node.nodeName.toLowerCase());
                            }
                            this._setSelection(idToSel ? [idToSel] : []);
                            this._renderLayersTree();
                            this._renderBreadcrumb();
                            this._renderInspector();
                            this._syncOverlays();
                        };
                        trail.appendChild(btn);
                    });
                }
            }
            this._breadcrumbEl.appendChild(trail);
            this._breadcrumbEl.appendChild(el('span', 'svg-studio-breadcrumb-hint', 'Middle-click or Alt+Click to select behind'));
        },

        _makeControlGroup: function (opts) {
            const o = opts || {};
            const stored = (o.key && this._sectionCollapsed) ? this._sectionCollapsed[o.key] : undefined;
            const isCollapsed = o.collapsible !== false
                ? (stored !== undefined ? !!stored : !!o.defaultCollapsed)
                : false;

            const grp = el('div', 'control-group' +
                (isCollapsed ? ' collapsed' : '') +
                (o.isBehavior ? ' is-behavior' : ''));
            const titleEl = el('div', 'section-title');
            if (o.icon) titleEl.appendChild(el('i', 'ph-bold ' + o.icon));
            titleEl.appendChild(el('span', '', o.title || 'Section'));
            if (o.metaText) {
                titleEl.appendChild(el('span', 'svg-studio-section-meta', o.metaText));
            }
            if (o.rightActions) {
                o.rightActions.classList.add('svg-studio-section-title-acts');
                titleEl.appendChild(o.rightActions);
            }
            if (o.collapsible !== false) {
                const chev = el('i', 'ph-bold ph-caret-down chevron');
                titleEl.appendChild(chev);
                titleEl.tabIndex = 0;
                titleEl.setAttribute('aria-expanded', String(!isCollapsed));
                titleEl.onkeydown = e => {
                    if (e.target === titleEl && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault();
                        titleEl.click();
                    }
                };
                titleEl.onclick = (e) => {
                    if (e.target.closest('button, input, select, .ds-select-wrapper')) return;
                    const next = !grp.classList.contains('collapsed');
                    grp.classList.toggle('collapsed', next);
                    titleEl.setAttribute('aria-expanded', String(!next));
                    if (o.key) {
                        if (!this._sectionCollapsed) this._sectionCollapsed = {};
                        this._sectionCollapsed[o.key] = next;
                    }
                };
            }
            const content = el('div', 'group-content');
            grp.appendChild(titleEl);
            grp.appendChild(content);
            return { group: grp, content: content, titleEl: titleEl };
        },

        _partScope: function (id) {
            const ctx = this._runtimeCtx;
            const node = ctx && ctx.idMap && ctx.idMap[id];
            const wrapper = node && node.closest('[data-ds-item]');
            const key = wrapper && wrapper.getAttribute('data-ds-item').split(':')[0];
            return (this._blueprint.repeaters || []).find(r => r.id === key) || this._blueprint;
        },

        _designControls: function (id, host) {
            const doc = parseSvgDoc(this._cleanMarkup);
            const node = doc && doc.doc.getElementById(id);
            if (!node || !['rect', 'circle', 'ellipse', 'path', 'line', 'polygon', 'polyline', 'g', 'text'].includes(node.localName)) return;
            const roles = ['Custom', 'Panel', 'Inset', 'Divider', 'Button', 'Active Button', 'Inactive Button', 'Icon'];
            const props = {
                Panel: { fill: 'panel-bg', 'fill-opacity': 'panel-opacity', stroke: 'panel-border', 'stroke-width': 'panel-border-width', 'stroke-opacity': 'panel-border-opacity', rx: 'panel-radius' },
                Inset: { fill: 'inset-bg', 'fill-opacity': 'inset-opacity', rx: 'inset-radius' },
                Divider: { stroke: 'divider-color', 'stroke-opacity': 'divider-opacity', 'stroke-width': 'divider-width' },
                Icon: { 'stroke-width': 'icon-stroke-width', 'stroke-linecap': 'icon-linecap', 'stroke-linejoin': 'icon-linejoin' }
            };
            for (const role of roles.slice(4, 7)) {
                const state = role === 'Button' ? '' : role.split(' ')[0].toLowerCase() + '-';
                props[role] = node.localName === 'text' ? { fill: role === 'Active Button' ? 'button-active-text' : 'button-text' } :
                    { fill: 'button-' + state + 'bg', stroke: 'button-border', 'stroke-width': 'button-border-width', 'stroke-opacity': 'button-border-opacity', rx: 'button-radius' };
            }
            const linked = attr => /^var\(--ds-(panel|inset|divider|button|icon)-/.test(node.getAttribute(attr) || '');
            // Shared border tokens cannot distinguish an inset from a panel
            // or an active button from a normal button. Prefer the fill.
            const uses = (attr, token) => token && (node.getAttribute(attr) || '').startsWith('var(--ds-' + token + ',');
            const role = node.getAttribute('data-design-role') ||
                roles.find(k => props[k] && uses('fill', props[k].fill)) ||
                roles.find(k => Object.entries(props[k] || {}).some(([attr, token]) => uses(attr, token))) || 'Custom';
            const linkedAttrs = Object.keys(props[role] || {});
            if (role === 'Inset') {
                for (const attr of ['stroke', 'stroke-width', 'stroke-opacity']) {
                    if (linked(attr)) linkedAttrs.push(attr);
                }
            }
            const commit = () => {
                this._pushUndo();
                this._cleanMarkup = serializeSvgDoc(doc.svg);
                this._renderAll();
            };
            const detach = attr => {
                if (attr === 'rx') {
                    node.style.removeProperty('rx');
                    node.style.removeProperty('ry');
                } else if (linked(attr)) {
                    const old = node.getAttribute(attr);
                    node.setAttribute(attr, old.slice(old.indexOf(',') + 1, -1).trim());
                }
            };
            host.appendChild(this._labeledField('Design Role', this._makeSelect(roles.map(value => ({ value, text: value })), role, next => {
                linkedAttrs.forEach(detach);
                node.setAttribute('data-design-role', next);
                Object.entries(props[next] || {}).forEach(([attr, token]) => {
                    if (attr === 'rx') {
                        if (node.localName !== 'rect') return;
                        const radius = parseFloat(node.getAttribute('rx')) || 12;
                        node.style.setProperty('rx', 'var(--ds-' + token + ', ' + radius + 'px)');
                        node.style.setProperty('ry', 'var(--ds-' + token + '-y, ' + radius + 'px)');
                        return;
                    }
                    const spec = SvgDesign.specs.find(s => s.name === token);
                    const original = node.style.getPropertyValue(attr) || node.getAttribute(attr);
                    const fallback = spec.type === 'color' ? BaseWidget.resolveCssColor(spec.fallback) :
                        token.endsWith('opacity') ? spec.fallback / 100 : spec.fallback;
                    node.style.removeProperty(attr);
                    node.setAttribute(attr, 'var(--ds-' + token + ', ' + (original || fallback) + ')');
                });
                commit();
            })));
            host.lastElementChild.dataset.editorTooltip = 'smartsvg.role';
            linkedAttrs.forEach(attr => {
                if (attr === 'rx' ? !node.style.getPropertyValue('rx').includes('--ds-') : !linked(attr)) return;
                const current = node.getAttribute(attr) || '';
                const value = attr === 'rx' ? current || 12 : current.slice(current.indexOf(',') + 1, -1).trim();
                const inp = this._makeInput('text', '');
                inp.placeholder = 'Inherited (' + value + ')';
                inp.onchange = () => {
                    if (!inp.value.trim() || /url\s*\(/i.test(inp.value)) return;
                    detach(attr);
                    node.setAttribute(attr, inp.value.trim());
                    commit();
                };
                host.appendChild(this._labeledField('Override ' + (attr === 'rx' ? 'radius' : attr.replace(/-/g, ' ')), inp));
                host.lastElementChild.dataset.editorTooltip = 'smartsvg.role';
            });
        },

        _makeRepeating: function (id) {
            const bp = cloneJson(this._blueprint);
            const doc = parseSvgDoc(this._cleanMarkup);
            const node = doc.doc.getElementById(id);
            if (!node) return;
            const ids = new Set([id, ...Array.from(node.querySelectorAll('[id]'), n => n.id)]);
            if ((bp.repeaters || []).some(r => ids.has(r.templateId))) return this._showToast('This group already contains a repeater. Select a separate group outside existing lists.');
            let step = 50;
            try { step = Math.ceil(this._runtimeCtx.idMap[id].getBBox().height) + 8; } catch (_) {}
            const r = { id: 'list' + SvgRows.id(), templateId: id, section: 'Items', itemLabel: 'Item', addLabel: 'Add Item',
                min: 1, max: 3, defaultCount: 1, layout: 'vertical', stepX: 0, stepY: step, columns: 1,
                inputs: [], colors: [], actions: [], previewItems: [], behaviors: bp.behaviors.filter(b => ids.has(b.target)) };
            bp.behaviors = bp.behaviors.filter(b => !ids.has(b.target));
            const inputRefs = defs => new Set(defs.flatMap(b => [b.input, b.prefixInput, b.suffixInput, b.minInput, b.maxInput, b.targetInput]).filter(Boolean));
            const used = new Set(r.behaviors.map(b => b.action));
            r.actions = bp.actions.filter(a => used.has(a.id));
            const other = bp.behaviors.concat(...(bp.repeaters || []).map(x => x.behaviors));
            bp.actions = bp.actions.filter(a => !used.has(a.id) || bp.behaviors.some(b => b.action === a.id));
            const shared = inputRefs(other.concat(bp.actions, ...(bp.repeaters || []).map(x => x.actions)));
            const local = inputRefs(r.behaviors.concat(r.actions));
            r.inputs = bp.inputs.filter(i => local.has(i.id) && !shared.has(i.id) && !shared.has('global.' + i.id));
            bp.inputs = bp.inputs.filter(i => !r.inputs.includes(i));
            const title = r.inputs.find(i => i.type === 'text');
            if (title) r.titleField = title.id;
            bp.repeaters = (bp.repeaters || []).concat(r);
            this._saveRepeaters(bp);
            if ([...local].some(k => shared.has(k))) this._showToast('Shared fields stay global. Use Create Field on a behavior to give each item its own field.');
        },

        _saveRepeaters: function (bp) {
            try {
                const normalized = SmartSvgWidget.normalizeBlueprint(bp);
                SvgRows.validate(normalized, parseSvgDoc(this._cleanMarkup).svg);
                this._pushUndo();
                this._blueprint = normalized;
                this._resetPreviewValues(true);
                this._pendingBindingPrune = true;
                this._renderAll();
            } catch (e) { this._showToast(e.message); }
        },

        _repeaterCard: function (r) {
            const group = this._makeControlGroup({ key: 'repeat-' + r.id, title: 'Repeater Settings', icon: 'ph-list-bullets', collapsible: true });
            const host = group.content;
            const bp = cloneJson(this._blueprint);
            const draft = bp.repeaters.find(item => item.id === r.id);
            const input = (target, key, title, type = 'text', mount = host) => {
                const field = this._makeInput(type, target[key], value => {
                    target[key] = type === 'number' ? Number(value) : value;
                });
                const tip = ['section', 'itemLabel', 'addLabel'].includes(key) ? 'repeatNames' :
                    ['stepX', 'stepY', 'columns'].includes(key) ? 'repeatLayout' :
                    ['min', 'max', 'defaultCount'].includes(key) && target === draft ? 'repeatCount' : 'repeatFields';
                const control = this._labeledField(title, field);
                control.dataset.editorTooltip = 'smartsvg.' + (draft.previewItems.includes(target) ? 'repeatPreview' : tip);
                mount.appendChild(control);
            };
            const pick = (target, key, title, values, mount = host, after) => {
                const options = values.map(value => ({ value, text: value || 'None' }));
                const control = this._labeledField(title, this._makeSelect(options, target[key] || '', value => {
                    target[key] = value;
                    if (typeof after === 'function') after(value);
                }));
                control.dataset.editorTooltip = 'smartsvg.' + ({ layout:'repeatLayout', titleField:'repeatTitle', visibilityField:'repeatVisible' }[key] || 'repeatFields');
                mount.appendChild(control);
            };
            const button = (text, fn, mount = host) => {
                const b = el('button', 'btn-tool w-full justify-center', text);
                b.type = 'button';
                b.onclick = fn;
                b.dataset.editorTooltip = 'smartsvg.' + (text === 'Remove Repeater' ? 'repeatRemove' : text === 'Apply Repeater Settings' ? 'repeatApply' : 'repeatFields');
                mount.appendChild(b);
            };
            const node = this._runtimeCtx.idMap[r.templateId];
            if (node && node.closest('[data-ds-item]') && node.getCTM()) {
                const svg = this._runtimeCtx.svgEl;
                const view = svg.viewBox.baseVal;
                const box = node.getBBox();
                const row = node.closest('[data-ds-item]');
                const parent = row.parentNode;
                const matrix = svg.getScreenCTM().inverse().multiply(parent.getScreenCTM());
                const local = parent.getScreenCTM().inverse().multiply(node.getScreenCTM());
                const corners = [[0,0],[1,0],[0,1],[1,1]];
                const spills = Array.from({length: r.max}, (_, i) => i).some(i => {
                    const m = matrix.translate((i % r.columns) * r.stepX, Math.floor(i / r.columns) * r.stepY).multiply(local);
                    return corners.some(([x,y]) => {
                        const pt = svg.createSVGPoint();
                        pt.x = box.x + x * box.width;
                        pt.y = box.y + y * box.height;
                        const p = pt.matrixTransform(m);
                        return p.x < view.x || p.y < view.y || p.x > view.x + view.width || p.y > view.y + view.height;
                    });
                });
                if (spills) host.appendChild(el('p', 'text-danger text-xs', 'The reserved items extend outside the drawing. Reduce the count or spacing.'));
            }
            input(draft, 'section', 'Section Name');
            input(draft, 'itemLabel', 'Item Name');
            input(draft, 'addLabel', 'Add Button');
            pick(draft, 'titleField', 'Card Title', ['', ...r.inputs.map(i => i.id)]);
            pick(draft, 'visibilityField', 'Visible When', ['', ...r.inputs.filter(i => i.type === 'boolean').map(i => i.id)]);
            let syncLayout = function () {};
            pick(draft, 'layout', 'Layout', ['vertical', 'horizontal', 'grid'], host, () => syncLayout());
            const sizing = this._makeSelect(SvgRows.sizeOptions, SvgRows.sizing(draft), value => {
                draft.sizing = value;
                countLabel.textContent = value === 'fixed' ? 'Maximum' : 'Base Slots';
            });
            const sizingField = this._labeledField('List Sizing', sizing);
            sizingField.dataset.editorTooltip = 'smartsvg.repeatSizing';
            host.appendChild(sizingField);
            let countLabel;
            const grid = el('div', 'svg-studio-grid-2');
            host.appendChild(grid);
            const layoutFields = {};
            for (const [k, label] of [['stepX','X Step'], ['stepY','Y Step'], ['columns','Grid Columns'], ['min','Minimum'], ['max','Maximum'], ['defaultCount','Initial Count']]) {
                input(draft, k, label, 'number', grid);
                layoutFields[k] = grid.lastElementChild;
                if (k === 'max') {
                    countLabel = grid.lastElementChild.querySelector('label');
                    if (SvgRows.sizing(draft) !== 'fixed') countLabel.textContent = 'Base Slots';
                }
            }
            syncLayout = () => {
                const layout = draft.layout || 'vertical';
                if (layoutFields.stepX) layoutFields.stepX.hidden = layout === 'vertical';
                if (layoutFields.stepY) layoutFields.stepY.hidden = layout === 'horizontal';
                if (layoutFields.columns) layoutFields.columns.hidden = layout !== 'grid';
            };
            syncLayout();
            if (node?.closest('[data-ds-item]')) host.appendChild(this._button('Set Spacing on Canvas', 'spacing', () => {
                this._spacingGhost?.remove();
                const ghost = el('div', 'svg-studio-spacing-ghost');
                this._spacingGhost = ghost;
                this._overlayLayer.appendChild(ghost);
                const origin = node.getBoundingClientRect();
                const outer = this._previewCard.getBoundingClientRect();
                const parent = node.closest('[data-ds-item]')?.parentNode || node.parentNode;
                const m = parent.getScreenCTM();
                const along = draft.layout === 'horizontal' || draft.layout === 'grid';
                const down = draft.layout !== 'horizontal';
                const place = () => {
                    const x = along ? draft.stepX : 0, y = down ? draft.stepY : 0;
                    ghost.style.left = (origin.left - outer.left + m.a*x + m.c*y) + 'px';
                    ghost.style.top = (origin.top - outer.top + m.b*x + m.d*y) + 'px';
                    ghost.style.width = origin.width + 'px';
                    ghost.style.height = origin.height + 'px';
                    ghost.textContent = [along ? 'X ' + x : '', down ? 'Y ' + y : ''].filter(Boolean).join(' · ');
                };
                place();
                ghost.onpointerdown = e => {
                    e.preventDefault();
                    ghost.setPointerCapture(e.pointerId);
                    const start = screenToElementSpace(parent, e.clientX, e.clientY);
                    const x = draft.stepX, y = draft.stepY;
                    ghost.onpointermove = move => {
                        const pt = screenToElementSpace(parent, move.clientX, move.clientY);
                        if (!start || !pt) return;
                        if (along) draft.stepX = Math.max(1, Math.round(x + pt.x - start.x));
                        if (down) draft.stepY = Math.max(1, Math.round(y + pt.y - start.y));
                        const controls = grid.querySelectorAll('input');
                        controls[0].value = draft.stepX;
                        controls[1].value = draft.stepY;
                        place();
                    };
                    ghost.onlostpointercapture = () => { ghost.onpointermove = null; };
                };
                this._showToast('Drag the outline to set spacing, then apply the repeater settings.');
            }, 'ph-arrows-out'));
            const details = (title, parent = host) => {
                const box = el('details', 'flex flex-col gap-2');
                box.appendChild(el('summary', 'cursor-pointer font-semibold text-xs', title));
                parent.appendChild(box);
                return box;
            };
            const fields = details('Item Fields');
            const types = ['text', 'number', 'boolean', 'color', 'image', 'select'];
            const fieldCard = (field, kind) => {
                const box = details(field.label + ' (' + field.id + ')', fields);
                input(field, 'label', 'Label', 'text', box);
                const fieldsHost = el('div', 'svg-studio-stack');
                const fieldOptions = () => {
                    this._cleanupTrackedControls(fieldsHost);
                    fieldsHost.replaceChildren();
                    if (kind !== 'actions') fieldsHost.appendChild(this._labeledField('Default Value', this._defaultEditor(field, v => field.default = v)));
                    if (kind === 'inputs' && field.type === 'number') {
                        for (const [k, title] of [['min','Minimum'],['max','Maximum'],['step','Step']]) input(field, k, title, 'number', fieldsHost);
                    }
                    if (kind === 'inputs' && field.type === 'select') {
                        fieldsHost.appendChild(this._choiceRows(field, (options, value) => {
                            field.options = options;
                            field.default = value;
                            fieldOptions();
                        }));
                    }
                };
                if (kind === 'inputs') box.appendChild(this._labeledField('Field Type', this._makeSelect(types.map(value => ({ value, text: this._partLabel(value) })), field.type, v => {
                    field.type = v;
                    fieldOptions();
                })));
                box.appendChild(fieldsHost);
                fieldOptions();
                button('Remove field', () => {
                    draft[kind] = draft[kind].filter(f => f !== field);
                    draft.previewItems.forEach(item => delete item[field.id]);
                    box.remove();
                }, box);
            };
            for (const kind of ['inputs','colors','actions']) draft[kind].forEach(field => fieldCard(field, kind));
            const addField = (kind, label) => {
                const field = { id: 'value' + SvgRows.id(), label, basic: true, type: kind === 'colors' ? 'color' : 'text', default: kind === 'colors' ? '@accent' : '' };
                draft[kind].push(field);
                fieldCard(field, kind);
                fields.lastElementChild.open = true;
            };
            button('+ Add Field', () => addField('inputs', 'Item field'), fields);
            button('+ Add Color', () => addField('colors', 'Item color'), fields);
            const samples = details('Preview Data');
            const sampleList = el('div', 'flex flex-col gap-2');
            const sampleCount = this._makeInput('number', r.previewItems.length || r.defaultCount);
            sampleCount.dataset.editorTooltip = 'smartsvg.repeatPreview';
            sampleCount.min = '0';
            sampleCount.max = '100';
            samples.appendChild(this._labeledField('Preview Count', sampleCount));
            samples.appendChild(sampleList);
            const renderSamples = () => {
                sampleList.textContent = '';
                const n = Math.min(100, Math.max(0, Math.floor(Number(sampleCount.value) || 0)));
                draft.previewItems = Array.from({ length:n }, (_, i) => draft.previewItems[i] || {});
                draft.previewItems.forEach((item, i) => {
                    const box = details(r.itemLabel + ' ' + (i + 1), sampleList);
                    for (const field of draft.inputs.concat(draft.colors)) {
                        input(item, field.id, field.label, field.type === 'number' ? 'number' : 'text', box);
                    }
                });
            };
            sampleCount.onchange = renderSamples;
            renderSamples();
            button('Apply Repeater Settings', () => {
                draft.inputs.forEach(f => {
                    if (f.type === 'boolean') f.default = BaseWidget.coerceBindingBoolean(f.default);
                    if (f.type === 'number') f.default = Number(f.default) || 0;
                    draft.previewItems.forEach(item => {
                        if (item[f.id] != null && f.type === 'boolean') item[f.id] = BaseWidget.coerceBindingBoolean(item[f.id]);
                    });
                });
                this._saveRepeaters(bp);
            });
            button('Remove Repeater', async () => {
                if (!await CustomDialog.confirm('Keep the original group as a single item? Applying this SVG will remove the configured rows.', 'Remove Repeater?')) return;
                const next = cloneJson(this._blueprint);
                const item = next.repeaters.find(q => q.id === r.id);
                next.repeaters = next.repeaters.filter(q => q !== item);
                if (!next.repeaters.length) next.meta.capabilities = (next.meta.capabilities || []).filter(c => c !== 'repeat');
                for (const k of ['inputs','actions','colors']) {
                    for (const f of item[k]) {
                        if (next[k].some(d => d.id === f.id)) return this._showToast('A global field already uses ' + f.id + '. Rename it before removing this repeater.');
                        next[k].push(f);
                    }
                }
                item.behaviors.forEach(b => {
                    for (const k of ['input','minInput','maxInput','prefixInput','suffixInput']) {
                        if (b[k]) b[k] = b[k].replace(/^global\./, '');
                    }
                });
                next.behaviors.push(...item.behaviors);
                this._saveRepeaters(next);
            });
            return group.group;
        },

        _renderInspector: function () {
            if (!this._inspectorEl) return;
            if (this._draft) return;
            if (this._isBackgroundSelected()) this._inspectorMode = 'part';
            if (this._activeTab === 'design' && this._inspectorMode === 'colors' && !this._draft) {
                this._renderColorsInspector();
                return;
            }
            if (this._behaviorPickerFor && this._behaviorPickerFor === this._selectedOrigId && !this._draft) {
                this._paintBehaviorPicker(this._behaviorPickerFor);
                return;
            }
            const prevScroll = this._inspectorEl.scrollTop;
            this._cleanupTrackedControls(this._inspectorEl);
            this._inspectorEl.textContent = '';
            this._spacingGhost?.remove();
            this._spacingGhost = null;
            const changedPart = this._lastPart !== this._selectedOrigId;
            this._lastPart = this._selectedOrigId;
            if (changedPart) this._inspectorEl.scrollTop = 0;
            this._highlightFields();

            if (this._isBackgroundSelected()) {
                this._renderBackgroundInspector();
                this._inspectorEl.scrollTop = changedPart ? 0 : prevScroll;
                return;
            }

            if (!this._selectedOrigId) {
                this._inspectorEl.appendChild(this._inspectorModeSwitch());
                const wGrp = this._makeControlGroup({
                    key: 'welcome',
                    title: 'Click Any Shape to Edit',
                    icon: 'ph-cursor-click',
                    collapsible: false
                });
                wGrp.content.appendChild(el('p', 'text-xs opacity-75 leading-relaxed',
                    'Select a layer or a part of the drawing to change how it looks, show a live value or add a tap action.'
                ));
                const stats = el('div', 'text-xs opacity-75');
                stats.textContent = (this._blueprint.colors.length) + ' editable colors, ' +
                    (this._blueprint.inputs.length) + ' data inputs, ' +
                    (this._blueprint.behaviors.length) + ' dynamic behaviors.';
                wGrp.content.appendChild(stats);
                wGrp.content.appendChild(this._button('Settings', 'settings', () => this._showSettings(), 'ph-sliders'));
                wGrp.content.appendChild(el('p', 'svg-studio-note', 'Use Add to Canvas for text, images and shapes. Slider Path and Line place points you can curve. Click Zone draws a tap area. Hold Alt while clicking to select a layer behind another one.'));
                this._inspectorEl.appendChild(wGrp.group);
                return;
            }

            const topIds = this._getTopLevelSelectedIds();
            if (topIds.length >= 2) {
                const multiGrp = this._buildMultiSelectCard(topIds);
                if (multiGrp) this._inspectorEl.appendChild(multiGrp);
            }

            const origId = this._selectedOrigId;
            const selNode = (this._runtimeCtx && this._runtimeCtx.idMap) ? this._runtimeCtx.idMap[origId] : null;
            const isGroup = !!(selNode && selNode.nodeName && selNode.nodeName.toLowerCase() === 'g');
            const scope = this._partScope(origId);
            const behaviors = (scope.behaviors || []).filter((b) => b.target === origId);
            const hasBehaviors = behaviors.length > 0;
            // Selected Part Slideout
            const hActs = el('div', 'flex items-center gap-1 svg-studio-compact-bar');
            const btnMakeDyn = el('button', 'btn-tool ' + (hasBehaviors ? 'is-pressed' : 'primary'));
            btnMakeDyn.type = 'button';
            btnMakeDyn.title = hasBehaviors ? 'Stack another dynamic behavior on this part' : 'Make this part react to live data or taps';
            btnMakeDyn.appendChild(el('i', 'ph-bold ph-plus'));
            btnMakeDyn.appendChild(document.createTextNode(hasBehaviors ? ' Add Behavior' : ' Make Dynamic'));
            btnMakeDyn.dataset.editorTooltip = 'smartsvg.connect';
            btnMakeDyn.onclick = (e) => {
                e.stopPropagation();
                this._behaviorPickerFor = origId;
                this._renderInspector();
            };
            const btnDup = el('button', 'btn-tool btn-tool-icon-only');
            btnDup.type = 'button';
            btnDup.title = 'Duplicate part (Ctrl+D)';
            btnDup.appendChild(el('i', 'ph-bold ph-copy'));
            btnDup.onclick = (e) => {
                e.stopPropagation();
                this._duplicateElement(origId);
            };
            hActs.appendChild(btnMakeDyn);
            hActs.appendChild(btnDup);
            if (isGroup) {
                const btnUngrp = el('button', 'btn-tool btn-tool-icon-only');
                btnUngrp.type = 'button';
                btnUngrp.title = 'Ungroup layers';
                btnUngrp.appendChild(el('i', 'ph-bold ph-squares-four'));
                btnUngrp.onclick = (e) => {
                    e.stopPropagation();
                    this._ungroupElement(origId);
                };
                hActs.appendChild(btnUngrp);
            }
            const btnDelShape = el('button', 'btn-tool btn-tool-icon-only tfe-btn-danger');
            btnDelShape.type = 'button';
            btnDelShape.title = 'Delete part (Del)';
            btnDelShape.appendChild(el('i', 'ph-bold ph-trash'));
            btnDelShape.onclick = (e) => {
                e.stopPropagation();
                this._deleteElement(origId);
            };
            hActs.appendChild(btnDelShape);

            const headGrp = this._makeControlGroup({
                key: 'selectedPart',
                title: this._partLabel(origId),
                icon: 'ph-polygon',
                rightActions: hActs,
                collapsible: false
            });

            const name = this._makeInput('text', this._partLabel(origId));
            name.onchange = () => {
                const doc = parseSvgDoc(this._cleanMarkup);
                const layer = doc && doc.doc.getElementById(origId);
                if (!layer) return;
                this._pushUndo();
                if (name.value.trim()) layer.setAttribute('data-ds-name', name.value.trim());
                else layer.removeAttribute('data-ds-name');
                this._cleanMarkup = serializeSvgDoc(doc.svg);
                this._renderAll();
            };
            const details = this._details('Layer Properties', 'layer');
            details.appendChild(this._labeledField('Layer Name', name));
            details.appendChild(el('div', 'svg-studio-note', 'SVG ID · ' + origId));
            const behind = this._button('Select Behind', 'behind', () => {
                const box = selNode.getBoundingClientRect();
                this._cycleSelectBehindAtPoint(box.left + box.width / 2, box.top + box.height / 2);
            }, 'ph-stack');
            details.appendChild(behind);
            this._designControls(origId, details);
            this._motionControls(origId, details);
            if (!hasBehaviors) headGrp.content.appendChild(el('p', 'svg-studio-note', 'Choose what this part should display or do.'));
            this._suggestions(headGrp.content, origId, behaviors, selNode);
            if (selNode && selNode.localName === 'line') {
                headGrp.content.appendChild(this._button('Make Curve Path', 'dragPath', () => this._convertLineToPath(origId), 'ph-pen-nib'));
            }
            if (isGroup && scope === this._blueprint) {
                const repeat = el('button', 'btn-tool w-full justify-center', 'Create List or Grid');
                repeat.type = 'button';
                repeat.dataset.editorTooltip = 'smartsvg.makeRepeating';
                repeat.onclick = () => this._makeRepeating(origId);
                headGrp.content.appendChild(repeat);
            }
            if (scope !== this._blueprint) {
                const hint = el('button', 'btn-tool w-full justify-center', scope.section + ' / Item Template' + (this._previewItemIndex ? ' (preview ' + this._previewItemIndex + ')' : ''));
                hint.type = 'button';
                hint.dataset.editorTooltip = 'smartsvg.items';
                hint.onclick = () => { this._setSelection([scope.templateId]); this._renderInspector(); this._syncOverlays(); };
                headGrp.content.appendChild(hint);
            }
            headGrp.content.appendChild(details);
            this._inspectorEl.appendChild(headGrp.group);
            if (scope.templateId === origId) this._inspectorEl.appendChild(this._repeaterCard(scope));

            // Attached Behaviors first
            this._behaviorCardRefs = [];
            behaviors.forEach((b, idx) => {
                const bCard = this._buildBehaviorCard(b, idx);
                if (this._flashBehIndex === idx) {
                    this._sectionCollapsed['behavior-' + origId + '-' + idx] = false;
                    bCard.classList.remove('collapsed');
                    bCard.querySelector('.section-title').setAttribute('aria-expanded', 'true');
                    bCard.classList.add('is-flash');
                }
                this._behaviorCardRefs.push(bCard);
                bCard.querySelector('.section-title').addEventListener('click', () => {
                    if (!bCard.classList.contains('collapsed')) {
                        this._behaviorCardRefs.forEach((other, n) => {
                            this._sectionCollapsed['behavior-' + origId + '-' + n] = other !== bCard;
                            if (other !== bCard) {
                                other.classList.add('collapsed');
                                other.querySelector('.section-title').setAttribute('aria-expanded', 'false');
                            }
                        });
                    }
                });
                this._inspectorEl.appendChild(bCard);
            });
            if (this._flashBehIndex !== null) {
                const jumpIdx = this._flashBehIndex;
                this._flashBehIndex = null;
                setTimeout(() => {
                    const targetCard = this._behaviorCardRefs && this._behaviorCardRefs[jumpIdx];
                    if (targetCard && typeof targetCard.scrollIntoView === 'function') {
                        targetCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                    }
                }, 20);
            }

            // Text Properties Slideout (when <text> is selected)
            const txtCard = this._buildTextPropertiesCard(origId);
            if (txtCard) this._inspectorEl.appendChild(txtCard);

            // Secondary Slideouts (auto-collapsed when part already has dynamic behaviors)
            const txCard = this._buildTransformCard(origId, hasBehaviors);
            if (txCard) this._inspectorEl.appendChild(txCard);

            this._inspectorEl.appendChild(this._buildShapeColorsCard(origId, hasBehaviors));
            this._inspectorEl.scrollTop = changedPart ? 0 : prevScroll;
        },

        _buildMultiSelectCard: function (topIds) {
            if (!this._runtimeCtx || !this._runtimeCtx.svgEl || !this._runtimeCtx.idMap) return null;
            const svgEl = this._runtimeCtx.svgEl;
            const uRect = this._getUnionScreenRect(topIds);
            const p0 = uRect ? screenToElementSpace(svgEl, uRect.left, uRect.top, svgEl) : null;
            const p1 = uRect ? screenToElementSpace(svgEl, uRect.right, uRect.bottom, svgEl) : null;
            const svgW = (p0 && p1) ? Math.abs(p1.x - p0.x) : 0;
            const svgH = (p0 && p1) ? Math.abs(p1.y - p0.y) : 0;

            const mActs = el('div', 'flex items-center gap-1 svg-studio-compact-bar');
            const btnGrp = el('button', 'btn-tool primary');
            btnGrp.type = 'button';
            btnGrp.title = 'Group selected layers (Ctrl+G)';
            btnGrp.textContent = 'Group (Ctrl+G)';
            btnGrp.onclick = (e) => {
                e.stopPropagation();
                this._groupSelectedElements();
            };
            mActs.appendChild(btnGrp);

            const grpObj = this._makeControlGroup({
                key: 'multiSelect',
                title: topIds.length + ' Layers Selected',
                icon: 'ph-selection-all',
                metaText: svgW ? (Math.round(svgW) + ' × ' + Math.round(svgH)) : '',
                rightActions: mActs,
                defaultCollapsed: false
            });
            const body = grpObj.content;

            const parts = topIds.map(id => this._runtimeCtx.idMap[id]);
            if (parts.every(node => node && node.parentNode === parts[0].parentNode &&
                !node.closest('[data-ds-item]') && !node.querySelector('[data-ds-item]'))) {
                const repeat = el('button', 'btn-tool w-full justify-center', 'Create List or Grid');
                repeat.type = 'button';
                repeat.dataset.editorTooltip = 'smartsvg.makeRepeating';
                repeat.onclick = () => {
                    const id = this._groupSelectedElements();
                    if (id) this._makeRepeating(id);
                };
                body.appendChild(repeat);
                if (parts.length === 2) {
                    const clip = this._details('Clip to Shape', 'clip');
                    for (const mask of parts) {
                        if (!['rect','circle','ellipse','polygon','path'].includes(mask.localName)) continue;
                        const key = mask.getAttribute('data-ds-orig-id');
                        const target = topIds.find(i => i !== key);
                        clip.appendChild(this._button('Clip ' + this._partLabel(target) + ' to ' + this._partLabel(key),
                            'clip', () => this._clipToShape(target, key), 'ph-intersect'));
                    }
                    if (clip.childElementCount > 1) body.appendChild(clip);
                }
            }

            // Scale all selected elements together from the single center point
            if (uRect) {
                const parsed = parseSvgDoc(this._cleanMarkup);
                const captureEntries = () => {
                    const out = [];
                    topIds.forEach((sid) => {
                        const mNode = this._runtimeCtx.idMap[sid];
                        const srcNode = parsed ? parsed.svg.querySelector('[id="' + CSS.escape(sid) + '"]') : null;
                        if (!mNode || !srcNode) return;
                        const parentEl = (mNode.parentNode && typeof mNode.parentNode.getScreenCTM === 'function') ? mNode.parentNode : svgEl;
                        const piv = screenToElementSpace(parentEl, uRect.cx, uRect.cy, svgEl);
                        if (!piv) return;
                        out.push({
                            id: sid,
                            baseTx: parseLeadingEditTransform(srcNode.getAttribute('transform')),
                            pivotInParent: piv
                        });
                    });
                    return out;
                };
                const baseEntries = captureEntries();

                const scaleRow = el('div', 'svg-studio-scale-row');
                let syInp;
                let sxInp;
                const applyMultiPct = (pctX, pctY, commit) => {
                    const fX = Math.max(0.05, Math.min(20, (parseFloat(pctX) || 100) / 100));
                    const fY = Math.max(0.05, Math.min(20, (parseFloat(pctY) || 100) / 100));
                    const nextEntries = baseEntries.map((en) => {
                        const txStr = computeScaledTransform(en.baseTx, fX, fY, en.pivotInParent.x, en.pivotInParent.y);
                        return { id: en.id, newTx: txStr, fX: fX, fY: fY, pivotInParent: en.pivotInParent };
                    });
                    if (commit) {
                        this._commitMultiElementTransforms(nextEntries);
                    } else {
                        nextEntries.forEach((en) => this._applyLivePreviewTransform(en.id, en.newTx));
                        this._syncOverlays();
                    }
                };

                sxInp = this._makeInput('number', 100, (v) => {
                    const vx = Math.max(5, Math.min(2000, parseFloat(v) || 100));
                    const vy = this._scaleAspectLocked ? vx : (parseFloat(syInp.value) || 100);
                    applyMultiPct(vx, vy, true);
                }, (v) => {
                    const raw = parseFloat(v);
                    if (!isFinite(raw) || raw <= 0) return;
                    const vx = Math.max(5, Math.min(2000, raw));
                    if (this._scaleAspectLocked && syInp) syInp.value = String(Math.round(vx));
                    applyMultiPct(vx, this._scaleAspectLocked ? vx : (parseFloat(syInp.value) || 100), false);
                });
                sxInp.min = '5';
                sxInp.max = '2000';
                sxInp.step = '5';

                const btnLock = el('button', 'btn-tool btn-tool-icon-only' + (this._scaleAspectLocked ? ' is-pressed' : ''));
                btnLock.type = 'button';
                btnLock.title = this._scaleAspectLocked ? 'Aspect ratio locked' : 'Aspect ratio unlocked';
                btnLock.appendChild(el('i', 'ph-bold ' + (this._scaleAspectLocked ? 'ph-link' : 'ph-link-break')));
                btnLock.onclick = () => {
                    this._scaleAspectLocked = !this._scaleAspectLocked;
                    this._renderInspector();
                };

                syInp = this._makeInput('number', 100, (v) => {
                    const vy = Math.max(5, Math.min(2000, parseFloat(v) || 100));
                    const vx = this._scaleAspectLocked ? vy : (parseFloat(sxInp.value) || 100);
                    applyMultiPct(vx, vy, true);
                }, (v) => {
                    const raw = parseFloat(v);
                    if (!isFinite(raw) || raw <= 0) return;
                    const vy = Math.max(5, Math.min(2000, raw));
                    if (this._scaleAspectLocked && sxInp) sxInp.value = String(Math.round(vy));
                    applyMultiPct(this._scaleAspectLocked ? vy : (parseFloat(sxInp.value) || 100), vy, false);
                });
                syInp.min = '5';
                syInp.max = '2000';
                syInp.step = '5';

                scaleRow.appendChild(this._labeledField('Scale X % (Center)', sxInp));
                scaleRow.appendChild(btnLock);
                scaleRow.appendChild(this._labeledField('Scale Y % (Center)', syInp));
                body.appendChild(scaleRow);

                // Quick align & actions row
                const vb = this._getSvgViewBoxRect(svgEl);
                const centerSvg = (p0 && p1) ? { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 } : null;
                const qRow = el('div', 'svg-studio-quick-row');
                const btnCX = el('button', 'btn-tool', 'Center X');
                btnCX.type = 'button';
                btnCX.onclick = () => {
                    if (!centerSvg) return;
                    const dx = (vb.x + vb.width / 2) - centerSvg.x;
                    this._nudgeElements(topIds, dx, 0);
                };
                const btnCY = el('button', 'btn-tool', 'Center Y');
                btnCY.type = 'button';
                btnCY.onclick = () => {
                    if (!centerSvg) return;
                    const dy = (vb.y + vb.height / 2) - centerSvg.y;
                    this._nudgeElements(topIds, 0, dy);
                };
                const btnDupAll = el('button', 'btn-tool', 'Duplicate');
                btnDupAll.type = 'button';
                btnDupAll.onclick = () => this._duplicateElements(topIds);
                const btnDelAll = el('button', 'btn-tool tfe-btn-danger', 'Delete All');
                btnDelAll.type = 'button';
                btnDelAll.onclick = () => this._deleteElements(topIds);

                qRow.appendChild(btnCX);
                qRow.appendChild(btnCY);
                qRow.appendChild(btnDupAll);
                qRow.appendChild(btnDelAll);
                body.appendChild(qRow);

                // 1-Click Shared Animation Scrubber for multi-selected animated layers
                const animatedIds = topIds.filter((sid) => {
                    const n = this._runtimeCtx.idMap[sid];
                    return !!(n && typeof SmartSvgWidget !== 'undefined' && typeof SmartSvgWidget._getAnimatedNodes === 'function' && SmartSvgWidget._getAnimatedNodes(n).length > 0);
                });
                if (animatedIds.length > 0) {
                    const scrubBox = el('div', 'svg-studio-shared-scrub-box');
                    const numOpts = [{ value: '__new__', text: '+ New Shared Scrubber (0-100%)' }].concat(
                        (this._blueprint.inputs || [])
                            .filter((inp) => inp.type === 'number')
                            .map((inp) => ({ value: inp.id, text: 'Input: ' + inp.label }))
                    );
                    let chosenScrubInp = '__new__';
                    const scrubRow = el('div', 'flex items-end gap-2');
                    const scrubSel = this._makeSelect(numOpts, chosenScrubInp, (v) => { chosenScrubInp = v; });
                    const scrubField = this._labeledField('Scrub ' + animatedIds.length + ' Animated Layer' + (animatedIds.length === 1 ? '' : 's') + ' Together', scrubSel);
                    scrubField.style.flex = '1 1 0%';
                    scrubField.style.minWidth = '0';

                    const btnLinkScrub = el('button', 'btn-tool primary', 'Link Scrubber');
                    btnLinkScrub.type = 'button';
                    btnLinkScrub.title = 'Attach all selected animated layers to one shared 0-100% scrubber slider';
                    btnLinkScrub.onclick = () => {
                        this._pushUndo();
                        let sharedId = chosenScrubInp;
                        if (!sharedId || sharedId === '__new__') {
                            sharedId = this._createInputForBehavior(animatedIds[0], {
                                type: 'animation',
                                title: 'Animation Scrubber',
                                defaultInputType: 'number',
                                defaultVal: 50
                            });
                            this._previewValues[sharedId] = 50;
                        }
                        if (!Array.isArray(this._blueprint.behaviors)) this._blueprint.behaviors = [];
                        animatedIds.forEach((sid) => {
                            const existing = this._blueprint.behaviors.find((b) => b.target === sid && b.type === 'animation');
                            if (existing) {
                                existing.input = sharedId;
                            } else {
                                this._blueprint.behaviors.push({
                                    target: sid,
                                    type: 'animation',
                                    input: sharedId,
                                    min: 0,
                                    max: 100,
                                    reverse: false
                                });
                            }
                        });
                        this._renderVisualAll();
                        this._showToast('Linked ' + animatedIds.length + ' animated layer' + (animatedIds.length === 1 ? '' : 's') + ' to one shared scrubber');
                    };
                    scrubRow.appendChild(scrubField);
                    scrubRow.appendChild(btnLinkScrub);
                    scrubBox.appendChild(scrubRow);
                    body.appendChild(scrubBox);
                }
            }

            return grpObj.group;
        },

        _buildTransformCard: function (origId, defaultCollapsed) {
            if (!this._runtimeCtx || !this._runtimeCtx.svgEl || !this._runtimeCtx.idMap) return null;
            const elNode = this._runtimeCtx.idMap[origId];
            const svgEl = this._runtimeCtx.svgEl;
            if (!elNode) return null;

            const box = getElementBoxInParentSpace(elNode, svgEl);
            const parsed = parseSvgDoc(this._cleanMarkup);
            const srcNode = parsed ? parsed.svg.querySelector('[id="' + CSS.escape(origId) + '"]') : null;
            if (!box || !srcNode) return null;

            const baseTx = parseLeadingEditTransform(srcNode.getAttribute('transform'));
            const wrap = this._makeControlGroup({
                key: 'transform',
                title: 'Position & Size',
                icon: 'ph-arrows-out-cardinal',
                metaText: Math.round(box.width) + ' × ' + Math.round(box.height),
                defaultCollapsed: defaultCollapsed
            });
            const body = wrap.content;

            const posGrid = el('div', 'svg-studio-grid-2');
            const xInp = this._makeInput('number', Math.round(box.left * 10) / 10, (v) => {
                const nv = parseFloat(v);
                if (!isFinite(nv)) return;
                const dx = nv - box.left;
                const newTx = formatLeadingEditTransform(baseTx.tx + dx, baseTx.ty, baseTx.sx, baseTx.sy, baseTx.rest);
                this._commitElementTransform(origId, newTx, dx, 0);
            }, (v) => {
                const nv = parseFloat(v);
                if (!isFinite(nv)) return;
                const dx = nv - box.left;
                this._applyLivePreviewTransform(origId, formatLeadingEditTransform(baseTx.tx + dx, baseTx.ty, baseTx.sx, baseTx.sy, baseTx.rest));
                this._syncOverlays();
            });
            xInp.step = '1';
            const yInp = this._makeInput('number', Math.round(box.top * 10) / 10, (v) => {
                const nv = parseFloat(v);
                if (!isFinite(nv)) return;
                const dy = nv - box.top;
                const newTx = formatLeadingEditTransform(baseTx.tx, baseTx.ty + dy, baseTx.sx, baseTx.sy, baseTx.rest);
                this._commitElementTransform(origId, newTx, 0, dy);
            }, (v) => {
                const nv = parseFloat(v);
                if (!isFinite(nv)) return;
                const dy = nv - box.top;
                this._applyLivePreviewTransform(origId, formatLeadingEditTransform(baseTx.tx, baseTx.ty + dy, baseTx.sx, baseTx.sy, baseTx.rest));
                this._syncOverlays();
            });
            yInp.step = '1';
            posGrid.appendChild(this._labeledField('X Position', xInp));
            posGrid.appendChild(this._labeledField('Y Position', yInp));
            body.appendChild(posGrid);

            const scaleRow = el('div', 'svg-studio-scale-row');
            let syPctInp;
            const sxPctInp = this._makeInput('number', Math.round(baseTx.sx * 100), (v) => {
                const pct = Math.max(5, Math.min(2000, parseFloat(v) || 100));
                const fX = baseTx.sx ? ((pct / 100) / baseTx.sx) : 1;
                const fY = this._scaleAspectLocked ? fX : 1;
                const newTx = computeScaledTransform(baseTx, fX, fY, box.cx, box.cy);
                this._commitElementTransform(origId, newTx, 0, 0);
            }, (v) => {
                const rawPct = parseFloat(v);
                if (!isFinite(rawPct) || rawPct <= 0) return;
                const pct = Math.max(5, Math.min(2000, rawPct));
                const fX = baseTx.sx ? ((pct / 100) / baseTx.sx) : 1;
                const fY = this._scaleAspectLocked ? fX : 1;
                if (this._scaleAspectLocked && syPctInp) syPctInp.value = String(Math.round(baseTx.sy * fY * 100));
                this._applyLivePreviewTransform(origId, computeScaledTransform(baseTx, fX, fY, box.cx, box.cy));
                this._syncOverlays();
            });
            sxPctInp.min = '5';
            sxPctInp.max = '2000';
            sxPctInp.step = '5';

            const btnLock = el('button', 'btn-tool btn-tool-icon-only' + (this._scaleAspectLocked ? ' is-pressed' : ''));
            btnLock.type = 'button';
            btnLock.title = this._scaleAspectLocked ? 'Aspect ratio locked (click to unlock)' : 'Aspect ratio unlocked (click to lock)';
            btnLock.appendChild(el('i', 'ph-bold ' + (this._scaleAspectLocked ? 'ph-link' : 'ph-link-break')));
            btnLock.onclick = () => {
                this._scaleAspectLocked = !this._scaleAspectLocked;
                this._renderInspector();
            };

            syPctInp = this._makeInput('number', Math.round(baseTx.sy * 100), (v) => {
                const pct = Math.max(5, Math.min(2000, parseFloat(v) || 100));
                const fY = baseTx.sy ? ((pct / 100) / baseTx.sy) : 1;
                const fX = this._scaleAspectLocked ? fY : 1;
                const newTx = computeScaledTransform(baseTx, fX, fY, box.cx, box.cy);
                this._commitElementTransform(origId, newTx, 0, 0);
            }, (v) => {
                const rawPct = parseFloat(v);
                if (!isFinite(rawPct) || rawPct <= 0) return;
                const pct = Math.max(5, Math.min(2000, rawPct));
                const fY = baseTx.sy ? ((pct / 100) / baseTx.sy) : 1;
                const fX = this._scaleAspectLocked ? fY : 1;
                if (this._scaleAspectLocked) sxPctInp.value = String(Math.round(baseTx.sx * fX * 100));
                this._applyLivePreviewTransform(origId, computeScaledTransform(baseTx, fX, fY, box.cx, box.cy));
                this._syncOverlays();
            });
            syPctInp.min = '5';
            syPctInp.max = '2000';
            syPctInp.step = '5';

            scaleRow.appendChild(this._labeledField('Scale X (%)', sxPctInp));
            scaleRow.appendChild(btnLock);
            scaleRow.appendChild(this._labeledField('Scale Y (%)', syPctInp));
            body.appendChild(scaleRow);

            const quickRow = el('div', 'svg-studio-quick-row');
            const getVbCenterInParent = () => {
                const vb = svgEl.viewBox && svgEl.viewBox.baseVal && svgEl.viewBox.baseVal.width > 0
                    ? svgEl.viewBox.baseVal
                    : { x: 0, y: 0, width: parseFloat(svgEl.getAttribute('width')) || 200, height: parseFloat(svgEl.getAttribute('height')) || 200 };
                const svgCtm = typeof svgEl.getScreenCTM === 'function' ? svgEl.getScreenCTM() : null;
                if (!svgCtm || typeof svgEl.createSVGPoint !== 'function') return { x: vb.x + vb.width / 2, y: vb.y + vb.height / 2 };
                const pt = svgEl.createSVGPoint();
                pt.x = vb.x + vb.width / 2;
                pt.y = vb.y + vb.height / 2;
                const scr = pt.matrixTransform(svgCtm);
                const parentEl = (elNode.parentNode && typeof elNode.parentNode.getScreenCTM === 'function') ? elNode.parentNode : svgEl;
                return screenToElementSpace(parentEl, scr.x, scr.y, svgEl) || { x: vb.x + vb.width / 2, y: vb.y + vb.height / 2 };
            };

            const btnCenterX = el('button', 'btn-tool', 'Center X');
            btnCenterX.type = 'button';
            btnCenterX.onclick = () => {
                const c = getVbCenterInParent();
                const dx = c.x - box.cx;
                const newTx = formatLeadingEditTransform(baseTx.tx + dx, baseTx.ty, baseTx.sx, baseTx.sy, baseTx.rest);
                this._commitElementTransform(origId, newTx, dx, 0);
            };

            const btnCenterY = el('button', 'btn-tool', 'Center Y');
            btnCenterY.type = 'button';
            btnCenterY.onclick = () => {
                const c = getVbCenterInParent();
                const dy = c.y - box.cy;
                const newTx = formatLeadingEditTransform(baseTx.tx, baseTx.ty + dy, baseTx.sx, baseTx.sy, baseTx.rest);
                this._commitElementTransform(origId, newTx, 0, dy);
            };

            const btnReset = el('button', 'btn-tool', 'Reset');
            btnReset.type = 'button';
            btnReset.hidden = Math.abs(baseTx.tx) < 0.01 && Math.abs(baseTx.ty) < 0.01 && Math.abs(baseTx.sx - 1) < 0.001 && Math.abs(baseTx.sy - 1) < 0.001;
            btnReset.onclick = () => {
                this._commitElementTransform(origId, baseTx.rest, -baseTx.tx, -baseTx.ty);
            };

            quickRow.appendChild(btnCenterX);
            quickRow.appendChild(btnCenterY);
            quickRow.appendChild(btnReset);
            body.appendChild(quickRow);

            const orderRow = el('div', 'svg-studio-order-row');
            [
                { mode: 'back', label: 'To Back', title: 'Send behind all layers' },
                { mode: 'backward', label: 'Back 1', title: 'Send one layer backward' },
                { mode: 'forward', label: 'Fwd 1', title: 'Bring one layer forward' },
                { mode: 'front', label: 'To Front', title: 'Bring in front of all layers' }
            ].forEach((od) => {
                const b = el('button', 'btn-tool', od.label);
                b.type = 'button';
                b.title = od.title;
                b.onclick = () => this._reorderElement(origId, od.mode);
                orderRow.appendChild(b);
            });
            body.appendChild(orderRow);

            return wrap.group;
        },

        _syncTextMarkupForInput: function (inputId, newVal, scope = this._blueprint) {
            if (!inputId || !this._cleanMarkup) return;
            const behs = scope.behaviors;
            const matching = behs.filter((b) => b && b.type === 'text' && b.input === inputId && b.target);
            if (matching.length === 0) return;
            const parsed = parseSvgDoc(this._cleanMarkup);
            if (!parsed) return;
            let changed = false;
            matching.forEach((b) => {
                const node = parsed.svg.querySelector('[id="' + CSS.escape(b.target) + '"]');
                if (!node) return;
                const formatted = SmartSvgWidget.formatBehaviorText(newVal, b);
                if (node.textContent !== formatted) {
                    node.textContent = formatted;
                    changed = true;
                }
            });
            if (changed) {
                this._cleanMarkup = serializeSvgDoc(parsed.svg);
            }
        },

        _buildTextPropertiesCard: function (origId) {
            const parsed = parseSvgDoc(this._cleanMarkup);
            const srcNode = parsed ? parsed.svg.querySelector('[id="' + CSS.escape(origId) + '"]') : null;
            if (!srcNode || !srcNode.nodeName || srcNode.nodeName.toLowerCase() !== 'text') return null;

            const liveEl = this._runtimeCtx && this._runtimeCtx.idMap ? this._runtimeCtx.idMap[origId] : null;
            const comp = (liveEl && typeof window !== 'undefined' && typeof window.getComputedStyle === 'function')
                ? window.getComputedStyle(liveEl)
                : null;
            const textScope = this._partScope(origId);
            const behs = textScope.behaviors;
            const linkedTextBeh = behs.find((b) => b && b.target === origId && b.type === 'text');
            const linkedTextInp = (linkedTextBeh && linkedTextBeh.input && Array.isArray(textScope.inputs))
                ? textScope.inputs.find((i) => i && i.id === linkedTextBeh.input)
                : null;

            const wrap = this._makeControlGroup({
                key: 'textProps',
                title: 'Text Properties',
                icon: 'ph-text-t',
                defaultCollapsed: false
            });
            const body = wrap.content;

            const updateTextNode = (mutator) => {
                const p = parseSvgDoc(this._cleanMarkup);
                const node = p ? p.svg.querySelector('[id="' + CSS.escape(origId) + '"]') : null;
                if (!node) return;
                this._pushUndo();
                mutator(node);
                this._cleanMarkup = serializeSvgDoc(p.svg);
                this._renderVisualAll();
            };

            const previewKey = linkedTextInp && this._previewKey(textScope, linkedTextInp.id);
            const initialTextVal = linkedTextInp
                ? String(this._previewValue(textScope, linkedTextInp.id, linkedTextInp.default ?? ''))
                : (srcNode.textContent || '');

            const coerceLinkedVal = (raw, fallbackVal) => {
                if (!linkedTextInp) return raw;
                if (linkedTextInp.type === 'number') {
                    const n = Number(raw);
                    return (String(raw).trim() !== '' && isFinite(n)) ? n : fallbackVal;
                }
                if (linkedTextInp.type === 'boolean') {
                    return raw === 'true' || raw === true;
                }
                return raw;
            };

            const txtInp = this._makeInput('text', initialTextVal, (v) => {
                if (linkedTextInp) {
                    const nextVal = coerceLinkedVal(v, linkedTextInp.default);
                    if (linkedTextInp.type === 'number' && String(nextVal) !== String(v).trim()) {
                        txtInp.value = nextVal != null ? String(nextVal) : '';
                    }
                    this._pushUndo();
                    linkedTextInp.default = nextVal;
                    this._previewValues[previewKey] = nextVal;
                    this._syncTextMarkupForInput(linkedTextInp.id, nextVal, textScope);
                    this._renderVisualAll();
                    this._renderTestBench();
                } else {
                    updateTextNode((n) => { n.textContent = v; });
                }
            }, (v) => {
                if (linkedTextInp) {
                    if (linkedTextInp.type === 'number') {
                        const n = Number(v);
                        this._previewValues[previewKey] = (String(v).trim() !== '' && isFinite(n)) ? n : v;
                    } else if (linkedTextInp.type === 'boolean') {
                        this._previewValues[previewKey] = (v === 'true');
                    } else {
                        this._previewValues[previewKey] = v;
                    }
                    this._refreshPreviewRuntime();
                    this._syncOverlays();
                } else if (liveEl) {
                    liveEl.textContent = v;
                    this._syncOverlays();
                }
            });
            body.appendChild(this._labeledField('Default Text', txtInp));

            const curSize = Math.round((
                parseFloat(srcNode.style && srcNode.style.fontSize) ||
                parseFloat(srcNode.getAttribute('font-size')) ||
                (comp ? parseFloat(comp.fontSize) : 0) ||
                14
            ) * 10) / 10;
            const curWeight = String((srcNode.style && srcNode.style.fontWeight) || srcNode.getAttribute('font-weight') || (comp ? comp.fontWeight : '') || '');
            const isBold = curWeight === 'bold' || (parseInt(curWeight, 10) >= 600);

            const row2 = el('div', 'svg-studio-grid-2 items-end');
            const sizeInp = this._makeInput('number', curSize, (v) => {
                const nv = Math.max(4, Math.min(240, parseFloat(v) || 14));
                updateTextNode((n) => {
                    n.setAttribute('font-size', String(nv));
                    if (n.style) n.style.fontSize = nv + 'px';
                });
            }, (v) => {
                const nv = parseFloat(v);
                if (!isFinite(nv) || nv < 4 || nv > 240) return;
                if (liveEl) {
                    liveEl.setAttribute('font-size', String(nv));
                    if (liveEl.style) liveEl.style.fontSize = nv + 'px';
                    this._syncOverlays();
                }
            });
            sizeInp.min = '4';
            sizeInp.max = '240';
            row2.appendChild(this._labeledField('Font Size', sizeInp));
            row2.appendChild(this._makeCheckbox('Bold', isBold, (checked) => {
                const wVal = checked ? '700' : '400';
                updateTextNode((n) => {
                    n.setAttribute('font-weight', wVal);
                    if (n.style) n.style.fontWeight = wVal;
                });
            }));
            body.appendChild(row2);

            const curAnchor = (linkedTextBeh && linkedTextBeh.anchor) ||
                srcNode.getAttribute('text-anchor') ||
                (comp && comp.textAnchor ? comp.textAnchor : '') ||
                'start';
            const alignWrap = el('div', 'tfe-field');
            alignWrap.appendChild(el('label', 'control-label tfe-field-label', 'Text Anchor'));
            const alignGrp = el('div', 'svg-studio-align-group');
            [
                { val: 'start', label: 'Left' },
                { val: 'middle', label: 'Center' },
                { val: 'end', label: 'Right' }
            ].forEach((al) => {
                const b = el('button', 'btn-tool' + (curAnchor === al.val ? ' is-pressed' : ''), al.label);
                b.type = 'button';
                b.onclick = () => {
                    textScope.behaviors.forEach((beh) => {
                        if (beh.target === origId && beh.type === 'text') beh.anchor = al.val;
                    });
                    updateTextNode((n) => {
                        n.setAttribute('text-anchor', al.val);
                        if (n.style) n.style.textAnchor = al.val;
                    });
                };
                alignGrp.appendChild(b);
            });
            alignWrap.appendChild(alignGrp);
            body.appendChild(alignWrap);

            return wrap.group;
        },

        _buildShapeColorsCard: function (origId, defaultCollapsed) {
            const parsed = parseSvgDoc(this._cleanMarkup);
            const node = parsed ? parsed.svg.querySelector('[id="' + CSS.escape(origId) + '"]') : null;
            const liveShapeEl = this._runtimeCtx && this._runtimeCtx.idMap ? this._runtimeCtx.idMap[origId] : null;
            const scope = this._partScope(origId);
            const palette = scope === this._blueprint ? scope : { colors: scope.colors.concat(this._blueprint.colors) };
            const behs = scope.behaviors;
            const wrap = this._makeControlGroup({
                key: 'colors',
                title: 'Theme & Shape Colors',
                icon: 'ph-palette',
                defaultCollapsed: defaultCollapsed
            });
            const body = wrap.content;
            if (!node) return wrap.group;

            const getNodePropAttr = (n, prop) => {
                if (!n) return '';
                const inlineVal = (n.style && n.style[prop]) ? String(n.style[prop]).trim() : '';
                if (inlineVal) return inlineVal;
                return String(n.getAttribute(prop) || '').trim();
            };

            ['fill', 'stroke'].forEach((prop) => {
                const partBehaviors = behs.filter((b) => b && b.target === origId);
                const liveIdx = partBehaviors.findIndex((b) => b.type === 'color' && ((b.property || 'fill') === prop || b.property === 'both'));
                if (liveIdx !== -1) {
                    const liveWrap = el('div', 'tfe-field');
                    liveWrap.appendChild(el('label', 'control-label tfe-field-label', prop === 'fill' ? 'Fill Color' : 'Stroke Color'));
                    liveWrap.appendChild(el('p', 'svg-studio-note', 'This paint follows Change Color. Edit the ranges on that behavior.'));
                    liveWrap.appendChild(this._button('Edit Color Behavior', 'liveColor', () => {
                        this._flashBehIndex = liveIdx;
                        this._renderInspector();
                    }, 'ph-palette'));
                    body.appendChild(liveWrap);
                    return;
                }
                const fieldWrap = el('div', 'tfe-field');
                fieldWrap.appendChild(el('label', 'control-label tfe-field-label', prop === 'fill' ? 'Fill Color' : 'Stroke Color'));

                const colorRow = el('div', 'svg-studio-color-row');
                const pickerMount = el('div');
                pickerMount.style.flex = '1 1 auto';
                pickerMount.style.minWidth = '0';
                colorRow.appendChild(pickerMount);

                const commitColor = (cssVal, isSlider, pickerRaw, forceUnlink) => {
                    const p = parseSvgDoc(this._cleanMarkup);
                    const n = p ? p.svg.querySelector('[id="' + CSS.escape(origId) + '"]') : null;
                    const curAttr = getNodePropAttr(n || node, prop);
                    const slotMatch = curAttr.match(/^var\(\s*--svg-([a-zA-Z0-9_-]+)/);
                    const linkedSlot = (!forceUnlink && slotMatch)
                        ? (palette.colors || []).find((c) => c && c.id === slotMatch[1])
                        : null;

                    if (linkedSlot && cssVal !== 'none') {
                        const nextRaw = pickerRaw || '@accent';
                        if (isSlider) {
                            if (this._svgMount && typeof BaseWidget !== 'undefined' && BaseWidget.resolveCssColor) {
                                this._svgMount.style.setProperty('--svg-' + linkedSlot.id, String(BaseWidget.resolveCssColor(nextRaw)));
                            }
                            return;
                        }
                        if (!n) return;
                        this._pushUndo();
                        linkedSlot.default = nextRaw;
                        const varStr = formatSlotCssVar(linkedSlot.id, linkedSlot.default);
                        n.setAttribute(prop, varStr);
                        if (n.style) n.style[prop] = varStr;
                        this._cleanMarkup = serializeSvgDoc(p.svg);
                        this._syncHeaderMeta();
                        this._refreshPreviewRuntime();
                        this._syncOverlays();
                        return;
                    }

                    if (isSlider) {
                        const liveEl = this._runtimeCtx && this._runtimeCtx.idMap ? this._runtimeCtx.idMap[origId] : null;
                        if (liveEl) {
                            liveEl.setAttribute(prop, cssVal);
                            if (liveEl.style) liveEl.style[prop] = cssVal;
                        }
                        return;
                    }
                    if (!n) return;
                    this._pushUndo();
                    n.setAttribute(prop, cssVal);
                    if (n.style) n.style[prop] = cssVal;
                    this._cleanMarkup = serializeSvgDoc(p.svg);
                    this._syncHeaderMeta();
                    this._mountPreviewSvg();
                    this._syncOverlays();
                };

                const pickerCtrl = this._makeColorPicker({
                    mountEl: pickerMount,
                    title: (prop === 'fill' ? 'Fill Color' : 'Stroke Color') + ' (Theme & Custom Colors)',
                    getRaw: () => {
                        const p = parseSvgDoc(this._cleanMarkup);
                        const n = p ? p.svg.querySelector('[id="' + CSS.escape(origId) + '"]') : node;
                        const direct = getNodePropAttr(n, prop);
                        if (direct) return svgAttrToPickerRaw(direct, palette);
                        if (liveShapeEl && typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
                            return cssRgbToHex(window.getComputedStyle(liveShapeEl)[prop]);
                        }
                        return '';
                    },
                    setValue: (rawVal, _skipReload, commitSource) => {
                        commitColor(pickerRawToSvgAttr(rawVal), commitSource === 'slider', rawVal, false);
                    },
                    onClear: () => {
                        commitColor('none', false, '', true);
                    }
                });

                const btnSlot = el('button', 'btn-tool');
                btnSlot.type = 'button';
                btnSlot.textContent = 'Make Editable';
                btnSlot.title = 'Expose this color as a named setting in the widget sidebar';
                btnSlot.onclick = () => {
                    const p = parseSvgDoc(this._cleanMarkup);
                    const n = p ? p.svg.querySelector('[id="' + CSS.escape(origId) + '"]') : node;
                    const cur = getNodePropAttr(n, prop) || (liveShapeEl && typeof window !== 'undefined' && typeof window.getComputedStyle === 'function' ? cssRgbToHex(window.getComputedStyle(liveShapeEl)[prop]) : '');
                    this._createNamedColorSlotForShape(origId, prop, cur);
                };
                colorRow.appendChild(btnSlot);
                fieldWrap.appendChild(colorRow);

                // Quick link to existing editable sidebar colors (if defined)
                if (Array.isArray(palette.colors) && palette.colors.length > 0) {
                    const curAttr = getNodePropAttr(node, prop);
                    const curMatch = curAttr.match(/^var\(\s*--svg-([a-zA-Z0-9_-]+)/);
                    const curSlot = curMatch ? curMatch[1] : '';
                    const slotOpts = [{ value: '', text: 'Not linked to a Sidebar Color' }].concat(
                        palette.colors.map((c) => ({ value: c.id, text: 'Sidebar: ' + c.label }))
                    );
                    const linkSel = this._makeSelect(slotOpts, curSlot, (sid) => {
                        if (!sid) {
                            const fallbackRaw = svgAttrToPickerRaw(curAttr, palette);
                            commitColor(pickerRawToSvgAttr(fallbackRaw), false, fallbackRaw, true);
                            if (pickerCtrl && typeof pickerCtrl.sync === 'function') pickerCtrl.sync();
                            return;
                        }
                        const slotObj = (palette.colors || []).find((c) => c.id === sid);
                        if (!slotObj) return;
                        commitColor(formatSlotCssVar(slotObj.id, slotObj.default), false, slotObj.default, true);
                        if (pickerCtrl && typeof pickerCtrl.sync === 'function') pickerCtrl.sync();
                    });
                    fieldWrap.appendChild(linkSel);
                }

                body.appendChild(fieldWrap);
            });

            return wrap.group;
        },

        _setShapeColorAttr: function (origId, prop, cssVal) {
            const parsed = parseSvgDoc(this._cleanMarkup);
            if (!parsed) return;
            const node = parsed.svg.querySelector('[id="' + CSS.escape(origId) + '"]');
            if (!node) return;
            this._pushUndo();
            node.setAttribute(prop, cssVal);
            if (node.style) node.style[prop] = cssVal;
            this._cleanMarkup = serializeSvgDoc(parsed.svg);
            this._renderVisualAll();
        },

        _createNamedColorSlotForShape: function (origId, prop, currentAttr) {
            const baseLabel = origId.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) + ' ' + (prop === 'fill' ? 'Fill' : 'Stroke');
            let cid = toCamelId(baseLabel, 'color');
            const scope = this._partScope(origId);
            const taken = new Set(scope.colors.concat(this._blueprint.colors, scope.inputs, scope.actions).map(c => c.id));
            let n = 2;
            while (taken.has(cid)) { cid = toCamelId(baseLabel, 'color') + n; n += 1; }

            let defCol = '@accent';
            const dsMatch = String(currentAttr || '').match(/^var\(\s*--ds-([a-zA-Z0-9_-]+)/);
            if (dsMatch) {
                defCol = SvgDesign.resolve(this._widget && this._widget.overrides.svgDesign)[dsMatch[1]] || '@' + dsMatch[1];
            } else if (isHardcodedColor(currentAttr)) {
                defCol = currentAttr;
            }

            this._pushUndo();
            scope.colors.push({ id: cid, label: baseLabel, default: defCol, basic: true });
            const parsed = parseSvgDoc(this._cleanMarkup);
            const node = parsed ? parsed.svg.querySelector('[id="' + CSS.escape(origId) + '"]') : null;
            if (node) {
                const slotVar = formatSlotCssVar(cid, defCol);
                node.setAttribute(prop, slotVar);
                if (node.style) node.style[prop] = slotVar;
                this._cleanMarkup = serializeSvgDoc(parsed.svg);
            }
            this._renderVisualAll();
            this._showToast('Added sidebar color: ' + baseLabel);
        },

        _button: function (label, tip, run, icon, primary) {
            const b = el('button', 'btn-tool' + (primary ? ' primary' : ''));
            b.type = 'button';
            b.dataset.editorTooltip = 'smartsvg.' + tip;
            if (icon) b.appendChild(el('i', 'ph-bold ' + icon));
            b.appendChild(document.createTextNode(label));
            b.onclick = e => { e.stopPropagation(); run(); };
            return b;
        },

        _details: function (title, tip) {
            const box = el('details', 'svg-studio-details');
            const head = el('summary', '', title);
            head.dataset.editorTooltip = 'smartsvg.' + tip;
            box.appendChild(head);
            return box;
        },

        _partLabel: function (id, node) {
            if (id === BACKGROUND_FRAME_ID) return 'Background Frame';
            const layer = node || this._runtimeCtx?.idMap[id];
            return layer?.getAttribute('data-ds-name') || String(id || 'Part')
                .replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
        },

        _fieldTypes: function (kind) {
            return ({
                text: ['number', 'text', 'select', 'boolean'], color: ['number', 'color', 'text'],
                flow: ['number'], graph: ['text'], image: ['image', 'text'], spin: ['boolean', 'number'],
                visibility: ['boolean', 'number', 'text', 'select'], state: ['text', 'select', 'boolean', 'number'],
                toggle: ['boolean', 'number'], label: ['text'], affix: ['text', 'select']
            })[kind] || ['number'];
        },

        _fields: function (scope, kind, current) {
            const types = this._fieldTypes(kind);
            const local = scope !== this._blueprint;
            const fields = [];
            const add = (i, shared) => {
                const value = (shared ? 'global.' : '') + i.id;
                const prefix = local ? (shared ? 'Shared / ' : 'Each Item / ') : '';
                const type = { boolean: 'On / Off', select: 'Dropdown' }[i.type] || i.type;
                if (types.includes(i.type) || value === current) {
                    fields.push({ value, field: i, text: prefix + (i.label || i.id) + ' (' + type + ')' });
                }
            };
            scope.inputs.forEach(i => add(i, false));
            if (local) this._blueprint.inputs.forEach(i => add(i, true));
            if (!['slider', 'action', 'toggle', 'step'].includes(kind)) {
                (scope.formulas || []).forEach(f => {
                    fields.push({ value: f.id, field: f, text: (local ? 'Each Item / ' : '') + f.id + ' (formula)' });
                });
                if (local) {
                    (this._blueprint.formulas || []).forEach(f => {
                        fields.push({ value: 'global.' + f.id, field: f, text: 'Shared / ' + f.id + ' (formula)' });
                    });
                }
            }
            if (current && !fields.some(f => f.value === current)) {
                const inherited = local && this._blueprint.inputs.find(i => i.id === current);
                fields.push({ value: current, field: inherited, text: inherited ? 'Shared / ' + inherited.label : 'Missing / ' + current });
            }
            return fields;
        },

        _uses: function (input, owner = this._blueprint) {
            const uses = [];
            for (const scope of [this._blueprint, ...this._blueprint.repeaters]) {
                const matches = ref => {
                    if (scope === owner) return ref === input.id;
                    if (owner !== this._blueprint || scope === this._blueprint) return false;
                    return ref === 'global.' + input.id || (ref === input.id && !scope.inputs.some(i => i.id === ref));
                };
                for (const b of scope.behaviors) {
                    const act = b.type === 'action' && scope.actions.find(a => a.id === b.action);
                    const refs = ['input','prefixInput','suffixInput','minInput','maxInput'].filter(k => matches(b[k]));
                    if (act && matches(act.targetInput)) refs.push('targetInput');
                    if (refs.length) uses.push({ scope, b, refs, act });
                }
            }
            return uses;
        },

        _behaviorTitle: function (b, scope) {
            const cat = BEHAVIOR_CATALOG.find(c => c.type === b.type);
            const action = b.type === 'action' && scope.actions.find(a => a.id === b.action);
            const field = b.input && this._fields(scope, b.type, b.input).find(o => o.value === b.input)?.field;
            const title = b.type === 'progress' && b.mode === 'fill'
                ? 'Fill From ' + ({ up: 'Bottom', down: 'Top', left: 'Right', right: 'Left' }[b.direction] || 'Bottom')
                : cat?.title || b.type;
            if (b.type === 'color' && b.stops?.length === 2 && !b.smooth && b.stops[0].color === '@danger') {
                return 'Danger Below ' + b.stops[1].value + ' · ' + (field?.label || b.input);
            }
            return title + ' · ' + (action?.label || field?.label || b.input || b.action || 'Choose a Field');
        },

        _suggestions: function (host, id, list, node) {
            if (!node || this._selectedOrigIds.length > 1) return;
            const has = type => list.some(b => b.type === type);
            const tag = node.localName;
            const items = el('div', 'svg-studio-suggestions');
            const suggest = (label, type, preset, icon) => {
                const cat = BEHAVIOR_CATALOG.find(c => c.type === type);
                items.appendChild(this._button(label, preset || 'connect', () => this._startDraft(id, cat, preset), icon));
            };
            const canSlide = tag === 'path' || tag === 'line' || tag === 'polyline';
            if (tag === 'text' && !has('text')) {
                suggest('Show Live Value', 'text', '', 'ph-database');
                suggest('Editable Label', 'text', 'label', 'ph-text-aa');
            } else if (has('progress') || has('color') || tag === 'rect' || tag === 'circle') {
                if (!has('progress') && tag !== 'text') suggest('Show Level', 'progress', '', 'ph-drop');
                if (!has('color') || has('progress')) suggest('Add Color Warning', 'color', 'warning', 'ph-palette');
                if (canSlide && !has('slider')) suggest('Use as Slider Track', 'slider', '', 'ph-path');
                if (!has('action') && !has('progress')) suggest('Tap Action', 'action', '', 'ph-hand-tap');
            } else if (tag === 'g' || tag === 'path' || tag === 'line' || tag === 'polyline') {
                if (canSlide && !has('slider')) suggest('Use as Slider Track', 'slider', '', 'ph-path');
                if (!has('spin')) suggest('Spin', 'spin', '', 'ph-fan');
                if (!has('action')) suggest('Tap Action', 'action', '', 'ph-hand-tap');
            }
            if (items.childElementCount) host.appendChild(items);
        },

        _showSettings: function (id) {
            this._fieldFocus = id || null;
            if (id === 'widget-setup' || id === 'gallery-categories' || id === 'widget-info') {
                this._activeTab = 'docs';
            } else {
                this._activeTab = 'settings';
            }
            this._renderAll();
        },

        _visitUse: function (scope, b) {
            if (this._activeTab !== 'settings' && this._activeTab !== 'docs' && this._activeTab !== 'export') {
                this._activeTab = 'design';
            }
            this._setSelection([b.target]);
            this._flashBehIndex = scope.behaviors.filter(other => other.target === b.target).indexOf(b);
            this._renderAll();
        },

        _previewKey: function (scope, ref) {
            if (!ref) return '';
            if (scope === this._blueprint || !scope.inputs.some(i => i.id === ref)) {
                return ref.replace(/^global\./, '');
            }
            const listIndex = this._blueprint.repeaters.indexOf(scope);
            const rowIndex = Math.max(0, (this._previewItemIndex || 1) - 1);
            return SvgRows.prefix('preview' + listIndex + 'x' + rowIndex) + ref;
        },

        _previewValue: function (scope, ref, fallback) {
            if (!ref) return fallback;
            const key = this._previewKey(scope, ref);
            if (this._previewValues[key] !== undefined) return this._previewValues[key];
            if (scope !== this._blueprint && key !== ref && !ref.startsWith('global.')) {
                const row = scope.previewItems?.[Math.max(0, (this._previewItemIndex || 1) - 1)];
                return row?.[ref] ?? fallback;
            }
            return fallback;
        },

        _highlightFields: function () {
            if (!this._testBenchEl) return;
            const selected = this._selectedOrigId;
            const scope = selected && this._partScope(selected);
            const refs = new Set();
            if (scope) {
                const add = ref => {
                    if (ref) refs.add(this._previewKey(scope, ref));
                };
                scope.behaviors.filter(b => b.target === selected).forEach(b => {
                    for (const k of ['input','prefixInput','suffixInput','minInput','maxInput']) add(b[k]);
                    if (b.action) add(scope.actions.find(a => a.id === b.action)?.targetInput);
                });
            }
            const cells = [...this._testBenchEl.querySelectorAll('[data-preview-field]')];
            const count = cells.filter(c => refs.has(c.dataset.previewField)).length;
            cells.forEach(cell => {
                const match = refs.has(cell.dataset.previewField);
                cell.classList.toggle('is-linked', match);
                cell.hidden = !!count && !match && !this._allFields;
            });
            if (this._fieldFilter) {
                this._fieldFilter.hidden = !count || count === cells.length;
                this._fieldFilter.textContent = this._allFields ? 'Selected Fields' : 'All Fields (' + cells.length + ')';
            }
        },

        _ensureSection: function () {
            if (!this._blueprint.sections.length) {
                this._blueprint.sections.push({ id: 'main', title: 'SVG Controls', icon: 'ph-sliders', basic: true });
            }
            return this._blueprint.sections[0].id;
        },

        _createInputForBehavior: function (origId, catEntry) {
            const scope = this._partScope(origId);
            const first = scope.behaviors.find(b => b.target === origId && b.input);
            const related = first && scope.inputs.find(i => i.id === first.input);
            const secId = scope === this._blueprint ? (related?.section || this._ensureSection()) : 'default';
            const cleanBase = origId.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
            const suffix = catEntry.type === 'text' ? 'Value' : (catEntry.type === 'graph' ? 'Data' : (catEntry.type === 'image' ? 'Image' : catEntry.title.split(' ')[0]));
            const label = cleanBase + ' ' + suffix;
            let id = toCamelId(label, 'value');
            const used = new Set(scope.inputs.concat(scope.colors, scope.actions).map(i => i.id));
            let n = 2;
            while (used.has(id)) { id = toCamelId(label, 'value') + n; n += 1; }
            const inp = {
                id: id,
                section: secId,
                type: catEntry.defaultInputType || 'number',
                label: label,
                default: catEntry.defaultVal,
                basic: true
            };
            if (inp.type === 'number') {
                inp.min = 0;
                inp.max = catEntry.type === 'flow' ? 5000 : 100;
                inp.step = 1;
            }
            scope.inputs.push(inp);
            if (scope === this._blueprint) this._previewValues[inp.id] = inp.default;
            return inp.id;
        },

        _createActionForShape: function (origId) {
            const scope = this._partScope(origId);
            const first = scope.behaviors.find(b => b.target === origId && b.input);
            const related = first && scope.inputs.find(i => i.id === first.input);
            const secId = scope === this._blueprint ? (related?.section || this._ensureSection()) : 'default';
            const cleanBase = origId.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
            let id = toCamelId(cleanBase + 'Tap', 'tapAction');
            const used = new Set(scope.inputs.concat(scope.colors, scope.actions).map(i => i.id));
            let n = 2;
            while (used.has(id)) { id = toCamelId(cleanBase + 'Tap', 'tapAction') + n; n += 1; }
            scope.actions.push({
                id: id,
                section: secId,
                label: cleanBase + ' Tap',
                mode: 'toggle',
                actionType: 'toggle',
                basic: true
            });
            return id;
        },

        _paintBehaviorPicker: function (origId) {
            const scope = this._partScope(origId);
            const selNode = (this._runtimeCtx && this._runtimeCtx.idMap) ? this._runtimeCtx.idMap[origId] : null;
            const selTag = selNode && selNode.nodeName ? selNode.nodeName.toLowerCase() : '';
            const targetBehaviors = (scope.behaviors || []).filter((b) => b.target === origId);
            const attachedCountByType = {};
            const firstIdxByType = {};
            targetBehaviors.forEach((b, idx) => {
                attachedCountByType[b.type] = (attachedCountByType[b.type] || 0) + 1;
                if (firstIdxByType[b.type] === undefined) firstIdxByType[b.type] = idx;
            });

            this._cleanupTrackedControls(this._inspectorEl);
            this._inspectorEl.textContent = '';
            this._inspectorEl.appendChild(el('div', 'svg-studio-note', 'Choose how ' + this._partLabel(origId) + ' reacts. You can stack compatible behaviors.'));
            const body = el('div', 'svg-studio-behavior-picker');

            const hasAnim = !!(selNode && typeof SmartSvgWidget !== 'undefined' && typeof SmartSvgWidget._getAnimatedNodes === 'function' && SmartSvgWidget._getAnimatedNodes(selNode).length > 0);
            const GEOM_PATH_TAGS = { path: true, line: true, polyline: true, polygon: true, circle: true, ellipse: true, rect: true };
            const groups = [
                { title: 'Show data', types: ['text', 'image', 'graph'] },
                { title: 'Change look', types: ['color', 'progress', 'opacity', 'visibility', 'state'] },
                { title: 'Move', types: ['rotate', 'spin', 'flow', 'animation', 'slider'] },
                { title: 'React to taps', types: ['action'] }
            ];

            let hiddenBehaviors = 0;
            groups.forEach((group) => {
                const grid = el('div', 'svg-studio-behavior-grid');
                BEHAVIOR_CATALOG.filter((cat) => group.types.indexOf(cat.type) !== -1).forEach((cat) => {
                const count = attachedCountByType[cat.type] || 0;
                const needsAnimation = cat.animatedOnly && !hasAnim && count === 0;
                const isSingleActive = count > 0 && !!SINGLE_INSTANCE_BEHAVIORS[cat.type];
                const isTextOnlyBad = cat.type === 'text' && selTag && selTag !== 'text';
                const isPathOnlyBad = cat.pathOnly && selTag && !GEOM_PATH_TAGS[selTag];
                const isNoTextBad = cat.noTextTag && (selTag === 'text' || selTag === 'tspan' ||
                    (cat.type === 'image' && !['rect','circle','ellipse','path','image'].includes(selTag)));
                const isWrongTag = needsAnimation || isTextOnlyBad || isPathOnlyBad || isNoTextBad;
                if (isWrongTag) {
                    hiddenBehaviors += 1;
                    return;
                }

                const card = el('button', 'svg-studio-behavior-card' + (count > 0 ? ' is-active-beh' : ''));
                card.type = 'button';
                card.appendChild(el('i', 'ph-bold ' + cat.icon));

                const txt = el('div', 'svg-studio-behavior-text');
                const tRow = el('div', 'svg-studio-behavior-title-row');
                tRow.appendChild(el('div', 'svg-studio-behavior-title', cat.title));
                if (count > 0) {
                    const badgeTxt = isSingleActive
                        ? 'Active'
                        : ('Active' + (count > 1 ? ' (' + count + ')' : '') + ' · + Add');
                    tRow.appendChild(el('span', 'svg-studio-beh-badge is-active', badgeTxt));
                }
                txt.appendChild(tRow);
                txt.appendChild(el('div', 'svg-studio-behavior-desc', cat.desc));
                card.appendChild(txt);

                card.onclick = () => {
                    this._behaviorPickerFor = null;
                    if (isSingleActive) {
                        this._flashBehIndex = firstIdxByType[cat.type];
                        this._renderInspector();
                        this._showToast('Opened ' + cat.title);
                        return;
                    }
                    this._startDraft(origId, cat);
                };
                grid.appendChild(card);
                });
                if (!grid.childElementCount) return;
                body.appendChild(el('div', 'svg-studio-note', group.title));
                body.appendChild(grid);
            });
            if (hiddenBehaviors) {
                body.appendChild(el('div', 'svg-studio-note', 'Behaviors that do not fit this layer are hidden.'));
            }

            this._inspectorEl.appendChild(body);
            this._inspectorEl.appendChild(this._button('Cancel', 'cancelDraft', () => {
                this._behaviorPickerFor = null;
                this._renderInspector();
            }));
        },

        _startDraft: function (id, cat, preset, replacing) {
            if (this._draft) {
                this._zoneCarry = null;
                return;
            }
            this._behaviorPickerFor = null;
            const source = this._partScope(id);
            this._spacingGhost?.remove();
            this._pickerTarget = null;
            this._draft = {
                id, cat, preset, original: this._blueprint, values: cloneJson(this._previewValues),
                row: this._blueprint.repeaters.indexOf(source), replace: source.behaviors.indexOf(replacing),
                tap: 'toggle', collapsed: this._testBenchCollapsed
            };
            if (this._zoneCarry) {
                this._draft.zone = this._zoneCarry;
                this._zoneCarry = null;
            }
            this._testBenchCollapsed = false;
            this._setDraftMode(true);
            this._draftChoice();
        },

        _setDraftMode: function (on) {
            if (this._root) {
                this._root.querySelectorAll('.svg-studio-header,.svg-studio-banner,.svg-studio-layers,.svg-studio-center').forEach((n) => {
                    n.inert = false;
                });
            }
            if (on) {
                if (this._drawZoneMode) this._setDrawZoneMode(false);
                if (this._drawPathMode) this._setDrawPathMode(false);
                if (this._boxSelectMode) this._setBoxSelectMode(false);
                if (this._testTapMode) {
                    this._testTapMode = false;
                    if (this._btnTestTap) this._btnTestTap.classList.remove('is-pressed');
                }
            }
            this._syncCanvasChrome();
        },

        _draftPanel: function (title) {
            this._cleanupTrackedControls(this._inspectorEl);
            const group = this._makeControlGroup({ title, icon: this._draft.cat.icon, collapsible: false, isBehavior: true });
            this._inspectorEl.replaceChildren(group.group);
            this._inspectorEl.scrollTop = 0;
            group.content.appendChild(el('div', 'svg-studio-note', this._partLabel(this._draft.id) + ' · Preview Only'));
            if (this._draft && this._draft.zone) {
                group.content.appendChild(el('div', 'svg-studio-note', 'Drag the zone on the drawing to move or resize it before you apply.'));
            }
            return group.content;
        },

        _draftChoice: function () {
            const d = this._draft;
            this._blueprint = cloneJson(d.original);
            this._previewValues = cloneJson(d.values);
            this._mountPreviewSvg();
            this._renderTestBench();
            const scope = this._blueprint.repeaters[d.row] || this._blueprint;
            const action = d.cat.type === 'action';
            const kind = action ? d.tap : d.preset === 'warning' ? 'number' : d.preset || d.cat.type;
            const host = this._draftPanel(d.preset === 'warning' ? 'Add Color Warning' : d.cat.title);
            if (action) {
                const modes = { toggle: 'Toggle (On / Off)', step: 'Step Value (+/-)', topic: 'Send Topic', page: 'Go to Page', url: 'Open URL' };
                host.appendChild(this._labeledField('Tap Action', this._makeSelect(Object.entries(modes).map(([value, text]) => ({ value, text })), d.tap, v => {
                    d.tap = v;
                    this._draftChoice();
                })));
                if (!['toggle', 'step'].includes(d.tap)) {
                    host.appendChild(el('div', 'svg-studio-note', 'Set the destination in the dashboard sidebar after saving.'));
                    host.appendChild(this._button('Add Action', 'connect', () => this._previewDraft(''), 'ph-plus', true));
                    host.appendChild(this._button('Cancel', 'cancelDraft', () => this._finishDraft(false)));
                    return;
                }
            }
            const compatible = this._fields(scope, kind);
            const linked = new Set(scope.behaviors.filter(b => b.target === d.id).map(b => b.input));
            compatible.sort((a, b) => Number(linked.has(b.value)) - Number(linked.has(a.value)));
            if (compatible.length && d.replace < 0) {
                host.appendChild(el('div', 'control-label', action ? 'Update Field' : 'Use Value From'));
                const featured = compatible.length > 5 ? compatible.filter(o => linked.has(o.value)).slice(0, 3) : compatible;
                for (const option of featured) {
                    const i = option.field;
                    const owner = this._blueprint.inputs.includes(i) ? this._blueprint : scope;
                    const uses = this._uses(i, owner);
                    const labels = [...new Set(uses.map(u => this._partLabel(u.b.target)))];
                    const range = i.type === 'number' ? ' · ' + (i.min ?? 0) + ' to ' + (i.max ?? 100) : '';
                    const preview = this._previewValue(scope, option.value, i.default);
                    const use = this._button('Use ' + option.text, 'connect', () => this._previewDraft(option.value), 'ph-link', linked.has(option.value));
                    use.classList.add('svg-studio-choice');
                    host.appendChild(use);
                    host.appendChild(el('div', 'svg-studio-note', 'Value ' + String(preview ?? '').slice(0, 40) + range +
                        (labels.length ? ' · Used by ' + labels.join(', ') : ' · Unused')));
                }
            }
            if (compatible.length > 5 && d.replace < 0) {
                const choices = [{ value: '', text: 'Choose a Field' }, ...compatible];
                host.appendChild(this._labeledField('Use Value From', this._makeSelect(choices, '', value => {
                    if (value) this._previewDraft(value);
                })));
            }
            const fresh = this._details(scope === this._blueprint ? 'Create Field' : 'Create Field for Each Item', 'connect');
            fresh.open = !compatible.length || d.replace >= 0;
            const label = this._makeInput('text', this._partLabel(d.id) + (action ? ' State' : d.preset === 'warning' ? ' Level' : ''));
            fresh.appendChild(this._labeledField('Field Name', label));
            const type = action ? (d.tap === 'step' ? 'number' : 'boolean') : d.preset === 'label' ? 'text' : d.cat.defaultInputType;
            const options = this._fieldTypes(kind).map(value => ({ value, text: ({ boolean: 'On / Off', select: 'Dropdown' })[value] || this._partLabel(value) }));
            let chosen = type;
            if (options.length > 1) fresh.appendChild(this._labeledField('Field Type', this._makeSelect(options, type, v => chosen = v)));
            fresh.appendChild(this._button('Create Field', 'connect', () => {
                if (!label.value.trim()) { label.focus(); return; }
                this._previewDraft('', { label: label.value.trim(), type: chosen });
            }, 'ph-plus', true));
            host.appendChild(fresh);
            if (action) host.appendChild(this._button('External Topic Only', 'connect', () => this._previewDraft('')));
            host.appendChild(this._button('Cancel', 'cancelDraft', () => this._finishDraft(false)));
        },

        _previewDraft: function (ref, create) {
            const d = this._draft;
            const bp = this._blueprint;
            const scope = bp.repeaters[d.row] || bp;
            const tag = this._runtimeCtx.idMap[d.id]?.localName;
            const host = this._draftPanel(d.cat.title);
            const local = scope !== bp;
            if (create) {
                const cat = { ...d.cat, defaultInputType: create.type };
                cat.defaultVal = create.type === 'boolean' ? true : create.type === 'color' ? '@accent' :
                    create.type === 'image' ? '' : create.type === 'select' ? 'on' :
                    create.type === 'number' ? (typeof d.cat.defaultVal === 'number' ? d.cat.defaultVal : 50) :
                    tag === 'text' ? this._runtimeCtx.idMap[d.id].textContent : String(d.cat.defaultVal ?? '');
                ref = this._createInputForBehavior(d.id, cat);
                const field = scope.inputs.find(i => i.id === ref);
                field.label = create.label;
                if (field.type === 'select') field.options = [{ value: 'on', text: 'On' }, { value: 'off', text: 'Off' }];
                if (!local && d.preset === 'label') {
                    if (!bp.sections.some(s => s.id === 'labels')) bp.sections.push({ id: 'labels', title: 'Labels', icon: 'ph-text-aa', basic: true });
                    field.section = 'labels';
                }
            }
            const input = this._fields(scope, d.cat.type, ref).find(o => o.value === ref)?.field;
            const isItem = local && scope.inputs.includes(input);
            const key = this._previewKey(scope, ref);
            const b = d.replace >= 0 ? scope.behaviors[d.replace] : this._defaultBehavior(d.id, d.cat, ref);
            const number = input?.type === 'number';
            const min = input?.min ?? 0, max = input?.max ?? 100, step = input?.step || 1;
            const action = d.cat.type === 'action';
            if (action) {
                delete b.input;
                b.action = this._createActionForShape(d.id);
                const a = scope.actions.find(a => a.id === b.action);
                Object.assign(a, { actionType: d.tap, mode: d.tap, targetInput: ref });
                if (d.tap === 'step') Object.assign(a, { stepMin: min, stepMax: max, stepDelta: step });
                host.appendChild(el('div', 'svg-studio-note', 'Tap · ' + this._partLabel(d.tap)));
            } else {
                b.input = ref;
                if (d.replace < 0) {
                    if (number && 'min' in b) Object.assign(b, { min, max });
                    if (b.type === 'slider') b.step = step;
                    if (b.type === 'progress' && tag === 'rect') b.mode = 'fill';
                    if (b.type === 'text' && !number) delete b.decimals;
                    if (b.type === 'color' && !number) b.stops = [];
                    if (b.type === 'state' && input?.type === 'select') b.values = [input.default];
                }
            }
            if (input) host.appendChild(el('strong', 'text-xs', (isItem ? 'Each Item / ' : local ? 'Shared / ' : '') + input.label));
            if (d.replace < 0) scope.behaviors.push(b);
            d.index = scope.behaviors.filter(x => x.target === d.id).indexOf(b);
            const refresh = () => {
                this._mountPreviewSvg();
                this._renderTestBench();
                this._syncOverlays();
            };
            if (create && !local) {
                const def = this._defaultEditor(input, v => {
                    input.default = v;
                    this._previewValues[ref] = v;
                    refresh();
                });
                host.appendChild(this._labeledField('Default Value', def));
            }
            const apply = this._button('Apply', 'applyDraft', () => this._finishDraft(true), 'ph-check', true);
            if (d.preset === 'warning') {
                const previous = scope.behaviors.filter(other => other !== b && other.target === d.id && other.type === 'color' && (other.property || 'fill') !== 'stroke');
                if (previous.length) {
                    host.appendChild(el('div', 'svg-studio-note', 'This replaces the current fill color rule. Cancel to keep it.'));
                    for (const old of previous) {
                        if (old.property === 'both') old.property = 'stroke';
                        else scope.behaviors.splice(scope.behaviors.indexOf(old), 1);
                    }
                    d.index = scope.behaviors.filter(x => x.target === d.id).indexOf(b);
                }
                b.smooth = false;
                b.stops = [{ value: min, color: '@danger' }, { value: Number((min + (max - min) / 5).toFixed(6)), color: '@accent' }];
                const threshold = this._makeInput('number', b.stops[1].value);
                threshold.step = 'any';
                host.appendChild(this._labeledField('Below This Value', threshold));
                const colors = el('div', 'svg-studio-grid-2');
                b.stops.forEach((stop, i) => {
                    const mount = el('div');
                    this._makeColorPicker({ mountEl: mount, getRaw: () => stop.color, setValue: v => {
                        stop.color = v;
                        if (local) this._mountPreviewSvg();
                        else this._refreshPreviewRuntime();
                    } });
                    colors.appendChild(this._labeledField(i ? 'Otherwise' : 'Below', mount));
                });
                host.appendChild(colors);
                const tests = el('div', 'svg-studio-grid-2');
                const rebuildTests = () => {
                    tests.replaceChildren();
                    const n = threshold.valueAsNumber;
                    apply.hidden = !(n > min && n <= max);
                    if (apply.hidden) {
                        tests.appendChild(el('span', 'svg-studio-note', 'Choose a value above ' + min + ' and up to ' + max + '.'));
                        return;
                    }
                    b.stops[1].value = n;
                    for (const val of [Math.max(min, Number((n - step).toFixed(6))), n]) {
                        tests.appendChild(this._button('Try ' + val + (input.label.includes('%') ? '%' : ''), 'tryValue', () => {
                            this._previewValues[key] = val;
                            this._renderTestBench();
                            this._refreshPreviewRuntime();
                            this._syncOverlays();
                        }));
                    }
                };
                rebuildTests();
                threshold.oninput = () => {
                    rebuildTests();
                    if (local) this._mountPreviewSvg();
                    else this._refreshPreviewRuntime();
                };
                host.appendChild(tests);
            }
            refresh();
            const actions = el('div', 'svg-studio-grid-2');
            actions.append(this._button('Cancel', 'cancelDraft', () => this._finishDraft(false)), apply);
            host.append(this._button('Back', 'connect', () => this._draftChoice(), 'ph-arrow-left'), actions);
        },

        _finishDraft: function (apply) {
            const d = this._draft;
            if (!d) return;
            const next = this._blueprint, values = this._previewValues;
            this._blueprint = d.original;
            this._previewValues = d.values;
            this._draft = null;
            this._testBenchCollapsed = d.collapsed;
            this._setDraftMode(false);
            const markup = this._cleanMarkup;
            if (d.zone) {
                this._cleanMarkup = d.zone.markup;
                this._setSelection(d.zone.selection);
                if (!apply) {
                    this._showClickZones = d.zone.zones;
                    this._btnShowZones.classList.toggle('is-pressed', d.zone.zones);
                }
            }
            if (apply) {
                this._pushUndo();
                if (d.zone) {
                    this._cleanMarkup = markup;
                    this._setSelection([d.id]);
                }
                this._blueprint = next;
                this._previewValues = values;
                this._flashBehIndex = d.index;
            }
            this._renderAll();
        },

        _defaultBehavior: function (origId, cat, inputId) {
            const beh = { target: origId, type: cat.type, input: inputId };
            if (cat.type === 'text') {
                beh.decimals = 1;
                beh.suffix = '';
                beh.anchor = 'middle';
            } else if (cat.type === 'color') {
                beh.property = 'fill';
                beh.smooth = true;
                beh.stops = [
                    { value: 0, color: '@accent' },
                    { value: 50, color: '@success' },
                    { value: 100, color: '@danger' }
                ];
            } else if (cat.type === 'progress') {
                beh.mode = 'stroke';
                beh.direction = 'up';
                beh.min = 0;
                beh.max = 100;
            } else if (cat.type === 'rotate') {
                beh.min = 0;
                beh.max = 100;
                beh.from = -120;
                beh.to = 120;
                const elNode = this._runtimeCtx && this._runtimeCtx.idMap ? this._runtimeCtx.idMap[origId] : null;
                if (elNode && typeof elNode.getBBox === 'function') {
                    const b = elNode.getBBox();
                    beh.pivot = [Math.round((b.x + b.width / 2) * 10) / 10, Math.round((b.y + b.height / 2) * 10) / 10];
                }
            } else if (cat.type === 'spin') {
                beh.rpm = 30;
                beh.reverse = false;
            } else if (cat.type === 'flow') {
                beh.maxValue = 5000;
                beh.deadband = 10;
                beh.dash = '8 6';
                beh.speed = 2;
            } else if (cat.type === 'visibility') {
                beh.invert = false;
            } else if (cat.type === 'opacity') {
                beh.min = 0;
                beh.max = 100;
                beh.minOpacity = 0;
                beh.maxOpacity = 1;
            } else if (cat.type === 'state') {
                beh.values = ['home'];
                beh.isDefault = false;
            } else if (cat.type === 'animation') {
                beh.min = 0;
                beh.max = 100;
                beh.reverse = false;
            } else if (cat.type === 'slider') {
                beh.knob = '';
                beh.min = 0;
                beh.max = 100;
                beh.step = 1;
                beh.reverse = false;
                beh.sendMode = 'release';
                beh.hitWidth = 28;
            } else if (cat.type === 'graph') {
                beh.style = 'area';
                beh.smooth = true;
                beh.strokeWidth = 2.2;
                beh.fillOpacity = 0.32;
                beh.barRadius = 3;
                beh.barGap = 4;
                beh.showEndDot = true;
                beh.zeroLine = false;
                beh.seriesIndex = 0;
            } else if (cat.type === 'image') {
                beh.fit = 'cover';
                beh.clip = true;
                beh.fallback = '';
            }

            return beh;
        },

        _buildBehaviorCard: function (beh, index) {
            const scope = this._partScope(beh.target);
            const cat = BEHAVIOR_CATALOG.find((c) => c.type === beh.type) || { title: beh.type, icon: 'ph-sliders' };
            const hActs = el('div', 'flex items-center gap-1 svg-studio-compact-bar');
            const btnDel = el('button', 'btn-tool btn-tool-icon-only tfe-btn-danger');
            btnDel.type = 'button';
            btnDel.title = 'Remove this behavior';
            btnDel.appendChild(el('i', 'ph-bold ph-trash'));
            btnDel.onclick = (e) => {
                e.stopPropagation();
                this._pushUndo();
                scope.behaviors = scope.behaviors.filter((item) => item !== beh);
                this._mountPreviewSvg();
                this._renderLayersTree();
                this._renderInspector();
                this._syncOverlays();
            };
            hActs.appendChild(btnDel);

            const key = 'behavior-' + beh.target + '-' + index;
            if (this._flashBehIndex !== null) this._sectionCollapsed[key] = this._flashBehIndex !== index;
            const grpObj = this._makeControlGroup({
                title: this._behaviorTitle(beh, scope),
                key,
                icon: cat.icon,
                rightActions: hActs,
                isBehavior: true,
                collapsible: true,
                defaultCollapsed: this._flashBehIndex !== index
            });
            const card = grpObj.content;

            const updateBeh = () => {
                grpObj.titleEl.querySelector('span').textContent = this._behaviorTitle(beh, scope);
                this._highlightFields();
                if (scope !== this._blueprint) { this._mountPreviewSvg(); this._syncOverlays(); return; }
                if (this._runtimeCtx) this._runtimeCtx.behaviorCache = {};
                this._refreshPreviewRuntime();
                this._syncOverlays();
            };

            if (beh.type === 'action') {
                const slotRow = el('div', 'flex items-end gap-2');
                const actOpts = (scope.actions || []).map((a) => ({ value: a.id, text: a.label || a.id }));
                const sel = this._makeSelect(actOpts, beh.action, (v) => {
                    this._pushUndo();
                    beh.action = v;
                    updateBeh();
                    this._renderInspector();
                });
                const selWrap = this._labeledField('Tap Action', sel);
                selWrap.style.flex = '1';
                slotRow.appendChild(selWrap);

                const btnNewAct = el('button', 'btn-tool', '+ New');
                btnNewAct.type = 'button';
                btnNewAct.title = 'Create a dedicated Tap Action slot for this part';
                btnNewAct.onclick = () => {
                    this._pushUndo();
                    beh.action = this._createActionForShape(beh.target);
                    updateBeh();
                    this._renderInspector();
                };
                slotRow.appendChild(btnNewAct);
                card.appendChild(slotRow);

                const actObj = (scope.actions || []).find((a) => a.id === beh.action);
                if (actObj) {
                    const gAct = el('div', 'svg-studio-grid-2');
                    const lblInp = this._makeInput('text', actObj.label || actObj.id, (v) => {
                        this._pushUndo();
                        actObj.label = v.trim() || actObj.id;
                        this._isDirty = true;
                        this._syncDirtyUi();
                        this._syncOverlays();
                    }, (v) => {
                        this._pushUndo();
                        actObj.label = v;
                        grpObj.titleEl.querySelector('span').textContent = this._behaviorTitle(beh, scope);
                        this._isDirty = true;
                        this._syncDirtyUi();
                        this._syncOverlays();
                    });
                    gAct.appendChild(this._labeledField('Action Label', lblInp));

                    const curType = actObj.actionType || actObj.mode || 'topic';
                    const modeSel = this._makeSelect([
                        { value: 'toggle', text: 'Toggle (On / Off)' },
                        { value: 'step', text: 'Step Value (+/-)' },
                        { value: 'topic', text: 'Send Topic' },
                        { value: 'page', text: 'Go to Page' },
                        { value: 'url', text: 'Open URL' }
                    ], curType === 'push' ? 'topic' : curType, (v) => {
                        this._pushUndo();
                        actObj.actionType = v;
                        actObj.mode = v;
                        if (!['step', 'toggle'].includes(v) || !this._fields(scope, v).some(o => o.value === actObj.targetInput)) {
                            actObj.targetInput = '';
                        }
                        if (v === 'step' && actObj.stepDelta === undefined) {
                            actObj.stepDelta = 1;
                            actObj.stepMin = 0;
                            actObj.stepMax = 100;
                        }
                        this._isDirty = true;
                        this._syncDirtyUi();
                        this._renderInspector();
                    });
                    gAct.appendChild(this._labeledField('Tap Mode', modeSel));
                    card.appendChild(gAct);
                    card.appendChild(this._makeCheckbox('Require Confirmation', !!actObj.defaultConfirm, v => {
                        this._pushUndo();
                        actObj.defaultConfirm = v;
                    }));

                    if (curType === 'toggle') {
                        const payloads = el('div', 'svg-studio-grid-2');
                        payloads.appendChild(this._labeledField('Payload On', this._makeInput('text', actObj.defaultPayloadOn != null ? actObj.defaultPayloadOn : 'true', (v) => {
                            this._pushUndo();
                            actObj.defaultPayloadOn = v;
                        })));
                        payloads.appendChild(this._labeledField('Payload Off', this._makeInput('text', actObj.defaultPayloadOff != null ? actObj.defaultPayloadOff : 'false', (v) => {
                            this._pushUndo();
                            actObj.defaultPayloadOff = v;
                        })));
                        card.appendChild(payloads);
                    }

                    if (curType === 'toggle' || curType === 'step') {
                        const targetOpts = [{ value: '', text: 'External Topic Only' }, ...this._fields(scope, curType, actObj.targetInput)];
                        card.appendChild(this._labeledField('Update Field', this._makeSelect(targetOpts, actObj.targetInput || '', (v) => {
                            this._pushUndo();
                            actObj.targetInput = v;
                            this._highlightFields();
                            this._isDirty = true;
                            this._syncDirtyUi();
                        })));
                    }

                    if (curType === 'step') {
                        const gStep = el('div', 'svg-studio-grid-3');
                        const markStepDirty = () => {
                            this._isDirty = true;
                            this._syncDirtyUi();
                        };
                        gStep.appendChild(this._labeledField('Step (+/-)', this._makeInput('number', actObj.stepDelta != null ? actObj.stepDelta : 1, (v) => { this._pushUndo(); actObj.stepDelta = Number(v); markStepDirty(); })));
                        gStep.appendChild(this._labeledField('Min', this._makeInput('number', actObj.stepMin != null ? actObj.stepMin : 0, (v) => { this._pushUndo(); actObj.stepMin = Number(v); markStepDirty(); })));
                        gStep.appendChild(this._labeledField('Max', this._makeInput('number', actObj.stepMax != null ? actObj.stepMax : 100, (v) => { this._pushUndo(); actObj.stepMax = Number(v); markStepDirty(); })));
                        card.appendChild(gStep);
                    }
                }
                return grpObj.group;
            }

            const inpOpts = this._fields(scope, beh.type, beh.input);
            if (!beh.input) inpOpts.unshift({ value: '', text: 'Choose a Field' });
            const selInp = this._makeSelect(inpOpts, beh.input, (v) => {
                this._pushUndo();
                beh.input = v;
                if (beh.type === 'color' && inpOpts.find(i => i.value === v)?.field?.type === 'color') beh.stops = [];
                this._mountPreviewSvg();
                this._renderInspector();
                this._renderTestBench();
                this._syncOverlays();
            });
            card.appendChild(this._labeledField('Use Value From', selInp));
            const input = inpOpts.find(o => o.value === beh.input)?.field;
            const row = el('div', 'svg-studio-suggestions');
            if (input) {
                const owner = this._blueprint.inputs.includes(input) ? this._blueprint : scope;
                const count = this._uses(input, owner).length;
                row.appendChild(this._button('Field Settings · ' + count + (count === 1 ? ' use' : ' uses'), 'uses', () => {
                    if (owner === this._blueprint) this._showSettings(input.id);
                    else { this._setSelection([scope.templateId]); this._renderVisualAll(); }
                }, 'ph-link'));
            }
            row.appendChild(this._button('Create Field', 'connect', () => this._startDraft(beh.target, cat, '', beh), 'ph-plus'));
            card.appendChild(row);

            const more = this._details('More Options', 'options');
            const extra = (label, key, fallback, type = 'number') => {
                const ctrl = this._editValue(type, beh[key] ?? fallback, v => {
                    this._pushUndo();
                    if (v === '' || (type === 'number' && !Number.isFinite(v))) delete beh[key];
                    else beh[key] = v;
                    updateBeh();
                });
                more.appendChild(this._labeledField(label, ctrl));
            };

            // Behavior-specific plain-English fields
            const appendDynamicBoundsFields = (targetCard, bObj, onUpdate) => {
                const numInputOpts = [{ value: '', text: 'Static (use number above)' }];
                const allInputs = this._fields(scope, 'number').map(o => ({ id: o.value, label: o.text, type: 'number' }));
                allInputs.forEach((inp) => {
                    if (inp && inp.type === 'number' && inp.id && inp.id !== bObj.input) {
                        numInputOpts.push({ value: inp.id, text: (inp.label || inp.id) + ' (' + inp.id + ')' });
                    }
                });
                const gBounds = el('div', 'svg-studio-grid-2');
                gBounds.appendChild(this._labeledField('Minimum From Field', this._makeSelect(numInputOpts, bObj.minInput || '', (v) => {
                    this._pushUndo();
                    if (v) bObj.minInput = v;
                    else delete bObj.minInput;
                    onUpdate();
                })));
                gBounds.appendChild(this._labeledField('Maximum From Field', this._makeSelect(numInputOpts, bObj.maxInput || '', (v) => {
                    this._pushUndo();
                    if (v) bObj.maxInput = v;
                    else delete bObj.maxInput;
                    onUpdate();
                })));
                targetCard.appendChild(gBounds);
            };

            if (beh.type === 'text') {
                extra('Maximum Text Width', 'maxWidth', '');
                const affixes = el('div', 'svg-studio-grid-2');
                for (const [k, label] of [['prefixInput','Prefix From Field'],['suffixInput','Suffix From Field']]) {
                    const options = [{ value: '', text: 'Fixed Text' }, ...this._fields(scope, 'affix', beh[k])];
                    affixes.appendChild(this._labeledField(label, this._makeSelect(options, beh[k] || '', v => {
                        this._pushUndo();
                        if (v) beh[k] = v;
                        else delete beh[k];
                        updateBeh();
                    })));
                }
                more.appendChild(affixes);
                const prefixSpace = this._makeCheckbox('Space After Prefix', beh.prefixSpace !== false, (v) => {
                    this._pushUndo();
                    if (v) delete beh.prefixSpace;
                    else beh.prefixSpace = false;
                    updateBeh();
                });
                const suffixSpace = this._makeCheckbox('Space Before Suffix', beh.suffixSpace === true, (v) => {
                    this._pushUndo();
                    if (v) beh.suffixSpace = true;
                    else delete beh.suffixSpace;
                    updateBeh();
                });
                const textFmt = beh.format ? String(beh.format).toLowerCase().trim() : '';
                const isClockFmt = textFmt === 'mm:ss' || textFmt === 'hh:mm:ss' || textFmt === 'duration';
                card.appendChild(this._labeledField('Format', this._makeSelect([
                    { value: '', text: 'Standard Number / Text' },
                    { value: 'duration', text: 'Clock Duration (m:ss / h:mm:ss)' },
                    { value: 'mm:ss', text: 'Minutes:Seconds (m:ss)' },
                    { value: 'hh:mm:ss', text: 'Hours:Minutes:Seconds (h:mm:ss)' }
                ], isClockFmt ? textFmt : '', (v) => {
                    this._pushUndo();
                    if (v) beh.format = v;
                    else delete beh.format;
                    this._renderInspector();
                    updateBeh();
                })));
                const g2 = el('div', 'svg-studio-grid-2');
                const prefixInp = this._makeInput('text', beh.prefix || '', (v) => { this._pushUndo(); beh.prefix = v; updateBeh(); });
                const suffixInp = this._makeInput('text', beh.suffix || '', (v) => { this._pushUndo(); beh.suffix = v; updateBeh(); });
                const syncAffixSpace = () => {
                    prefixSpace.hidden = !String(prefixInp.value || '').trim();
                    suffixSpace.hidden = !String(suffixInp.value || '').trim();
                };
                prefixInp.addEventListener('input', syncAffixSpace);
                suffixInp.addEventListener('input', syncAffixSpace);
                syncAffixSpace();
                g2.appendChild(this._labeledField('Prefix', prefixInp));
                g2.appendChild(this._labeledField('Suffix (e.g. °C)', suffixInp));
                if (isClockFmt) {
                    g2.appendChild(this._labeledField('Time Unit', this._makeSelect([
                        { value: 's', text: 'Seconds (Default)' },
                        { value: 'ms', text: 'Milliseconds' }
                    ], beh.unit === 'ms' ? 'ms' : 's', (v) => {
                        this._pushUndo();
                        if (v === 'ms') beh.unit = 'ms';
                        else delete beh.unit;
                        updateBeh();
                    })));
                } else {
                    g2.appendChild(this._labeledField('Decimals', this._makeInput('number', beh.decimals != null ? beh.decimals : 1, (v) => { this._pushUndo(); beh.decimals = Number(v); updateBeh(); })));
                }
                g2.appendChild(this._labeledField('Align Text', this._makeSelect([
                    { value: 'start', text: 'Left' },
                    { value: 'middle', text: 'Center' },
                    { value: 'end', text: 'Right' }
                ], beh.anchor || 'middle', (v) => {
                    this._pushUndo();
                    beh.anchor = v;
                    const p = parseSvgDoc(this._cleanMarkup);
                    const n = p ? p.svg.querySelector('[id="' + CSS.escape(beh.target) + '"]') : null;
                    if (n) {
                        n.setAttribute('text-anchor', v);
                        if (n.style) n.style.textAnchor = v;
                        this._cleanMarkup = serializeSvgDoc(p.svg);
                    }
                    updateBeh();
                    this._renderInspector();
                })));
                card.appendChild(g2);
                card.appendChild(prefixSpace);
                card.appendChild(suffixSpace);
                if (!isClockFmt) {
                    more.appendChild(this._makeCheckbox('Keep Trailing Zeros', !!beh.keepTrailingZeros, v => {
                        this._pushUndo();
                        beh.keepTrailingZeros = v;
                        updateBeh();
                    }));
                    card.appendChild(this._makeCheckbox('Shorten large numbers (1.2k, 3.4M)', beh.abbreviate === true, (v) => { this._pushUndo(); beh.abbreviate = v; updateBeh(); }));
                }
            } else if (beh.type === 'color') {
                const propSel = this._makeSelect([
                    { value: 'fill', text: 'Fill Color' },
                    { value: 'stroke', text: 'Stroke / Line Color' },
                    { value: 'both', text: 'Both Fill & Stroke' }
                ], beh.property || 'fill', (v) => { this._pushUndo(); beh.property = v; updateBeh(); });
                card.appendChild(this._labeledField('Apply To', propSel));
                const useStops = Array.isArray(beh.stops) && beh.stops.length > 0;
                const numericColor = !input || input.type !== 'color';
                if (numericColor) card.appendChild(this._makeCheckbox('Use Color Threshold Ranges', useStops, (v) => {
                    this._pushUndo();
                    beh.stops = v ? [{ value: 0, color: '@accent' }, { value: 50, color: '@success' }, { value: 100, color: '@danger' }] : [];
                    this._renderInspector();
                    updateBeh();
                }));
                if (numericColor && useStops) {
                    card.appendChild(this._makeCheckbox('Blend smoothly between stops', beh.smooth === true, (v) => { this._pushUndo(); beh.smooth = v; updateBeh(); }));
                    beh.stops.forEach((st, idx) => {
                        const sRow = el('div', 'svg-studio-stop-row');
                        const valInp = this._makeInput('number', st.value, (v) => { this._pushUndo(); st.value = Number(v); updateBeh(); });
                        const colMount = el('div');
                        colMount.style.minWidth = '0';
                        this._makeColorPicker({
                            mountEl: colMount,
                            title: 'Stop Color (Theme or Custom)',
                            getRaw: () => st.color || '@accent',
                            setValue: (rawVal, _skipReload, commitSource) => {
                                if (commitSource !== 'slider') this._pushUndo();
                                st.color = rawVal || '@accent';
                                updateBeh();
                            }
                        });
                        const rm = el('button', 'btn-tool btn-tool-icon-only tfe-btn-danger');
                        rm.type = 'button';
                        rm.title = 'Remove stop';
                        rm.appendChild(el('i', 'ph-bold ph-x'));
                        rm.onclick = () => {
                            this._pushUndo();
                            beh.stops.splice(idx, 1);
                            this._renderInspector();
                            updateBeh();
                        };
                        sRow.appendChild(valInp);
                        sRow.appendChild(colMount);
                        sRow.appendChild(rm);
                        card.appendChild(sRow);
                    });
                    const addStop = el('button', 'btn-tool', '+ Add Range Stop');
                    addStop.type = 'button';
                    addStop.onclick = () => {
                        this._pushUndo();
                        beh.stops.push({ value: 100, color: '@warning' });
                        this._renderInspector();
                        updateBeh();
                    };
                    card.appendChild(addStop);
                }
            } else if (beh.type === 'progress') {
                const g2 = el('div', 'svg-studio-grid-2');
                g2.appendChild(this._labeledField('Style', this._makeSelect([
                    { value: 'stroke', text: 'Ring / Line Progress' },
                    { value: 'fill', text: 'Liquid Fill Reveal' }
                ], beh.mode || 'stroke', (v) => {
                    this._pushUndo();
                    beh.mode = v;
                    this._mountPreviewSvg();
                    this._renderInspector();
                })));
                if (beh.mode === 'fill') {
                    g2.appendChild(this._labeledField('Fill Direction', this._makeSelect([
                        { value: 'up', text: 'Bottom to Top' },
                        { value: 'down', text: 'Top to Bottom' },
                        { value: 'right', text: 'Left to Right' },
                        { value: 'left', text: 'Right to Left' }
                    ], beh.direction || 'up', (v) => { this._pushUndo(); beh.direction = v; updateBeh(); })));
                } else {
                    g2.appendChild(this._makeCheckbox('Reverse Direction', !!beh.reverse, v => {
                        this._pushUndo();
                        beh.reverse = v;
                        updateBeh();
                    }));
                }
                g2.appendChild(this._labeledField('Minimum Value', this._makeInput('number', beh.min != null ? beh.min : 0, (v) => { this._pushUndo(); beh.min = Number(v); updateBeh(); })));
                g2.appendChild(this._labeledField('Maximum Value', this._makeInput('number', beh.max != null ? beh.max : 100, (v) => { this._pushUndo(); beh.max = Number(v); updateBeh(); })));
                card.appendChild(g2);
                appendDynamicBoundsFields(card, beh, updateBeh);
            } else if (beh.type === 'rotate') {
                const g2 = el('div', 'svg-studio-grid-2');
                g2.appendChild(this._labeledField('Min Value', this._makeInput('number', beh.min != null ? beh.min : 0, (v) => { this._pushUndo(); beh.min = Number(v); updateBeh(); })));
                g2.appendChild(this._labeledField('Max Value', this._makeInput('number', beh.max != null ? beh.max : 100, (v) => { this._pushUndo(); beh.max = Number(v); updateBeh(); })));
                g2.appendChild(this._labeledField('Start Angle (°)', this._makeInput('number', beh.from != null ? beh.from : -120, (v) => { this._pushUndo(); beh.from = Number(v); updateBeh(); })));
                g2.appendChild(this._labeledField('End Angle (°)', this._makeInput('number', beh.to != null ? beh.to : 120, (v) => { this._pushUndo(); beh.to = Number(v); updateBeh(); })));
                card.appendChild(g2);
                card.appendChild(this._buildPivotHelper(beh, updateBeh));
            } else if (beh.type === 'spin') {
                if (input?.type === 'number') {
                    extra('Stopped At', 'min', 0);
                    extra('Full Speed At', 'max', 100);
                }
                card.appendChild(this._labeledField('Spin Speed (RPM)', this._makeInput('number', beh.rpm != null ? beh.rpm : 30, (v) => { this._pushUndo(); beh.rpm = Number(v); updateBeh(); })));
                card.appendChild(this._makeCheckbox('Reverse Spin Direction', beh.reverse === true, (v) => { this._pushUndo(); beh.reverse = v; updateBeh(); }));
                card.appendChild(this._buildPivotHelper(beh, updateBeh));
            } else if (beh.type === 'flow') {
                const g2 = el('div', 'svg-studio-grid-2');
                g2.appendChild(this._labeledField('Full Speed Value', this._makeInput('number', beh.maxValue != null ? beh.maxValue : 5000, (v) => { this._pushUndo(); beh.maxValue = Number(v); updateBeh(); })));
                g2.appendChild(this._labeledField('Base Speed', this._makeInput('number', beh.speed != null ? beh.speed : 2, (v) => { this._pushUndo(); beh.speed = Number(v); updateBeh(); })));
                card.appendChild(g2);
                extra('Stop Below', 'deadband', 0.01);
                extra('Dash and Gap', 'dash', '8 6', 'text');
                extra('Idle Opacity', 'idleOpacity', 0.3);
                card.appendChild(this._makeCheckbox('Reverse Flow Direction', beh.reverse === true, (v) => { this._pushUndo(); beh.reverse = v; updateBeh(); }));
            } else if (beh.type === 'visibility') {
                const visType = input && input.type;
                if (visType !== 'boolean') extra('Show When Value Equals', 'equals', '', 'text');
                if (visType !== 'text' && visType !== 'select') {
                    card.appendChild(this._makeCheckbox('Invert (Hide when active)', beh.invert === true, (v) => { this._pushUndo(); beh.invert = v; updateBeh(); }));
                }
            } else if (beh.type === 'opacity') {
                const g2 = el('div', 'svg-studio-grid-2');
                g2.appendChild(this._labeledField('Min Value', this._makeInput('number', beh.min != null ? beh.min : 0, (v) => { this._pushUndo(); beh.min = Number(v); updateBeh(); })));
                g2.appendChild(this._labeledField('Max Value', this._makeInput('number', beh.max != null ? beh.max : 100, (v) => { this._pushUndo(); beh.max = Number(v); updateBeh(); })));
                g2.appendChild(this._labeledField('Min Opacity (0-1)', this._makeInput('number', beh.minOpacity != null ? beh.minOpacity : 0, (v) => { this._pushUndo(); beh.minOpacity = Number(v); updateBeh(); })));
                g2.appendChild(this._labeledField('Max Opacity (0-1)', this._makeInput('number', beh.maxOpacity != null ? beh.maxOpacity : 1, (v) => { this._pushUndo(); beh.maxOpacity = Number(v); updateBeh(); })));
                card.appendChild(g2);
            } else if (beh.type === 'state') {
                const valsStr = Array.isArray(beh.values) ? beh.values.join(', ') : String(beh.values || '');
                card.appendChild(this._labeledField('Show When Value Matches (comma separated)', this._makeInput('text', valsStr, (v) => {
                    this._pushUndo();
                    beh.values = v.split(',').map((s) => s.trim()).filter(Boolean);
                    updateBeh();
                })));
                card.appendChild(this._makeCheckbox('Fallback Default State', beh.isDefault === true, (v) => { this._pushUndo(); beh.isDefault = v; updateBeh(); }));
            } else if (beh.type === 'animation') {
                const sharedCount = (scope.behaviors || []).filter((b) => b.type === 'animation' && b.input === beh.input).length;
                if (sharedCount > 1) {
                    const shBadge = el('div', 'svg-studio-dyn-pill', 'Shared by ' + sharedCount + ' animated layers');
                    card.appendChild(shBadge);
                }
                const sMin = beh.min != null ? Number(beh.min) : 0;
                const sMax = beh.max != null ? Number(beh.max) : 100;
                const scrubKey = this._previewKey(scope, beh.input);
                const scrubValue = Number(this._previewValue(scope, beh.input, sMin));
                const curScrubVal = Number.isFinite(scrubValue) ? scrubValue : sMin;
                const scrubWrap = el('div', 'svg-studio-scrub-preview-row');
                const inlineSlider = document.createElement('input');
                inlineSlider.type = 'range';
                inlineSlider.setAttribute('data-ds-scrub-input', scrubKey);
                inlineSlider.min = String(sMin);
                inlineSlider.max = String(sMax);
                inlineSlider.step = String((Math.abs(sMax - sMin) <= 2) ? 0.05 : 1);
                inlineSlider.value = String(curScrubVal);
                if (typeof Dashboard !== 'undefined' && typeof Dashboard.bindRangeSliderFill === 'function') {
                    Dashboard.bindRangeSliderFill(inlineSlider);
                }
                const inlineReadout = el('span', 'text-xs font-mono opacity-80', String(curScrubVal));
                inlineSlider.oninput = () => {
                    const v = Number(inlineSlider.value);
                    this._previewValues[scrubKey] = v;
                    inlineReadout.textContent = String(v);
                    this._renderTestBench();
                    this._refreshPreviewRuntime();
                };
                scrubWrap.appendChild(inlineSlider);
                scrubWrap.appendChild(inlineReadout);
                card.appendChild(this._labeledField('Test Scrubber (0% to 100%)', scrubWrap));

                const g2 = el('div', 'svg-studio-grid-2');
                g2.appendChild(this._labeledField('Minimum Value (0%)', this._makeInput('number', beh.min != null ? beh.min : 0, (v) => {
                    this._pushUndo();
                    beh.min = Number(v);
                    inlineSlider.min = String(beh.min);
                    updateBeh();
                })));
                g2.appendChild(this._labeledField('Maximum Value (100%)', this._makeInput('number', beh.max != null ? beh.max : 100, (v) => {
                    this._pushUndo();
                    beh.max = Number(v);
                    inlineSlider.max = String(beh.max);
                    updateBeh();
                })));
                card.appendChild(g2);
                card.appendChild(this._makeCheckbox('Reverse Animation Direction', beh.reverse === true, (v) => { this._pushUndo(); beh.reverse = v; updateBeh(); }));
            } else if (beh.type === 'slider') {
                const knobOpts = [{ value: '', text: 'None (track only)' }];
                const idKeys = (this._runtimeCtx && this._runtimeCtx.idMap) ? Object.keys(this._runtimeCtx.idMap).sort() : [];
                idKeys.forEach((idKey) => {
                    const node = this._runtimeCtx.idMap[idKey];
                    if (idKey && idKey !== beh.target && SHAPE_TAGS[node?.localName] && !node.closest('defs') && scope === this._partScope(idKey)) {
                        knobOpts.push({ value: idKey, text: this._partLabel(idKey) });
                    }
                });
                card.appendChild(this._button('Pick Knob on Canvas', 'knob', () => {
                    this._setBoxSelectMode(false);
                    this._setDrawZoneMode(false);
                    this._setDrawPathMode(false);
                    if (this._testTapMode) {
                        this._testTapMode = false;
                        if (this._btnTestTap) this._btnTestTap.classList.remove('is-pressed');
                    }
                    this._pickerTarget = { behavior: beh, scope };
                    this._syncCanvasChrome();
                    this._showToast('Click the knob that should ride this track.');
                }, 'ph-cursor-click'));
                card.appendChild(this._labeledField('Knob / Thumb Layer (Optional)', this._makeSelect(knobOpts, beh.knob || '', (v) => {
                    this._pushUndo();
                    beh.knob = v;
                    this._mountPreviewSvg();
                    updateBeh();
                })));

                const g2 = el('div', 'svg-studio-grid-2');
                g2.appendChild(this._labeledField('Minimum Value', this._makeInput('number', beh.min != null ? beh.min : 0, (v) => { this._pushUndo(); beh.min = Number(v); updateBeh(); })));
                g2.appendChild(this._labeledField('Maximum Value', this._makeInput('number', beh.max != null ? beh.max : 100, (v) => { this._pushUndo(); beh.max = Number(v); updateBeh(); })));
                g2.appendChild(this._labeledField('Step Increment', this._makeInput('number', beh.step != null ? beh.step : 1, (v) => {
                    this._pushUndo();
                    const n = Math.abs(Number(v));
                    beh.step = (isFinite(n) && n > 0) ? n : 1;
                    updateBeh();
                })));
                g2.appendChild(this._labeledField('Hit Width (px)', this._makeInput('number', beh.hitWidth != null ? beh.hitWidth : 28, (v) => {
                    this._pushUndo();
                    const n = Number(v);
                    beh.hitWidth = isFinite(n) ? Math.max(12, Math.min(180, n)) : 28;
                    updateBeh();
                })));
                card.appendChild(g2);
                appendDynamicBoundsFields(card, beh, updateBeh);

                card.appendChild(this._labeledField('Default Send Timing', this._makeSelect([
                    { value: 'release', text: 'Send on Release (Default)' },
                    { value: 'live', text: 'Send Live While Dragging' }
                ], beh.sendMode || 'release', (v) => { this._pushUndo(); beh.sendMode = v; updateBeh(); })));

                card.appendChild(this._makeCheckbox('Reverse Track Direction', beh.reverse === true, (v) => { this._pushUndo(); beh.reverse = v; updateBeh(); }));
            } else if (beh.type === 'graph') {
                const cStyle = beh.style || 'area';
                card.appendChild(this._labeledField('Chart Style', this._makeSelect([
                    { value: 'line', text: 'Line Sparkline' },
                    { value: 'area', text: 'Area (Line + Fill)' },
                    { value: 'bar', text: 'Bars' }
                ], cStyle, (v) => {
                    this._pushUndo();
                    beh.style = v;
                    updateBeh();
                    this._renderInspector();
                })));

                const g2 = el('div', 'svg-studio-grid-2');
                const minInp = this._makeInput('number', beh.min != null ? beh.min : '', (v) => {
                    this._pushUndo();
                    const s = String(v).trim();
                    if (s === '') delete beh.min;
                    else if (isFinite(Number(s))) beh.min = Number(s);
                    updateBeh();
                });
                minInp.placeholder = 'Auto';
                const maxInp = this._makeInput('number', beh.max != null ? beh.max : '', (v) => {
                    this._pushUndo();
                    const s = String(v).trim();
                    if (s === '') delete beh.max;
                    else if (isFinite(Number(s))) beh.max = Number(s);
                    updateBeh();
                });
                maxInp.placeholder = 'Auto';
                g2.appendChild(this._labeledField('Min Value (Blank = Auto)', minInp));
                g2.appendChild(this._labeledField('Max Value (Blank = Auto)', maxInp));

                if (cStyle === 'bar') {
                    g2.appendChild(this._labeledField('Corner Radius (px)', this._makeInput('number', beh.barRadius != null ? beh.barRadius : 3, (v) => {
                        this._pushUndo();
                        const n = Number(v);
                        beh.barRadius = isFinite(n) ? Math.max(0, Math.min(20, n)) : 3;
                        updateBeh();
                    })));
                    g2.appendChild(this._labeledField('Bar Gap (px)', this._makeInput('number', beh.barGap != null ? beh.barGap : 4, (v) => {
                        this._pushUndo();
                        const n = Number(v);
                        beh.barGap = isFinite(n) ? Math.max(0, Math.min(24, n)) : 4;
                        updateBeh();
                    })));
                } else {
                    g2.appendChild(this._labeledField('Line Width (px)', this._makeInput('number', beh.strokeWidth != null ? beh.strokeWidth : 2.2, (v) => {
                        this._pushUndo();
                        const n = Number(v);
                        beh.strokeWidth = isFinite(n) ? Math.max(0.5, Math.min(12, n)) : 2.2;
                        updateBeh();
                    })));
                    if (cStyle === 'area') {
                        g2.appendChild(this._labeledField('Fill Opacity (0 - 1)', this._makeInput('number', beh.fillOpacity != null ? beh.fillOpacity : 0.32, (v) => {
                            this._pushUndo();
                            const n = Number(v);
                            beh.fillOpacity = isFinite(n) ? Math.max(0, Math.min(1, n)) : 0.32;
                        updateBeh();
                    })));
                    }
                }
                g2.appendChild(this._labeledField('Series Index (Multi-Series)', this._makeInput('number', beh.seriesIndex != null ? beh.seriesIndex : 0, (v) => {
                    this._pushUndo();
                    const n = parseInt(v, 10);
                    beh.seriesIndex = isFinite(n) && n >= 0 ? n : 0;
                    updateBeh();
                })));
                card.appendChild(g2);

                if (cStyle !== 'bar') {
                    card.appendChild(this._makeCheckbox('Smooth Curve', beh.smooth !== false, (v) => { this._pushUndo(); beh.smooth = v; updateBeh(); }));
                    card.appendChild(this._makeCheckbox('Highlight Latest Point', beh.showEndDot === true, (v) => { this._pushUndo(); beh.showEndDot = v; updateBeh(); }));
                }
                card.appendChild(this._makeCheckbox('Show Zero Line (when crossing 0)', beh.zeroLine === true, (v) => { this._pushUndo(); beh.zeroLine = v; updateBeh(); }));
            } else if (beh.type === 'image') {
                card.appendChild(this._labeledField('Fit Mode', this._makeSelect([
                    { value: 'cover', text: 'Fill & Crop (Cover)' },
                    { value: 'contain', text: 'Fit Inside (Contain)' },
                    { value: 'stretch', text: 'Stretch' }
                ], beh.fit || 'cover', (v) => { this._pushUndo(); beh.fit = v; updateBeh(); })));

                const fbVal = (beh.fallback === 'none' || beh.fallback === 'placeholder' || beh.fallback === false) ? 'none' : beh.fallback ? 'custom' : '';
                card.appendChild(this._labeledField('When Empty / Offline', this._makeSelect([
                    { value: '', text: 'Dashboard Studio Default Image' },
                    { value: 'none', text: 'Keep SVG Placeholder Shape' },
                    { value: 'custom', text: 'Custom Image' }
                ], fbVal, (v) => {
                    this._pushUndo();
                    fallbackField.hidden = v !== 'custom';
                    beh.fallback = v === 'custom' ? fallbackValue : v;
                    updateBeh();
                })));
                let fallbackValue = fbVal === 'custom' ? beh.fallback : '';
                const fallbackField = this._labeledField('Fallback Image', this._defaultEditor({ type: 'image', default: fallbackValue }, v => {
                    this._pushUndo();
                    beh.fallback = fallbackValue = v;
                    updateBeh();
                }));
                fallbackField.hidden = fbVal !== 'custom';
                card.appendChild(fallbackField);
                more.appendChild(this._makeCheckbox('Hide Placeholder', beh.hidePlaceholder !== false, (v) => {
                    this._pushUndo();
                    if (v) delete beh.hidePlaceholder;
                    else beh.hidePlaceholder = false;
                    updateBeh();
                }));

                const tgtEl = this._runtimeCtx && this._runtimeCtx.idMap ? this._runtimeCtx.idMap[beh.target] : null;
                const tgtTag = tgtEl && tgtEl.nodeName ? String(tgtEl.nodeName).toLowerCase() : '';
                if (tgtTag !== 'image') {
                    card.appendChild(this._makeCheckbox('Clip Image to Shape', beh.clip !== false, (v) => { this._pushUndo(); beh.clip = v; updateBeh(); }));
                }
            }

            if (more.childElementCount > 1) card.appendChild(more);
            return grpObj.group;
        },

        _buildPivotHelper: function (beh, onUpdate) {
            const box = el('div', 'flex items-center justify-between gap-2 pt-1');
            const left = el('div', 'flex flex-col gap-1');
            const pText = Array.isArray(beh.pivot) ? (beh.pivot[0] + ', ' + beh.pivot[1]) : 'Auto Center';
            left.appendChild(el('span', 'control-label', 'Rotation Pivot (drag orange + on canvas): ' + pText));
            const btnCenter = el('button', 'btn-tool', 'Snap to Center');
            btnCenter.type = 'button';
            btnCenter.onclick = () => {
                const elNode = this._runtimeCtx && this._runtimeCtx.idMap ? this._runtimeCtx.idMap[beh.target] : null;
                if (elNode && typeof elNode.getBBox === 'function') {
                    const b = elNode.getBBox();
                    beh.pivot = [Math.round((b.x + b.width / 2) * 10) / 10, Math.round((b.y + b.height / 2) * 10) / 10];
                    onUpdate();
                    this._renderInspector();
                }
            };
            left.appendChild(btnCenter);
            box.appendChild(left);

            const grid = el('div', 'svg-studio-pivot-grid');
            for (let row = 0; row < 3; row++) {
                for (let col = 0; col < 3; col++) {
                    const dot = el('button', 'svg-studio-pivot-dot');
                    dot.type = 'button';
                    dot.title = 'Snap pivot point';
                    dot.onclick = () => {
                        const elNode = this._runtimeCtx && this._runtimeCtx.idMap ? this._runtimeCtx.idMap[beh.target] : null;
                        if (!elNode || typeof elNode.getBBox !== 'function') return;
                        const b = elNode.getBBox();
                        beh.pivot = [
                            Math.round((b.x + (b.width * col) / 2) * 10) / 10,
                            Math.round((b.y + (b.height * row) / 2) * 10) / 10
                        ];
                        onUpdate();
                        this._renderInspector();
                    };
                    grid.appendChild(dot);
                }
            }
            box.appendChild(grid);
            return box;
        },

        _renderTestBench: function () {
            if (!this._testBenchEl) return;
            this._cleanupTrackedControls(this._testBenchEl);
            this._testBenchEl.textContent = '';
            this._testBenchEl.classList.toggle('is-collapsed', !!this._testBenchCollapsed);

            const hdr = el('div', 'flex items-center justify-between gap-2');
            const ttl = el('div', 'flex items-center gap-2 text-xs font-bold opacity-80');
            ttl.appendChild(el('i', 'ph-bold ph-play-circle'));
            ttl.appendChild(document.createTextNode('Live Test Bench · Preview Only'));
            hdr.appendChild(ttl);

            const hdrRight = el('div', 'flex items-center gap-1');
            this._fieldFilter = this._button('All Fields', 'filter', () => {
                this._allFields = !this._allFields;
                this._highlightFields();
            });
            hdrRight.appendChild(this._fieldFilter);
            const btnReset = el('button', 'btn-tool', 'Reset Preview');
            btnReset.dataset.editorTooltip = 'smartsvg.resetPreview';
            btnReset.type = 'button';
            btnReset.onclick = () => {
                this._resetPreviewValues(true);
                this._refreshPreviewRuntime();
                this._renderTestBench();
                if (!this._draft && this._activeTab === 'design') this._renderInspector();
            };
            const btnCollapse = el('button', 'btn-tool btn-tool-icon-only');
            btnCollapse.type = 'button';
            btnCollapse.title = this._testBenchCollapsed ? 'Expand Live Test Bench' : 'Collapse Live Test Bench';
            btnCollapse.appendChild(el('i', 'ph-bold ' + (this._testBenchCollapsed ? 'ph-caret-up' : 'ph-caret-down')));
            btnCollapse.onclick = () => {
                this._testBenchCollapsed = !this._testBenchCollapsed;
                this._testBenchEl.classList.toggle('is-collapsed', this._testBenchCollapsed);
                btnCollapse.textContent = '';
                btnCollapse.appendChild(el('i', 'ph-bold ' + (this._testBenchCollapsed ? 'ph-caret-up' : 'ph-caret-down')));
                setTimeout(() => this._syncOverlays(), 20);
            };
            hdrRight.appendChild(btnReset);
            hdrRight.appendChild(btnCollapse);
            hdr.appendChild(hdrRight);
            this._testBenchEl.appendChild(hdr);

            const items = el('div', 'svg-studio-test-items');
            const inputs = this._blueprint.inputs.slice();
            if (this._runtimeCtx && this._runtimeCtx.items) {
                this._runtimeCtx.items.forEach(ctx => {
                    ctx.blueprint.inputs.forEach(def => inputs.push({ ...def, label: ctx.section + ' ' + ctx.number + ' / ' + def.label,
                        default: ctx.last && ctx.last[def.id] !== undefined ? ctx.last[def.id] : def.default }));
                });
            }
            if (inputs.length === 0) {
                items.appendChild(el('span', 'text-xs opacity-60', 'Add a dynamic behavior to any shape to test live values here.'));
            }
            inputs.forEach((inp) => {
                const cell = el('div', 'svg-studio-test-item');
                cell.dataset.previewField = inp.id;
                if (inp.visibleWhen) cell.dataset.visibleWhen = inp.visibleWhen;
                const lbl = el('span', 'font-semibold', inp.label);
                if (inp.tooltip) {
                    cell.setAttribute('data-setting-tip-body', inp.tooltip);
                    cell.setAttribute('data-setting-tip-title', inp.label || inp.id);
                }
                cell.appendChild(lbl);
                const cur = this._previewValues[inp.id] !== undefined ? this._previewValues[inp.id] : inp.default;

                if (inp.type === 'number') {
                    const min = inp.min != null ? inp.min : 0;
                    const max = inp.max != null ? inp.max : 100;
                    const step = inp.step != null ? inp.step : 1;
                    const slider = document.createElement('input');
                    slider.type = 'range';
                    slider.min = String(min);
                    slider.max = String(max);
                    slider.step = String(step);
                    slider.value = String(cur);
                    if (typeof Dashboard !== 'undefined' && typeof Dashboard.bindRangeSliderFill === 'function') {
                        Dashboard.bindRangeSliderFill(slider, min, max);
                    }
                    const readout = el('span', 'font-mono opacity-80', String(cur));
                    slider.oninput = () => {
                        const v = Number(slider.value);
                        this._previewValues[inp.id] = v;
                        readout.textContent = String(v);
                        if (this._inspectorEl) {
                            this._inspectorEl.querySelectorAll('input[data-ds-scrub-input]').forEach((sr) => {
                                if (sr.getAttribute('data-ds-scrub-input') !== inp.id) return;
                                sr.value = String(v);
                                if (typeof Dashboard !== 'undefined' && typeof Dashboard._paintRangeSliderFill === 'function') {
                                    Dashboard._paintRangeSliderFill(sr);
                                }
                                if (sr.nextElementSibling) sr.nextElementSibling.textContent = String(v);
                            });
                        }
                        this._refreshPreviewRuntime();
                    };
                    cell.appendChild(slider);
                    cell.appendChild(readout);
                } else if (inp.type === 'boolean') {
                    const cb = document.createElement('input');
                    cb.type = 'checkbox';
                    cb.className = 'ds-checkbox';
                    cb.checked = cur === true || cur === 'true';
                    cb.onchange = () => {
                        this._previewValues[inp.id] = cb.checked;
                        this._refreshPreviewRuntime();
                    };
                    cell.appendChild(cb);
                } else if (inp.type === 'select' && Array.isArray(inp.options)) {
                    const sel = this._makeSelect(inp.options, cur, (v) => {
                        this._previewValues[inp.id] = v;
                        this._refreshPreviewRuntime();
                    });
                    sel.style.width = '140px';
                    cell.appendChild(sel);
                } else if (inp.type === 'image') {
                    const txt = this._makeInput('text', cur != null ? cur : '', (v) => {
                        this._previewValues[inp.id] = v;
                        this._refreshPreviewRuntime();
                    });
                    txt.placeholder = 'Default image';
                    txt.style.width = '140px';
                    txt.style.height = '26px';
                    if (typeof Editor !== 'undefined' && typeof Editor.isImageGalleryAvailable === 'function' && Editor.isImageGalleryAvailable() && typeof Editor.createImageGalleryPickerButton === 'function') {
                        txt.classList.add('rounded-r-none');
                        const row = el('div', 'flex gap-1 items-center');
                        const gBtn = Editor.createImageGalleryPickerButton(txt);
                        gBtn.style.height = '26px';
                        row.appendChild(txt);
                        row.appendChild(gBtn);
                        cell.appendChild(row);
                    } else {
                        cell.appendChild(txt);
                    }
                } else {
                    const txt = this._makeInput('text', cur != null ? cur : '', (v) => {
                        this._previewValues[inp.id] = v;
                        this._refreshPreviewRuntime();
                    });
                    txt.style.width = '120px';
                    txt.style.height = '26px';
                    cell.appendChild(txt);
                }
                const control = cell.querySelector('input,select');
                if (control) control.setAttribute('aria-label', inp.label);
                if (!this._draft && this._blueprint.inputs.includes(inp)) {
                    const save = this._button('', 'useDefault', () => {
                        const value = this._previewValues[inp.id];
                        if (value === undefined || value === inp.default) return;
                        this._pushUndo();
                        inp.default = value;
                        this._syncTextMarkupForInput(inp.id, value);
                        this._renderAll();
                        this._showToast(inp.label + ' default updated');
                    }, 'ph-floppy-disk');
                    save.title = 'Use as Default';
                    save.setAttribute('aria-label', 'Use as Default for ' + inp.label);
                    save.classList.add('btn-tool-icon-only');
                    cell.appendChild(save);
                }
                items.appendChild(cell);
            });
            this._testBenchEl.appendChild(items);
            this._syncTestBenchVisibility();
            this._highlightFields();
        },

        _editValue: function (type, value, set) {
            const field = this._makeInput(type, value);
            if (type === 'number') field.step = 'any';
            field.onchange = () => {
                if (!field.checkValidity()) { field.reportValidity(); return; }
                set(type === 'number' ? field.valueAsNumber : field.value);
            };
            return field;
        },

        _defaultEditor: function (field, set) {
            if (field.type === 'boolean') return this._makeCheckbox('On', BaseWidget.coerceBindingBoolean(field.default), set);
            if (field.type === 'color') {
                const mount = el('div');
                this._makeColorPicker({ mountEl: mount, getRaw: () => field.default, setValue: set });
                return mount;
            }
            if (field.type === 'select' && field.options?.length) {
                return this._makeSelect(field.options, field.default, set);
            }
            const ctrl = this._editValue(field.type === 'number' ? 'number' : 'text', field.default, set);
            if (field.type === 'number') ctrl.required = true;
            if (field.type === 'image' && global.Editor?.isImageGalleryAvailable?.() && Editor.createImageGalleryPickerButton) {
                const row = el('div', 'flex gap-1 items-center');
                row.append(ctrl, Editor.createImageGalleryPickerButton(ctrl));
                return row;
            }
            return ctrl;
        },

        _choiceRows: function (field, commit) {
            const host = el('div', 'svg-studio-stack');
            const change = (choices, next) => {
                if (choices.some(o => !String(o.value).trim()) || new Set(choices.map(o => String(o.value))).size !== choices.length) {
                    this._showToast('Two choices have the same value. Change one value so the widget can tell them apart.');
                    render();
                    return;
                }
                commit(choices, next);
                render();
            };
            const render = () => {
                host.replaceChildren();
                const choices = field.options || [];
                choices.forEach((choice, idx) => {
                    const row = el('div', 'svg-studio-choice-row');
                    for (const k of ['value','text']) {
                        const ctrl = this._editValue('text', choice[k], v => {
                            const next = choices.slice();
                            next[idx] = { ...choice, [k]: v };
                            change(next, k === 'value' && String(choice.value) === String(field.default) ? v : field.default);
                        });
                        row.appendChild(this._labeledField(k === 'value' ? 'Value' : 'Display Name', ctrl));
                    }
                    const remove = this._button('', 'choices', () => {
                        const next = choices.filter(o => o !== choice);
                        change(next, field.default === choice.value ? next[0].value : field.default);
                    }, 'ph-trash');
                    remove.title = 'Remove Choice';
                    remove.hidden = choices.length <= 1;
                    row.appendChild(remove);
                    host.appendChild(row);
                });
                host.appendChild(this._button('Add Choice', 'choices', () => {
                    let i = choices.length + 1;
                    while (choices.some(o => o.value === 'option' + i)) i++;
                    const value = 'option' + i;
                    change([...choices, { value, text: 'Option ' + i }], choices.length ? field.default : value);
                }, 'ph-plus'));
            };
            render();
            return host;
        },

        _layoutNotes: function () {
            const svg = this._runtimeCtx?.svgEl;
            if (!svg) return [{ text: 'Load an SVG to check the layout.' }];
            const view = this._getSvgViewBoxRect(svg);
            const inverse = svg.getScreenCTM()?.inverse();
            if (!inverse) return [{ text: 'Open the drawing to check its layout.' }];
            const notes = [];
            const active = [];
            const labels = [];
            for (const node of svg.querySelectorAll('text')) {
                if (node.closest('defs, symbol') || !node.textContent.trim()) continue;
                if (getComputedStyle(node).visibility === 'hidden') continue;
                const rect = node.getBoundingClientRect();
                if (!rect.width || !rect.height) continue;
                const id = node.getAttribute('data-ds-orig-id');
                const name = id ? this._partLabel(id) : node.textContent.slice(0, 25);
                labels.push({ rect, name, id });
            }
            labels.sort((a,b) => a.rect.left - b.rect.left);
            for (const label of labels) {
                const { rect, name, id } = label;
                const start = new DOMPoint(rect.left, rect.top).matrixTransform(inverse);
                const end = new DOMPoint(rect.right, rect.bottom).matrixTransform(inverse);
                if (start.x < view.x - 1 || start.y < view.y - 1 ||
                    end.x > view.x + view.width + 1 || end.y > view.y + view.height + 1) {
                    notes.push({ id, text: name + ' may extend outside the drawing' });
                }
                for (let i = active.length - 1; i >= 0; i--) {
                    const other = active[i];
                    if (other.rect.right <= rect.left + 1) { active.splice(i, 1); continue; }
                    if (other.rect.top < rect.bottom - 1 && other.rect.bottom > rect.top + 1) {
                        notes.push({ id, text: name + ' may overlap ' + other.name });
                        break;
                    }
                }
                if (notes.length >= 12) break;
                active.push(label);
            }
            return notes;
        },

        _checkConnections: function () {
            return SmartSvgWidget.reviewSvgSave(this._cleanMarkup, this._blueprint).issues;
        },

        _settingsRow: function (kind, item, siblings) {
            const bp = this._blueprint;
            const input = kind === 'inputs', color = kind === 'colors', section = kind === 'sections';
            const name = section ? 'title' : 'label';
            const uses = input ? this._uses(item) : kind === 'actions'
                ? bp.behaviors.filter(b => b.action === item.id).map(b => ({ scope: bp, b })) : [];
            const box = this._details(section ? 'Section Settings' : item[name] || item.id, 'settings');
            const usedIds = uses.map((u) => u.b && u.b.target).filter(Boolean);
            if (usedIds.length) box.dataset.uses = usedIds.join(' ');
            if (this._selectedOrigId && usedIds.indexOf(this._selectedOrigId) !== -1) {
                box.open = true;
                this._focusBox = box;
            }
            const focus = () => {
                this._fieldFocus = kind + '/' + item.id;
                this._renderControlsTab();
            };
            const write = (patch, redraw) => {
                this._pushUndo();
                Object.assign(item, patch);
                if (input && Object.prototype.hasOwnProperty.call(patch, 'default')) {
                    this._previewValues[item.id] = item.default;
                    this._syncTextMarkupForInput(item.id, item.default);
                }
                this._renderTestBench();
                this._refreshPreviewRuntime();
                this._syncHeaderMeta();
                if (redraw) focus();
            };
            if (this._fieldFocus === kind + '/' + item.id || (input && this._fieldFocus === item.id)) {
                box.open = true;
                this._focusBox = box;
            }
            const label = this._editValue('text', item[name], v => {
                if (!v.trim()) { label.value = item[name]; return; }
                write({ [name]: v.trim() }, section);
                if (!section) box.firstChild.textContent = item[name];
            });
            box.appendChild(this._labeledField(section ? 'Section Name' : 'Display Name', label));
            if (section) {
                box.appendChild(this._labeledField('Section Icon', this._makePhosphorIconField(item.icon || 'ph-sliders', (icon) => {
                    write({ icon: icon }, true);
                })));
            }
            if (input) {
                const types = { number: 'Number', text: 'Text', boolean: 'On / Off', select: 'Dropdown', color: 'Color', image: 'Image URL' };
                const opts = Object.entries(types).map(([value, text]) => ({ value, text }));
                const typeCtrl = this._makeSelect(opts, item.type, type => {
                    const invalid = uses.find(u => u.refs.some(k => !this._fieldTypes(k === 'input' ? u.b.type :
                        k === 'targetInput' ? u.act.actionType : /fixInput$/.test(k) ? 'affix' : 'number').includes(type)));
                    if (invalid) {
                        this._showToast('The new field type is incompatible with ' + invalid.b.type + ' on ' + this._partLabel(invalid.b.target) + '. Reconnect that behavior to a compatible field first.');
                        focus();
                        return;
                    }
                    const patch = { type, default: String(item.default ?? '') };
                    if (type === 'number') patch.default = Number(item.default) || 0;
                    if (type === 'boolean') patch.default = BaseWidget.coerceBindingBoolean(item.default);
                    if (type === 'color') patch.default = '@accent';
                    if (type === 'select') {
                        patch.options = item.options?.length ? item.options : [{ value: 'on', text: 'On' }, { value: 'off', text: 'Off' }];
                        patch.default = patch.options[0].value;
                    }
                    write(patch, true);
                });
                box.appendChild(this._labeledField('Field Type', typeCtrl));
                if (item.type === 'select') box.appendChild(this._choiceRows(item, (options, value) => write({ options, default: value }, true)));
                if (item.type === 'number') {
                    const range = el('div', 'svg-studio-grid-3');
                    for (const [k, title, fallback] of [['min','Minimum',0],['max','Maximum',100],['step','Step',1]]) {
                        const ctrl = this._editValue('number', item[k] ?? fallback, v => {
                            if (!Number.isFinite(v) || (k === 'min' && v >= (item.max ?? 100)) ||
                                (k === 'max' && v <= (item.min ?? 0)) || (k === 'step' && v <= 0)) {
                                ctrl.value = item[k] ?? fallback;
                                this._showToast('Choose a positive step and a maximum above the minimum.');
                                return;
                            }
                            write({ [k]: v });
                        });
                        range.appendChild(this._labeledField(title, ctrl));
                    }
                    box.appendChild(range);
                    box.appendChild(this._button('Add Minus and Plus Buttons', 'stepPair', () => this._addStepPair(item), 'ph-plus-minus'));
                }
            }
            if (input || color) {
                const def = color ? { ...item, type: 'color' } : item;
                box.appendChild(this._labeledField('Default Value', this._defaultEditor(def, v => {
                    write({ default: v });
                    def.default = v;
                })));
            }
            if (!section && !color && bp.sections.length) {
                const opts = bp.sections.map(s => ({ value: s.id, text: s.title }));
                if (!opts.some(o => o.value === item.section)) opts.unshift({ value: item.section, text: 'SVG Controls' });
                box.appendChild(this._labeledField('Section', this._makeSelect(opts, item.section, v => write({ section: v }, true))));
            }
            if (section || this._basicPreview === false) {
                box.appendChild(this._makeCheckbox('Show in Basic Settings', item.basic === true, basic => {
                    if (section) {
                        this._pushUndo();
                        for (const f of [...bp.inputs,...bp.actions]) {
                            if (f.section === item.id) f.basic = basic;
                        }
                    }
                    if (section) { item.basic = basic; focus(); }
                    else write({ basic });
                }));
            }
            if (input || kind === 'actions') {
                box.appendChild(el('div', 'svg-studio-note', uses.length ? 'Used by' : 'No layers use this field yet.'));
                for (const { scope, b } of uses) {
                    const title = this._partLabel(b.target) + ' · ' + (BEHAVIOR_CATALOG.find(c => c.type === b.type)?.title || b.type);
                    box.appendChild(this._button(title, 'uses', () => this._visitUse(scope, b), 'ph-arrow-up-right'));
                }
            }
            if (!this._basicPreview) {
                const tools = el('div', 'svg-studio-suggestions');
                const list = bp[kind];
                for (const dir of [-1, 1]) {
                    const other = siblings[siblings.indexOf(item) + dir];
                    const move = this._button(dir < 0 ? 'Up' : 'Down', 'order', () => {
                        this._pushUndo();
                        const a = list.indexOf(item), b = list.indexOf(other);
                        [list[a], list[b]] = [other, item];
                        focus();
                    }, dir < 0 ? 'ph-arrow-up' : 'ph-arrow-down');
                    move.hidden = !other;
                    tools.appendChild(move);
                }
                const remove = this._button('Remove', 'removeField', async () => {
                    if (section && [...bp.inputs,...bp.actions].some(i => i.section === item.id)) {
                        return this._showToast('Move the fields and actions to another section first.');
                    }
                    if (color && this._cleanMarkup.includes('--svg-' + item.id + ',')) return this._showToast('Unlink the color from its layers first.');
                    if (uses.length || (input && [bp,...bp.repeaters].some(s => s.actions.some(a =>
                        a.targetInput === 'global.' + item.id || (a.targetInput === item.id && (s === bp || !s.inputs.some(i => i.id === item.id))))))) {
                        return this._showToast('Choose a replacement in each linked behavior before removing this field.');
                    }
                    const key = (input ? 'svgIn_' : color ? 'svgCol_' : 'svgAct_') + item.id;
                    const linked = Object.keys(this._widget.bindings || {}).some(k => k === key || k.startsWith(key + '_'));
                    if (linked && !await CustomDialog.confirm('Removing ' + item[name] + ' also removes its topic links when you save.', 'Remove Field?')) return;
                    if (this._blueprint !== bp) return;
                    this._pushUndo();
                    list.splice(list.indexOf(item), 1);
                    if (input) delete this._previewValues[item.id];
                    if (!section) this._pendingBindingPrune = true;
                    this._renderAll();
                }, 'ph-trash');
                tools.appendChild(remove);
                box.appendChild(tools);
            }
            return box;
        },

        _renderControlsTab: function () {
            const pane = this._paneControls;
            this._cleanupTrackedControls(pane);
            pane.replaceChildren();
            this._focusBox = null;
            const bp = this._blueprint;
            const modes = el('div', 'ds-trans-segmented svg-studio-suggestions');
            for (const basic of [true,false]) {
                const mode = this._button(basic ? 'Basic' : 'Advanced', 'settings', () => {
                    this._basicPreview = basic;
                    this._renderControlsTab();
                });
                mode.className = 'ds-trans-tab-btn' + (this._basicPreview === basic ? ' is-active' : '');
                mode.setAttribute('aria-pressed', String(this._basicPreview === basic));
                modes.appendChild(mode);
            }
            pane.appendChild(modes);
            const review = SmartSvgWidget.reviewSvgSave(this._cleanMarkup, bp);
            if (review.issues.length || review.warnings.length || review.notes.length || review.category) {
                pane.appendChild(el('p', 'svg-studio-note', 'Export lists what to review before saving.'));
                pane.appendChild(this._button('Open Export', 'review', () => {
                    this._activeTab = 'export';
                    this._renderAll();
                }, 'ph-export'));
            }
            const advanced = !this._basicPreview;
            const add = (kind, section) => {
                this._pushUndo();
                const id = nextUniqueId(bp[kind], { inputs:'value', colors:'color', sections:'section' }[kind]);
                if (kind === 'inputs') {
                    bp.inputs.push({ id, label: 'New Value', type: 'number', section: section || this._ensureSection(), default: 50, min: 0, max: 100, step: 1, basic: true });
                    this._previewValues[id] = 50;
                } else if (kind === 'sections') bp.sections.push({ id, title: 'New Section', icon: 'ph-sliders', basic: true });
                else bp.colors.push({ id, label: 'New Color', default: '@accent', basic: true });
                this._fieldFocus = kind + '/' + id;
                this._renderAll();
            };
            const fallback = i => !bp.sections.some(sec => sec.id === i.section);
            const sections = bp.sections.slice();
            if (!sections.some(s => s.id === 'default') && (!sections.length || [...bp.inputs,...bp.actions].some(fallback))) {
                sections.push({ id: 'default', title: 'SVG Controls', icon: 'ph-sliders' });
            }
            const visible = f => advanced || f.basic;
            let shown = 0;
            for (const s of sections) {
                const inside = f => visible(f) && (f.section === s.id || (fallback(f) && s.id === 'default'));
                const fields = bp.inputs.filter(inside), actions = bp.actions.filter(inside);
                if (!advanced && !fields.length && !actions.length) continue;
                const group = this._makeControlGroup({ title: s.title, icon: /^ph-[a-z-]+$/.test(s.icon) ? s.icon : 'ph-sliders' });
                if (advanced && bp.sections.includes(s)) group.content.appendChild(this._settingsRow('sections', s, bp.sections));
                fields.forEach(i => group.content.appendChild(this._settingsRow('inputs', i, fields)));
                actions.forEach(a => group.content.appendChild(this._settingsRow('actions', a, actions)));
                if (advanced) group.content.appendChild(this._button('Add Field', 'connect', () => add('inputs', s.id), 'ph-plus'));
                pane.appendChild(group.group);
                shown++;
            }
            if (advanced) pane.appendChild(this._button('Add Section', 'settings', () => add('sections'), 'ph-plus'));
            for (const r of bp.repeaters) {
                pane.appendChild(this._button(r.section + ' · Edit Item Template', 'items', () => {
                    this._activeTab = 'design';
                    this._setSelection([r.templateId]);
                    this._renderAll();
                }, 'ph-list-bullets'));
                shown++;
            }
            const colors = bp.colors.filter(visible);
            if (advanced || colors.length) {
                const group = this._makeControlGroup({ title: 'Appearance', icon: 'ph-palette' });
                colors.forEach(c => group.content.appendChild(this._settingsRow('colors', c, colors)));
                if (advanced) group.content.appendChild(this._button('Add Color', 'settings', () => add('colors'), 'ph-plus'));
                pane.appendChild(group.group);
                shown++;
            }
            if (!shown) pane.appendChild(el('p', 'svg-studio-note', 'Switch to Advanced, then turn on Show in Basic Settings for the fields you want here.'));
            if (this._focusBox) this._focusBox.scrollIntoView({ block: 'nearest' });
            else pane.scrollTop = 0;
            this._fieldFocus = null;
        },

        _acceptImportedSvg: function (raw, label, skipReview, presetId) {
            const text = String(raw || '').trim();
            if (!text || text.toLowerCase().indexOf('<svg') === -1) return 'Paste the full drawing from <svg> through </svg>. If you have JavaScript only, put it in Docs → Companion Scripts.';
            const parsed = SmartSvgWidget.parseSvgBlueprint(text);
            const issues = parsed.error || skipReview ? [] : SmartSvgWidget.reviewSvgSave(parsed.cleanSvgMarkup, parsed.blueprint).issues;
            // A missing placeholder is editable in Docs. Keep all other import checks intact.
            const repair = issues.some(i => i.kind === 'missing-prefix') &&
                issues.every(i => i.kind === 'missing-prefix' || i.field === 'prefix');
            const problem = parsed.error || (!repair && issues.map(i => i.text).join('\n'));
            if (problem) return problem;
            if (this._activeTab === 'raw' && this._rawDirty && !this._applyRawTextarea()) return 'Apply or fix Raw SVG before replacing the drawing.';
            this._pushUndo();
            this._presetOverride = presetId ? String(presetId) : '';
            this._cleanMarkup = normalizeImportedSvgMarkup(parsed.cleanSvgMarkup);
            this._blueprint = cloneJson(parsed.blueprint);
            this._setSelection([]);
            this._studioHiddenKeys = new Set();
            this._setDrawZoneMode(false);
            this._setBoxSelectMode(false);
            this._colorDraft = null;
            this._inspectorMode = 'part';
            this._setDraftMode(false);
            this._captureInitialDefaults();
            this._resetPreviewValues(false);
            this._previewMountSig = '';
            if (this._paneLibrary) delete this._paneLibrary.dataset.ready;
            this._activeTab = repair ? 'docs' : 'design';
            if (repair) {
                this._fieldFocus = 'widget-setup';
                this._setupIssueField = issues.find(i => i.kind === 'missing-prefix').field;
            }
            this._renderAll();
            this._showToast(repair ? 'Imported. Check the topic prefix in Docs before saving.' : label || 'SVG imported');
            return '';
        },

        _renderLibraryTab: function () {
            const pane = this._paneLibrary;
            if (!pane) return;
            if (pane.dataset.ready === '1') return;
            if (this._librarySession && typeof this._librarySession.destroy === 'function') {
                try { this._librarySession.destroy(); } catch (e) { /* ignore */ }
            }
            this._librarySession = null;
            pane.replaceChildren();
            const choices = el('div', 'svg-start-choices');
            choices.setAttribute('role', 'group');
            choices.setAttribute('aria-label', 'Choose how to start');
            pane.appendChild(choices);
            const panels = {};
            const selectors = {};
            const makePanel = (key, title, icon, intro, linkTitle, anchor) => {
                const button = el('button', 'btn-tool svg-start-choice');
                button.type = 'button';
                button.appendChild(el('i', 'ph-bold ' + icon));
                button.appendChild(el('span', '', title));
                button.onclick = () => select(key);
                choices.appendChild(button);
                selectors[key] = button;
                const panel = el('section', 'svg-start-panel');
                panel.setAttribute('aria-label', title);
                panels[key] = panel;
                pane.appendChild(panel);
                if (intro) {
                    const note = el('p', 'svg-studio-note', intro + ' ');
                    const link = el('a', '', linkTitle);
                    link.href = 'help://Tutorials/smartsvg-studio' + (anchor || '');
                    note.appendChild(link);
                    panel.appendChild(note);
                }
                return panel;
            };
            const current = makePanel('current', 'Current Drawing', 'ph-pencil-simple');
            current.appendChild(this._button('Use Current Design', 'designTab', () => {
                this._activeTab = 'design';
                this._renderAll();
            }, 'ph-pencil-simple', true));
            current.appendChild(this._button('Clear Current Drawing', 'clearDrawing', () => this._installBlankDrawing(true), 'ph-eraser'));
            const updateBtn = el('button', 'btn-tool svg-start-choice is-update');
            updateBtn.type = 'button';
            updateBtn.appendChild(el('i', 'ph-bold ph-cloud-arrow-down'));
            updateBtn.appendChild(el('span', '', 'Update SmartSVG Widget'));
            const updatePill = el('span', 'svg-start-update-pill');
            updateBtn.appendChild(updatePill);
            updateBtn.onclick = () => select('update');
            const updatePanel = el('section', 'svg-start-panel');
            updatePanel.setAttribute('aria-label', 'Update SmartSVG Widget');
            updatePanel.hidden = true;
            selectors.update = updateBtn;
            panels.update = updatePanel;
            this._startChoicesEl = choices;
            this._startCurrentBtn = selectors.current;
            this._startCurrentPanel = current;
            this._startUpdateBtn = updateBtn;
            this._startUpdatePanel = updatePanel;
            this._startUpdatePill = updatePill;
            const browse = makePanel('browse', 'Load from Library', 'ph-squares-four',
                'Start with a ready-made widget. Browse the built-in collection, discover designs shared by other people, or open one you saved. Click a widget to open it in Design and make it your own.', 'Studio tutorials');
            const importer = makePanel('import', 'Import SVG', 'ph-upload-simple',
                'Already have an SVG drawing or icon? Choose the file from your computer, drop it here, or paste its code below. It opens in Design, where you can make a part show a reading or respond to a tap.', 'Studio tutorials');
            const drop = el('div', 'svg-studio-drop');
            const ta = el('textarea', 'control-input svg-studio-raw-textarea');
            ta.rows = 5;
            const status = el('div', 'svg-studio-note', '');
            status.hidden = true;
            const load = (raw) => {
                const problem = this._acceptImportedSvg(raw, 'SVG imported');
                this._reportIssues(status, problem ? [{ text: problem }] : []);
                ta.oninput = () => this._reportIssues(status, []);
            };
            const readFile = (file) => {
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => {
                    if (!importer.isConnected || importer.hidden || this._activeTab !== 'library') return;
                    ta.value = reader.result;
                    load(ta.value);
                };
                reader.onerror = () => {
                    status.hidden = false;
                    status.textContent = 'Could not read this file. Choose it again or paste the SVG code.';
                };
                reader.readAsText(file);
            };
            drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('is-over'); });
            drop.addEventListener('dragleave', () => drop.classList.remove('is-over'));
            drop.addEventListener('drop', (e) => {
                e.preventDefault();
                drop.classList.remove('is-over');
                readFile(e.dataTransfer?.files[0]);
            });
            const fileBtn = this._button('Choose .svg File', 'import', () => {
                const inp = document.createElement('input');
                inp.type = 'file';
                inp.accept = '.svg,image/svg+xml';
                inp.onchange = () => readFile(inp.files[0]);
                inp.click();
            }, 'ph-upload-simple');
            drop.appendChild(fileBtn);
            drop.appendChild(el('span', 'svg-studio-note', 'or drop your SVG file here'));
            importer.appendChild(drop);
            ta.placeholder = 'Paste SVG code here';
            importer.appendChild(this._labeledField('Or Paste SVG Code', ta));
            importer.appendChild(status);
            importer.appendChild(this._button('Open Pasted SVG', 'import', () => load(ta.value), 'ph-arrow-right'));
            const ai = makePanel('ai', 'Create with AI', 'ph-sparkle',
                'What would you like to see or control at home? Describe it in your own words. For example, “Show the temperature in my living room and give me two buttons to turn the heating up or down.”', 'AI walkthrough', '#create-a-brand-new-widget-using-ai');
            const describe = el('textarea', 'control-input');
            describe.rows = 4;
            describe.placeholder = 'Describe what your widget should show, which settings people can change, and what should happen when they tap a button, turn a dial, or drag a slider.';
            const includeRow = this._makeCheckbox('Include My Current Drawing', false);
            includeRow.dataset.editorTooltip = 'smartsvg.includeDrawing';
            const include = includeRow.querySelector('input');
            const copyBtn = this._button('Copy Prompt', 'ai', async () => {
                const prompt = await loadAiPrompt();
                if (!prompt) {
                    this._showToast('Could not read smartsvg-ai-boarding-prompt.txt. Check your connection. Try Copy Prompt again.');
                    return;
                }
                const drawing = include && include.checked
                    ? SmartSvgWidget.serializeSvgWithBlueprint(this._cleanMarkup, this._blueprint)
                    : '';
                const payload = [describe.value.trim(), prompt, drawing].filter(Boolean).join('\n\n');
                const kb = Math.max(1, Math.round(payload.length / 1024));
                this._copyText(payload, 'Prompt copied (' + kb + ' KB)');
            }, 'ph-copy', true);
            const result = el('textarea', 'control-input svg-studio-raw-textarea');
            result.rows = 5;
            result.placeholder = 'Paste the SVG the assistant returned';
            const resultStatus = el('div', 'svg-studio-note', '');
            resultStatus.hidden = true;
            ai.appendChild(this._labeledField('Describe Your Widget', describe));
            ai.appendChild(includeRow);
            ai.appendChild(el('p', 'svg-studio-note', 'Already have a drawing you want to change? Select Include My Current Drawing to give the chatbot a copy. Leave it off to start fresh.'));
            ai.appendChild(el('p', 'svg-studio-note', 'Choose Copy Prompt, then paste it into your AI chatbot and send it. Studio adds the technical instructions for you.'));
            ai.appendChild(copyBtn);
            ai.appendChild(el('p', 'svg-studio-note', 'When the chatbot replies, use the copy button on its SVG code block. Paste the code below and choose Load into Studio to try your widget.'));
            ai.appendChild(this._labeledField('SVG from Your Chatbot', result));
            ai.appendChild(resultStatus);
            ai.appendChild(this._button('Load into Studio', 'ai', () => {
                const problem = this._acceptImportedSvg(result.value, 'AI result loaded');
                this._reportIssues(resultStatus, problem ? [{ text: problem }] : []);
                result.oninput = () => this._reportIssues(resultStatus, []);
            }, 'ph-check', true));
            const galleryHost = el('div', 'svg-studio-gallery-host');
            browse.appendChild(galleryHost);
            let galleryLoading = false;
            const loadGallery = () => {
                if (galleryLoading || this._librarySession) return;
                galleryLoading = true;
                SmartSvgWidget._ensureGalleryLoaded().then((gallery) => {
                    if (!galleryHost.isConnected || !gallery || typeof gallery.mount !== 'function') return;
                    return gallery.mount(galleryHost, {
                        widget: this._widget,
                        embedded: true,
                        openOnSelect: true,
                        onSelect: (entry, svgText) => {
                            if (!galleryHost.isConnected || browse.hidden || this._activeTab !== 'library') return false;
                            const presetId = (entry && entry.source === 'default' && entry.id) ? String(entry.id) : '';
                            const problem = this._acceptImportedSvg(svgText, 'Loaded: ' + ((entry && entry.name) || 'SVG'), true, presetId);
                            if (problem) this._showToast(problem);
                            return problem ? false : undefined;
                        }
                    });
                }).then((session) => {
                    if (galleryHost.isConnected) this._librarySession = session;
                    else if (session) session.destroy();
                }).catch(() => this._showToast('Could not load the library. Choose Load from Library to try again.'))
                    .finally(() => { galleryLoading = false; });
            };
            const select = (key) => {
                if (key === 'update' && !(this._updateBannerInfo && this._updateBannerInfo.hasUpdate)) {
                    key = 'current';
                }
                Object.keys(panels).forEach(id => {
                    panels[id].hidden = id !== key;
                    selectors[id].setAttribute('aria-pressed', String(id === key));
                });
                if (key === 'browse') loadGallery();
                if (key === 'ai') void loadAiPrompt();
                if (key === 'update') {
                    this._updateBannerDismissed = true;
                    this._renderUpdateBanner();
                    void this._renderUpdatePanel(updatePanel);
                }
            };
            this._startSelectFn = select;
            this._syncLibraryUpdateChoice();
            pane.dataset.ready = '1';
            select(this._pendingFocus || 'current');
            this._pendingFocus = '';
        },

        _renderExportChecklist: function (parent) {
            const bp = this._blueprint;
            const review = SmartSvgWidget.reviewSvgSave(this._cleanMarkup, bp);
            const group = this._makeControlGroup({ title: 'Review', icon: 'ph-check-square', defaultCollapsed: false });
            if (review.issues.length) group.content.appendChild(this._issuePanel(review.issues, 'export'));
            if (review.warnings.length) {
                const warning = SmartSvgWidget.setupWarningPanel(review.warnings);
                warning.appendChild(this._button('Review Setup in Docs', 'review', () => {
                    this._docsUserPreview = false;
                    this._fieldFocus = 'sharing-warning';
                    this._activeTab = 'docs';
                    this._renderAll();
                }, 'ph-arrow-up-right'));
                group.content.appendChild(warning);
            }
            const lines = [];
            if (review.category) lines.push({ kind: 'note', text: review.category });
            review.notes.forEach((text) => lines.push({ kind: 'note', text: text }));
            this._layoutNotes().forEach((note) => lines.push({ kind: 'layout', note: note }));
            if (!lines.length && !review.issues.length && !review.warnings.length) group.content.appendChild(el('p', 'svg-studio-note', 'Ready to save. No connection or layout issues were found.'));
            lines.forEach((line) => {
                if (line.kind === 'layout' && line.note.id) {
                    group.content.appendChild(this._button(line.note.text, 'layoutCheck', () => {
                        this._activeTab = 'design';
                        this._setSelection([line.note.id]);
                        this._renderAll();
                    }, 'ph-arrow-up-right'));
                } else {
                    const text = line.kind === 'layout' ? 'Layout · ' + line.note.text : 'Suggestion · ' + line.text;
                    group.content.appendChild(el('p', 'svg-studio-note', text));
                }
            });
            if (review.category) {
                group.content.appendChild(this._button('Edit Categories', 'info', () => {
                    this._fieldFocus = 'gallery-categories';
                    this._activeTab = 'docs';
                    this._renderAll();
                }, 'ph-tag'));
            }
            parent.appendChild(group.group);
        },

        _renderExportTab: function () {
            const pane = this._exportMain;
            if (!pane) return;
            const meta = (this._blueprint.meta && typeof this._blueprint.meta === 'object') ? this._blueprint.meta : {};
            // Keep unsaved creator fields when returning to an unchanged drawing.
            const signature = JSON.stringify([this._cleanMarkup, this._blueprint]);
            if (this._exportHandle?.signature === signature) return;
            if (this._exportHandle && typeof this._exportHandle.destroy === 'function') this._exportHandle.destroy();
            this._exportHandle = null;
            pane.replaceChildren();
            this._renderExportChecklist(pane);
            pane.scrollTop = 0;
            const info = this._makeControlGroup({ title: 'Widget Info', icon: 'ph-info', defaultCollapsed: false });
            const summary = [
                meta.name || 'SmartSVG',
                meta.author || 'No author',
                meta.description || 'No description',
                (meta.tags || []).join(', ') || 'No tags',
                (meta.categories || []).join(', ') || 'No categories'
            ];
            summary.forEach((line) => info.content.appendChild(el('p', 'svg-studio-note', line)));
            info.content.appendChild(this._button('Edit in Docs', 'info', () => {
                this._fieldFocus = 'widget-info';
                this._activeTab = 'docs';
                this._renderAll();
            }, 'ph-pencil-simple'));
            pane.appendChild(info.group);
            const host = el('div', 'svg-studio-export-host');
            pane.appendChild(host);
            const studio = this._root;
            if (typeof SmartSvgWidget === 'undefined' || !SmartSvgWidget._ensureGalleryLoaded) return;
            SmartSvgWidget._ensureGalleryLoaded().then((gallery) => {
                if (studio !== this._root || !pane.contains(host) || !gallery || typeof gallery.mountExport !== 'function') return null;
                return gallery.mountExport({
                    embedHost: host,
                    readOnlyInfo: true,
                    skipSuggestions: true,
                    blueprint: SmartSvgWidget.normalizeBlueprint(this._blueprint),
                    cleanMarkup: this._cleanMarkup,
                    primaryAction: 'copy',
                    onMetaChange: (patch) => {
                        if (studio !== this._root || !this._blueprint) return;
                        if (!this._blueprint.meta) this._blueprint.meta = {};
                        if (typeof patch.name === 'string' && patch.name.trim()) this._blueprint.meta.name = patch.name.trim();
                        if (typeof patch.author === 'string') this._blueprint.meta.author = patch.author.trim();
                        if (typeof patch.description === 'string') this._blueprint.meta.description = patch.description.trim();
                        if (patch.categories !== undefined) this._blueprint.meta.categories = SmartSvgWidget.normalizeCategories(patch.categories);
                        if (Array.isArray(patch.tags)) this._blueprint.meta.tags = patch.tags.slice();
                        if (patch.library) this._blueprint.meta.library = cloneJson(patch.library);
                        this._isDirty = true;
                        this._syncDirtyUi();
                        this._syncHeaderMeta();
                    },
                    onUploadSuccess: (upRes, nextLib) => {
                        if (studio !== this._root) return null;
                        if (upRes && upRes.sanitizedSvg) {
                            const upParsed = SmartSvgWidget.parseSvgBlueprint(upRes.sanitizedSvg);
                            const problem = upParsed.error || SmartSvgWidget.reviewSvgSave(upParsed.cleanSvgMarkup, upParsed.blueprint).issues[0]?.text;
                            if (problem) { this._showToast(problem); return null; }
                            this._cleanMarkup = normalizeImportedSvgMarkup(upParsed.cleanSvgMarkup || this._cleanMarkup);
                            this._blueprint = cloneJson(upParsed.blueprint);
                        } else if (this._blueprint && this._blueprint.meta) {
                            this._blueprint.meta.library = cloneJson(nextLib);
                        }
                        if (this._exportHandle) {
                            this._exportHandle.signature = JSON.stringify([this._cleanMarkup, this._blueprint]);
                        }
                        this._syncHeaderMeta();
                        this._commitToWidget(false);
                        return { cleanMarkup: this._cleanMarkup, blueprint: this._blueprint };
                    }
                });
            }).then((handle) => {
                if (handle && pane.contains(host)) {
                    this._exportHandle = { signature, destroy: () => handle.destroy() };
                }
            }).catch((err) => {
                host.appendChild(el('p', 'svg-studio-note', 'Export tools could not load. Check the connection and reopen Export. ' + (err && err.message ? err.message : '')));
            });
        },

        _renderDescribeTab: function () {
            const pane = this._paneDescribe;
            if (!pane) return;
            this._cleanupTrackedControls(pane);
            pane.replaceChildren();
            this._focusBox = null;
            const bp = this._blueprint;
            if (!bp.meta || typeof bp.meta !== 'object') {
                bp.meta = { name: 'SmartSVG', author: '', description: '', categories: [], tags: [] };
            }
            const info = this._makeControlGroup({ title: 'Widget Info', icon: 'ph-info', defaultCollapsed: false });
            for (const [k, label] of [['name','Widget Name'],['author','Author'],['description','Description'],['tags','Tags']]) {
                const value = k === 'tags' ? (bp.meta.tags || []).join(', ') : bp.meta[k];
                info.content.appendChild(this._labeledField(label, this._editValue('text', value, v => {
                    this._pushUndo();
                    bp.meta[k] = k === 'tags' ? v.split(',').map(t => t.trim()).filter(Boolean) : v;
                    this._syncHeaderMeta();
                })));
            }
            const categories = this._labeledField('Gallery Categories', this._createCategoryPicker(bp.meta.categories || [], v => {
                this._pushUndo();
                bp.meta.categories = v;
                this._syncHeaderMeta();
            }));
            info.content.appendChild(categories);
            const extraCaps = (bp.meta.capabilities || []).filter((cap) => cap !== 'repeat');
            info.content.appendChild(this._labeledField('Capabilities', this._editValue('text', extraCaps.join(', '), (v) => {
                this._pushUndo();
                const next = v.split(',').map((t) => t.trim()).filter((t) => t && t !== 'repeat');
                if ((bp.repeaters || []).length) next.push('repeat');
                if (next.length) bp.meta.capabilities = next;
                else delete bp.meta.capabilities;
            })));
            info.content.appendChild(el('p', 'svg-studio-note', (bp.repeaters || []).length
                ? 'Repeat is added automatically because this drawing has a list.'
                : 'Leave this empty unless the drawing needs an extra capability.'));
            if (this._fieldFocus === 'gallery-categories' || this._fieldFocus === 'widget-info') this._focusBox = categories;
            pane.appendChild(info.group);

            if (this._fieldFocus === 'widget-setup') this._docsUserPreview = false;
            const previewBtn = this._button(this._docsUserPreview ? 'Edit Instructions' : 'Instructions as users will see them', 'docs', () => {
                this._docsUserPreview = !this._docsUserPreview;
                this._renderDescribeTab();
            }, 'ph-eye');
            pane.appendChild(previewBtn);

            const setup = el('div', 'svg-studio-stack ss-author-host');
            if (this._docsUserPreview && typeof SvgSetup !== 'undefined' && typeof SvgSetup.render === 'function') {
                SvgSetup.render(setup, bp);
            } else if (typeof SvgSetup !== 'undefined' && typeof SvgSetup.author === 'function') {
                SvgSetup.author(setup, this);
            } else {
                setup.appendChild(el('p', 'svg-studio-note', 'Instructions are still loading.'));
            }
            this._setupIssueField = null;
            if (this._fieldFocus === 'sharing-warning') this._focusBox = setup.querySelector('.svg-share-warning') || setup;
            if (this._fieldFocus === 'widget-setup' && !this._focusBox) this._focusBox = setup.querySelector('.ss-error:not([hidden])') || setup;
            pane.appendChild(setup);
            if (this._focusBox) this._focusBox.scrollIntoView({ block: 'nearest' });
            else pane.scrollTop = 0;
            this._fieldFocus = null;
        },

        _drawingIsBlank: function () {
            const bp = this._blueprint;
            if (!bp) return false;
            if ((bp.behaviors && bp.behaviors.length) || (bp.inputs && bp.inputs.length) || (bp.formulas && bp.formulas.length) || (bp.colors && bp.colors.length) || (bp.actions && bp.actions.length) || (bp.repeaters && bp.repeaters.length) || bp.setup) return false;
            const parsed = parseSvgDoc(this._cleanMarkup);
            if (!parsed || !parsed.svg) return false;
            const kids = parsed.svg.children;
            if (!kids) return true;
            for (let i = 0; i < kids.length; i++) {
                const tag = String(kids[i].localName || kids[i].nodeName || '').toLowerCase();
                if (!tag || tag === 'metadata' || tag === 'title' || tag === 'desc') continue;
                if (tag === 'defs' || tag === 'style') {
                    if (kids[i].children && kids[i].children.length) return false;
                    continue;
                }
                return false;
            }
            return true;
        },

        _confirmClearDrawing: function () {
            if (this._draft || this._colorDraft) {
                this._showToast('Apply or cancel the preview first.');
                return;
            }
            if (this._drawingIsBlank() && !this._rawDirty && !this._rawRecovery) {
                this._showToast('This drawing is already blank.');
                if (this._activeTab !== 'design') {
                    this._activeTab = 'design';
                    this._renderAll();
                }
                return;
            }
            const message = 'This removes the artwork, fields, colors, and actions. Undo brings them back.';
            const go = () => { if (this._root) this._installBlankDrawing(true); };
            if (typeof CustomDialog !== 'undefined' && typeof CustomDialog.confirm === 'function') {
                void CustomDialog.confirm(message, 'Clear Drawing?').then((ok) => { if (ok) go(); });
                return;
            }
            if (typeof window.confirm === 'function' && window.confirm(message)) go();
        },

        _installBlankDrawing: function (openDesign) {
            if (this._drawingIsBlank() && !this._rawDirty && !this._rawRecovery) {
                this._rawDirty = false;
                if (openDesign) this._activeTab = 'design';
                this._renderAll();
                this._showToast('This drawing is already blank.');
                return true;
            }
            const parsed = SmartSvgWidget.parseSvgBlueprint(SmartSvgWidget.BLANK_SVG);
            if (parsed.error) return false;
            this._pushUndo();
            this._presetOverride = '';
            this._pendingBindingPrune = true;
            this._cleanMarkup = normalizeImportedSvgMarkup(parsed.cleanSvgMarkup);
            this._blueprint = cloneJson(parsed.blueprint);
            this._setSelection([]);
            this._studioHiddenKeys = new Set();
            this._setDrawZoneMode(false);
            this._setBoxSelectMode(false);
            this._setDrawPathMode(false);
            this._colorDraft = null;
            this._inspectorMode = 'part';
            this._rawRecovery = null;
            this._rawDirty = false;
            this._bannerDismissed = false;
            this._captureInitialDefaults();
            this._resetPreviewValues(false);
            this._previewMountSig = '';
            if (this._paneLibrary) delete this._paneLibrary.dataset.ready;
            if (openDesign) this._activeTab = 'design';
            this._renderAll();
            this._syncHeaderMeta();
            this._showToast('Drawing cleared');
            return true;
        },

        _renderRawTab: function () {
            if (!this._paneRaw) return;
            this._paneRaw.textContent = '';

            const bar = el('div', 'flex items-center justify-between gap-2 svg-studio-compact-bar');
            bar.appendChild(el('span', 'text-xs opacity-75', 'Full self-contained .svg code (includes embedded Dashboard Studio control metadata).'));
            const btns = el('div', 'flex items-center gap-2');

            const btnClear = this._button('Clear Drawing', 'clearDrawing', () => this._confirmClearDrawing(), 'ph-trash');
            const btnClean = el('button', 'btn-tool', 'Clean SVG');
            btnClean.type = 'button';
            btnClean.onclick = () => {
                if (this._rawDirty && !this._applyRawTextarea()) return;
                this._runCleanSvg();
            };

            const btnApply = el('button', 'btn-tool primary', 'Apply Raw SVG');
            btnApply.type = 'button';
            this._rawApplyDot = el('span', 'svg-studio-dirty-dot');
            this._rawApplyDot.hidden = !this._rawDirty;
            this._rawApplyDot.title = 'Unapplied Raw SVG edits';
            btnApply.appendChild(this._rawApplyDot);

            const revert = this._button('Revert Edits', 'revertRaw', () => {
                this._renderRawTab();
            }, 'ph-arrow-counter-clockwise');
            revert.hidden = true;
            btns.appendChild(revert);
            btns.appendChild(btnClear);
            btns.appendChild(btnClean);
            btns.appendChild(btnApply);
            bar.appendChild(btns);
            this._paneRaw.appendChild(bar);

            const ta = el('textarea', 'control-input svg-studio-raw-textarea');
            const initialRaw = this._rawRecovery || SmartSvgWidget.serializeSvgWithBlueprint(this._cleanMarkup, this._blueprint) || this._cleanMarkup;
            ta.value = initialRaw;
            this._rawTextarea = ta;
            this._rawDirty = !!this._rawRecovery;
            this._syncDirtyUi();
            this._paneRaw.appendChild(ta);

            const status = el('div', 'text-xs', '');
            status.setAttribute('role', 'status');
            const review = SmartSvgWidget.reviewSvgSave(this._cleanMarkup, this._blueprint);
            if (review.issues.length) this._reportIssues(status, review.issues);
            else status.textContent = [review.category, ...review.notes].filter(Boolean).join(' ');
            this._rawStatusEl = status;
            this._paneRaw.appendChild(status);

            ta.oninput = () => {
                this._rawDirty = !!this._rawRecovery || ta.value !== initialRaw;
                revert.hidden = ta.value === initialRaw;
                status.textContent = '';
                this._syncDirtyUi();
            };

            btnApply.onclick = () => this._applyRawTextarea();
        },

        _applyRawTextarea: function () {
            const ta = this._rawTextarea;
            const status = this._rawStatusEl;
            if (!ta) return false;
            const raw = ta.value.trim();
            if (!raw) return this._installBlankDrawing(false);
            if (raw.toLowerCase().indexOf('<svg') === -1) {
                if (status) this._reportIssues(status, [{ text: 'Raw SVG needs a complete <svg>…</svg> drawing. Restore the opening tag or use Revert Edits.' }]);
                return false;
            }
            const parsed = SmartSvgWidget.parseSvgBlueprint(raw);
            if (parsed.error) {
                if (status) this._reportIssues(status, [{ text: parsed.error }]);
                return false;
            }
            const review = SmartSvgWidget.reviewSvgSave(parsed.cleanSvgMarkup, parsed.blueprint);
            if (review.issues.length) {
                if (status) this._reportIssues(status, review.issues);
                return false;
            }
            if (!this._rawRecovery) this._pushUndo();
            else this._isDirty = true;
            this._rawRecovery = null;
            this._cleanMarkup = normalizeImportedSvgMarkup(parsed.cleanSvgMarkup);
            this._blueprint = cloneJson(parsed.blueprint);
            this._setSelection([]);
            this._studioHiddenKeys = new Set();
            this._setDrawZoneMode(false);
            this._bannerDismissed = false;
            this._rawDirty = false;
            this._resetPreviewValues(false);
            this._syncHeaderMeta();
            this._syncDirtyUi();
            this._syncColorChip();
            this._renderRawTab();
            this._showToast('Raw SVG applied');
            return true;
        },

        _runCleanSvg: function () {
            const raw = this._cleanMarkup || '';
            if (!raw) return;
            this._pushUndo();
            let cleaned = raw
                .replace(/<\?xml[\s\S]*?\?>\s*/gi, '')
                .replace(/<!DOCTYPE[\s\S]*?>\s*/gi, '')
                .replace(/<!--[\s\S]*?-->\s*/g, '')
                .replace(/\s+(?:inkscape|sodipodi|xmlns:(?:inkscape|sodipodi|dc|cc|rdf)):[a-zA-Z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
                .replace(/<(?:sodipodi|inkscape):[^>]*>[\s\S]*?<\/(?:sodipodi|inkscape):[^>]*>/gi, '')
                .replace(/<(?:sodipodi|inkscape):[^>]*\/>/gi, '');
            this._cleanMarkup = normalizeImportedSvgMarkup(cleaned.trim());
            this._renderAll();
            this._showToast('SVG cleaned');
        },



        _applySmartColorMapping: function (choices, skipUndo) {
            const parsed = parseSvgDoc(this._cleanMarkup);
            if (!parsed) return;
            if (!skipUndo) this._pushUndo();
            this._inlineStyleColors(parsed.svg);
            const slotMap = {};

            const replaceVal = (rawVal) => {
                const key = normalizeColorKey(rawVal);
                const action = choices[key];
                if (!action || action === 'keep') return rawVal;
                if (action.indexOf('ds:') === 0) {
                    return formatThemeCssVar(action.slice(3));
                }
                if (action === 'new_slot') {
                    if (!slotMap[key]) {
                        const idx = this._blueprint.colors.length + 1;
                        const cid = 'customColor' + idx;
                        this._blueprint.colors.push({ id: cid, label: 'Color ' + idx, default: key, basic: true });
                        slotMap[key] = formatSlotCssVar(cid, key);
                    }
                    return slotMap[key];
                }
                return rawVal;
            };

            const nodes = parsed.svg.querySelectorAll('*');
            for (let i = 0; i < nodes.length; i++) {
                const n = nodes[i];
                ['fill', 'stroke', 'stop-color'].forEach((attr) => {
                    const v = n.getAttribute(attr);
                    if (v) n.setAttribute(attr, replaceVal(v));
                });
                const st = n.getAttribute('style');
                if (st) {
                    const nextSt = st.replace(/((?:fill|stroke|stop-color)\s*:\s*)([^;]+)/gi, (_, pre, val) => {
                        return pre + replaceVal(val);
                    });
                    n.setAttribute('style', nextSt);
                }
            }
            this._cleanMarkup = serializeSvgDoc(parsed.svg);
            this._previewMountSig = '';
            if (skipUndo) {
                this._mountPreviewSvg();
                this._previewMountSig = this._cleanMarkup;
                this._syncOverlays();
                return;
            }
            this._renderAll();
            this._showToast('Theme colors applied');
        },

        _createCategoryPicker: function (selectedCategories, onChange) {
            if (typeof window.SvgGallery !== 'undefined' && typeof window.SvgGallery.createCategoryPicker === 'function') {
                return window.SvgGallery.createCategoryPicker(selectedCategories, onChange).el;
            }
            const current = SmartSvgWidget.normalizeCategories(selectedCategories);
            const selectedSet = new Set(current.map((c) => c.toLowerCase()));
            const allCats = SmartSvgWidget.normalizeCategories(SmartSvgWidget.DEFAULT_CATEGORIES.concat(current));
            const wrap = el('div', 'svg-cat-picker');
            const getSelected = () => allCats.filter((c) => selectedSet.has(c.toLowerCase()));
            const updateLimit = () => {
                for (const chip of wrap.children) chip.disabled = selectedSet.size >= 3 && !chip.classList.contains('is-selected');
            };
            allCats.forEach((cat) => {
                const chip = el('button', 'svg-cat-chip');
                chip.type = 'button';
                const active = selectedSet.has(cat.toLowerCase());
                if (active) chip.classList.add('is-selected');
                chip.setAttribute('aria-pressed', active ? 'true' : 'false');
                chip.appendChild(el('i', 'ph-bold ph-check svg-cat-chip-check'));
                chip.appendChild(el('span', '', cat));
                chip.onclick = () => {
                    const key = cat.toLowerCase();
                    const next = !selectedSet.has(key);
                    if (next) selectedSet.add(key);
                    else selectedSet.delete(key);
                    chip.classList.toggle('is-selected', next);
                    chip.setAttribute('aria-pressed', next ? 'true' : 'false');
                    updateLimit();
                    if (typeof onChange === 'function') onChange(getSelected());
                };
                wrap.appendChild(chip);
            });
            updateLimit();
            return wrap;
        },

        _syncLibraryUpdateChoice: function () {
            const btn = this._startUpdateBtn;
            const panel = this._startUpdatePanel;
            const pill = this._startUpdatePill;
            const choices = this._startChoicesEl;
            const pane = this._paneLibrary;
            const info = this._updateBannerInfo;
            const hasUpdate = Boolean(info && info.hasUpdate);
            if (hasUpdate) {
                if (pill) pill.textContent = 'v' + info.localVersion + ' -> v' + info.remoteVersion;
                if (btn && choices && btn.parentNode !== choices) {
                    const afterBtn = this._startCurrentBtn ? this._startCurrentBtn.nextSibling : null;
                    if (typeof choices.insertBefore === 'function' && afterBtn) choices.insertBefore(btn, afterBtn);
                    else choices.appendChild(btn);
                }
                if (panel && pane && panel.parentNode !== pane) {
                    const afterPanel = this._startCurrentPanel ? this._startCurrentPanel.nextSibling : null;
                    if (typeof pane.insertBefore === 'function' && afterPanel) pane.insertBefore(panel, afterPanel);
                    else pane.appendChild(panel);
                }
                if (btn) btn.hidden = false;
            } else {
                if (btn) {
                    btn.hidden = true;
                    if (btn.parentNode) btn.parentNode.removeChild(btn);
                }
                if (panel) {
                    panel.hidden = true;
                    if (panel.parentNode) panel.parentNode.removeChild(panel);
                }
            }
        },

        _downloadCurrentBackupSvg: function () {
            const full = SmartSvgWidget.serializeSvgWithBlueprint(this._cleanMarkup, this._blueprint);
            if (!full) {
                this._showToast('Could not build a backup SVG.');
                return;
            }
            const name = (this._blueprint && this._blueprint.meta && this._blueprint.meta.name) ? this._blueprint.meta.name : 'smartsvg';
            if (typeof SmartSvgWidget._performDirectDownload === 'function') {
                SmartSvgWidget._performDirectDownload(full, name + '-backup');
                return;
            }
            const blob = new Blob([full], { type: 'image/svg+xml;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = name.replace(/[^a-z0-9_-]+/gi, '-').toLowerCase() + '-backup.svg';
            document.body.appendChild(a);
            a.click();
            if (a.parentNode) a.parentNode.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        },

        _checkCommunityUpdate: async function () {
            if (!this._root || !this._blueprint) return;
            const lib = (this._blueprint.meta && this._blueprint.meta.library) ? this._blueprint.meta.library : null;
            if (!lib || lib.source !== 'community' || !lib.id) return;

            if (typeof window.SvgCommunityClient === 'undefined' && typeof WidgetScriptLoader !== 'undefined' && typeof WidgetScriptLoader.loadScript === 'function') {
                try {
                    await WidgetScriptLoader.loadScript('svg-community-client.js');
                } catch (_e) { return; }
            }
            if (!this._root || typeof window.SvgCommunityClient === 'undefined') return;

            try {
                const raw = (this._widget && this._widget.overrides && this._widget.overrides.svgCode)
                    ? this._widget.overrides.svgCode
                    : SmartSvgWidget.serializeSvgWithBlueprint(this._cleanMarkup, this._blueprint);
                const info = await window.SvgCommunityClient.checkForUpdate(raw);
                if (!this._root || !info || !info.hasUpdate) return;
                const prev = this._updateBannerInfo;
                const changed = !prev || prev.remoteVersion !== info.remoteVersion || prev.locallyModified !== info.locallyModified;
                this._updateBannerInfo = info;
                this._renderUpdateBanner();
                this._syncTabBadges();
                this._syncLibraryUpdateChoice();
                if (this._requestedUpdateFocus && this._startSelectFn) {
                    this._requestedUpdateFocus = false;
                    this._startSelectFn('update');
                } else if (changed && this._startUpdatePanel && !this._startUpdatePanel.hidden) {
                    void this._renderUpdatePanel(this._startUpdatePanel);
                }
            } catch (_e) { /* offline: skip update banner quietly */ }
        },

        _renderUpdateBanner: function () {
            const onUpdatePage = Boolean(this._activeTab === 'library' && this._startUpdatePanel && !this._startUpdatePanel.hidden);
            if (!this._updateBanner || !this._updateBannerInfo || this._updateBannerDismissed || onUpdatePage) {
                if (this._updateBanner) this._updateBanner.hidden = true;
                return;
            }
            const info = this._updateBannerInfo;
            const remote = info.remote || {};
            const bar = this._updateBanner;
            bar.innerHTML = '';

            const left = el('div', 'svg-studio-update-info');
            const ico = el('i', 'ph-bold ph-cloud-arrow-down');
            left.appendChild(ico);

            const dt = remote.updatedAt ? new Date(remote.updatedAt).toLocaleDateString() : '';
            let msg = 'Community update available: v' + info.localVersion + ' -> v' + info.remoteVersion +
                (remote.author ? (' by ' + remote.author) : '') +
                (dt ? (' (' + dt + ')') : '') + '.';
            if (info.changeNote) msg += ' Note: ' + info.changeNote;
            if (info.locallyModified) msg += ' Your copy has local edits.';
            left.appendChild(el('span', '', msg));

            const acts = el('div', 'svg-studio-update-actions');
            const btnReview = el('button', 'btn-tool primary');
            btnReview.type = 'button';
            btnReview.textContent = 'Review Update';
            btnReview.onclick = () => {
                if (this._draft || this._colorDraft) {
                    this._showToast('Apply or cancel the current preview first.');
                    return;
                }
                this._pendingFocus = 'update';
                this._activeTab = 'library';
                this._renderAll();
                if (this._startSelectFn) this._startSelectFn('update');
            };

            const btnDismiss = el('button', 'btn-tool');
            btnDismiss.type = 'button';
            btnDismiss.textContent = 'Dismiss';
            btnDismiss.onclick = () => {
                this._updateBannerDismissed = true;
                bar.hidden = true;
            };

            acts.appendChild(btnReview);
            acts.appendChild(btnDismiss);
            bar.appendChild(left);
            bar.appendChild(acts);
            bar.hidden = false;
        },

        _renderUpdatePanel: async function (panel) {
            if (!panel) return;
            this._updateBannerDismissed = true;
            if (this._updateBanner) this._updateBanner.hidden = true;
            panel.replaceChildren();
            const info = this._updateBannerInfo;
            if (!info || !info.hasUpdate || !info.remote) {
                panel.appendChild(el('p', 'svg-studio-note', 'This widget is up to date.'));
                return;
            }
            const remote = info.remote;
            const cacheKey = remote.id + '@' + info.remoteVersion;

            if (!this._updateCandidate || this._updateCandidate.key !== cacheKey) {
                panel.appendChild(el('p', 'svg-studio-note', 'Loading update details and analyzing your settings...'));
                try {
                    const res = await window.SvgCommunityClient.fetchCommunitySvg(remote.id, false);
                    if (!this._root || !panel.isConnected) return;
                    if (!res || !res.svg) throw new Error('The server returned an empty SVG.');
                    const newParsed = SmartSvgWidget.parseSvgBlueprint(res.svg);
                    if (newParsed.error) throw new Error(newParsed.error);
                    const setupProblem = SmartSvgWidget.reviewSetup(newParsed.blueprint).issues[0];
                    if (setupProblem) throw new Error(setupProblem.text);
                    this._updateCandidate = { key: cacheKey, res: res, parsed: newParsed };
                } catch (err) {
                    if (!this._root || !panel.isConnected) return;
                    panel.replaceChildren();
                    const errBox = el('div', 'svg-update-callout is-error');
                    errBox.appendChild(el('i', 'ph-bold ph-warning-circle'));
                    errBox.appendChild(el('span', '', 'Could not load update details. ' + (err && err.message ? err.message : String(err))));
                    panel.appendChild(errBox);
                    const retryBtn = this._button('Retry', 'retryUpdate', () => {
                        this._updateCandidate = null;
                        void this._renderUpdatePanel(panel);
                    }, 'ph-arrow-clockwise');
                    panel.appendChild(retryBtn);
                    return;
                }
            }

            if (!this._root || !panel.isConnected) return;
            panel.replaceChildren();
            const candidate = this._updateCandidate;
            const res = candidate.res;
            const newParsed = candidate.parsed;
            const analysis = SmartSvgWidget.analyzeSvgUpgrade(this._widget, this._blueprint, newParsed.blueprint);

            // Header
            const hdr = el('div', 'svg-update-header');
            const titleWrap = el('div', 'svg-update-title-wrap');
            titleWrap.appendChild(el('h3', 'svg-update-title', (newParsed.blueprint.meta && newParsed.blueprint.meta.name) || remote.name || 'SmartSVG Widget'));
            const dt = remote.updatedAt ? new Date(remote.updatedAt).toLocaleDateString() : '';
            const metaLine = [
                remote.author ? ('by ' + remote.author) : '',
                dt
            ].filter(Boolean).join(' · ');
            if (metaLine) titleWrap.appendChild(el('span', 'svg-studio-note', metaLine));
            hdr.appendChild(titleWrap);

            const verBadge = el('div', 'svg-update-versions');
            verBadge.appendChild(el('span', 'svg-update-ver-old', 'v' + info.localVersion));
            verBadge.appendChild(el('i', 'ph-bold ph-arrow-right'));
            verBadge.appendChild(el('span', 'svg-update-ver-new', 'v' + info.remoteVersion));
            hdr.appendChild(verBadge);
            panel.appendChild(hdr);

            // Callouts
            if (analysis.appVersionBlocked) {
                const blk = el('div', 'svg-update-callout is-error');
                blk.appendChild(el('i', 'ph-bold ph-prohibit'));
                blk.appendChild(el('span', '', 'This update requires Dashboard Studio ' + analysis.minAppVersion + ' or newer. Update Dashboard Studio first before installing this widget update.'));
                panel.appendChild(blk);
            }
            if (info.locallyModified) {
                const warn = el('div', 'svg-update-callout is-warn');
                warn.appendChild(el('i', 'ph-bold ph-warning'));
                warn.appendChild(el('span', '', 'Your copy has local SVG edits that will be replaced by this update. Download a backup first if you want to keep them.'));
                panel.appendChild(warn);
            }
            if (analysis.setupChanged) {
                const infoBox = el('div', 'svg-update-callout is-info');
                infoBox.appendChild(el('i', 'ph-bold ph-info'));
                infoBox.appendChild(el('span', '', 'Topic setup or companion code changed in this update. Review Connect Topics after updating.'));
                panel.appendChild(infoBox);
            }

            // Changelog between localVersion and remoteVersion
            const rawHistory = (res.meta && Array.isArray(res.meta.changeHistory) && res.meta.changeHistory.length)
                ? res.meta.changeHistory
                : (Array.isArray(info.changeHistory) ? info.changeHistory : []);
            let relevantHistory = rawHistory.filter((h) => h && Number(h.version) > Number(info.localVersion));
            relevantHistory.sort((a, b) => Number(b.version) - Number(a.version));
            if (!relevantHistory.length) {
                relevantHistory = [{ version: info.remoteVersion, date: remote.updatedAt || '', note: info.changeNote || 'Updated widget' }];
            }

            const histSection = el('div', 'svg-update-section');
            histSection.appendChild(el('div', 'svg-update-section-title', 'What Changed'));
            const histList = el('ul', 'svg-update-history');
            relevantHistory.forEach((h) => {
                const li = el('li', 'svg-update-history-item');
                const hVer = el('span', 'svg-update-history-ver', 'v' + h.version);
                li.appendChild(hVer);
                if (h.date) {
                    const hDate = el('span', 'svg-update-history-date', new Date(h.date).toLocaleDateString());
                    li.appendChild(hDate);
                }
                li.appendChild(el('span', 'svg-update-history-note', String(h.note || 'Updated widget')));
                histList.appendChild(li);
            });
            histSection.appendChild(histList);
            panel.appendChild(histSection);

            // Configured settings impact table
            const impactSection = el('div', 'svg-update-section');
            impactSection.appendChild(el('div', 'svg-update-section-title', 'Your Configured Settings'));

            const summary = el('div', 'svg-update-summary');
            const addChip = (label, cls) => {
                const chip = el('span', 'svg-update-status ' + cls, label);
                summary.appendChild(chip);
            };
            addChip(analysis.counts.kept + ' Kept', 'is-kept');
            addChip(analysis.counts.reset + ' Reset to Default', 'is-reset');
            addChip(analysis.counts.removed + ' Removed', 'is-removed');
            if (analysis.counts.added > 0) addChip(analysis.counts.added + ' New', 'is-new');
            impactSection.appendChild(summary);

            if (analysis.rows.length > 0) {
                const wrap = el('div', 'svg-update-table-wrap');
                const table = el('table', 'svg-update-table');
                const thead = el('thead');
                const hrow = el('tr');
                ['Setting', 'Current', 'Result', 'Details'].forEach((t) => hrow.appendChild(el('th', '', t)));
                thead.appendChild(hrow);
                table.appendChild(thead);

                const tbody = el('tbody');
                const statusLabel = { kept: 'Kept', reset: 'Reset to Default', removed: 'Removed' };
                analysis.rows.forEach((row) => {
                    const tr = el('tr');
                    const tdName = el('td', 'svg-update-cell-name');
                    tdName.appendChild(el('span', '', row.label));
                    tdName.appendChild(el('span', 'svg-update-cell-kind', row.kind));
                    tr.appendChild(tdName);

                    tr.appendChild(el('td', 'svg-update-cell-val', row.configured));

                    const tdStatus = el('td');
                    tdStatus.appendChild(el('span', 'svg-update-status is-' + row.status, statusLabel[row.status] || row.status));
                    tr.appendChild(tdStatus);

                    tr.appendChild(el('td', 'svg-update-cell-detail', row.detail));
                    tbody.appendChild(tr);
                });
                table.appendChild(tbody);
                wrap.appendChild(table);
                impactSection.appendChild(wrap);
            } else {
                impactSection.appendChild(el('p', 'svg-studio-note', 'No custom settings or topic bindings are affected. Updated defaults will be applied cleanly.'));
            }

            if (analysis.newSettings.length > 0) {
                const details = el('details', 'svg-update-new-details');
                details.appendChild(el('summary', '', 'New settings added (' + analysis.newSettings.length + ')'));
                const list = el('ul', 'svg-update-new-list');
                analysis.newSettings.forEach((ns) => {
                    const li = el('li');
                    li.textContent = ns.label + ' (' + ns.kind + (ns.type ? (', ' + ns.type) : '') + ')';
                    list.appendChild(li);
                });
                details.appendChild(list);
                impactSection.appendChild(details);
            }
            panel.appendChild(impactSection);

            // Actions
            const acts = el('div', 'svg-update-actions');
            const btnInstall = this._button('Update to v' + info.remoteVersion, 'installUpdate', () => {
                void this._installCommunityUpdate(btnInstall, res, newParsed, analysis);
            }, 'ph-cloud-arrow-down', true);
            btnInstall.disabled = analysis.appVersionBlocked;
            acts.appendChild(btnInstall);

            if (info.locallyModified) {
                acts.appendChild(this._button('Download Backup .svg', 'backupSvg', () => this._downloadCurrentBackupSvg(), 'ph-download-simple'));
            }

            acts.appendChild(this._button('Skip for Now', 'skipUpdate', () => {
                this._updateBannerDismissed = true;
                if (this._updateBanner) this._updateBanner.hidden = true;
                if (this._startSelectFn) this._startSelectFn('current');
            }, 'ph-x'));
            panel.appendChild(acts);
        },

        _installCommunityUpdate: async function (btnEl, candidateRes, newParsed, analysis) {
            if (!this._updateBannerInfo || !this._updateBannerInfo.remote) return;
            const remote = this._updateBannerInfo.remote;
            const newVer = (candidateRes.meta && candidateRes.meta.version) ? candidateRes.meta.version : this._updateBannerInfo.remoteVersion;
            if (btnEl) {
                btnEl.disabled = true;
                btnEl.textContent = 'Updating...';
            }
            try {
                if (typeof window.SvgCommunityClient !== 'undefined') {
                    void window.SvgCommunityClient.fetchCommunitySvg(remote.id, true).catch(() => {});
                }
                const oldBp = cloneJson(this._blueprint);
                const applied = await SmartSvgWidget.applySvgToWidget(this._widget, candidateRes.svg, {
                    presetId: '',
                    preserveBindings: true,
                    adoptNewDefaults: true,
                    skipRepeaterConfirm: true
                });
                if (!applied) {
                    if (btnEl) {
                        btnEl.disabled = false;
                        btnEl.textContent = 'Update to v' + newVer;
                    }
                    return;
                }

                this._cleanMarkup = normalizeImportedSvgMarkup(newParsed.cleanSvgMarkup || '');
                this._blueprint = cloneJson(newParsed.blueprint);
                this._pendingBindingPrune = false;
                this._isDirty = false;
                this._rawDirty = false;
                this._updateBannerInfo = null;
                this._updateCandidate = null;
                this._updateBannerDismissed = true;
                if (this._updateBanner) this._updateBanner.hidden = true;
                this._captureInitialDefaults();
                this._setSelection([]);
                this._studioHiddenKeys = new Set();
                this._bannerDismissed = false;
                this._resetPreviewValues(false);
                if (this._paneLibrary) delete this._paneLibrary.dataset.ready;
                this._pendingFocus = 'current';
                this._renderAll();
                this._syncHeaderMeta();
                this._syncDirtyUi();
                this._syncTabBadges();

                const counts = analysis && analysis.counts ? analysis.counts : { kept: 0, reset: 0, removed: 0 };
                this._showToast(
                    'Updated to v' + newVer + '. ' +
                    counts.kept + ' kept, ' +
                    counts.reset + ' reset, ' +
                    counts.removed + ' removed. You can use Undo on the dashboard to revert.'
                );
                if (analysis && analysis.setupChanged && typeof SvgSetup !== 'undefined' && typeof SvgSetup.updated === 'function') {
                    SvgSetup.updated(oldBp, newParsed.blueprint, this._widget);
                }
            } catch (err) {
                this._showToast('Could not apply the library update. ' + (err && err.message ? err.message : String(err)));
                if (btnEl) {
                    btnEl.disabled = false;
                    btnEl.textContent = 'Update to v' + newVer;
                }
            }
        },


        _closeSubModal: function () {
            if (this._subModal) {
                this._cleanupTrackedControls(this._subModal);
                if (this._subModal.parentNode) {
                    this._subModal.parentNode.removeChild(this._subModal);
                }
            }
            this._subModal = null;
        },

        _labeledField: function (label, ctrl) {
            const w = el('div', 'tfe-field');
            if (FIELD_TIPS[label]) w.dataset.editorTooltip = 'smartsvg.' + FIELD_TIPS[label];
            if (ctrl.matches('input,select,textarea')) ctrl.setAttribute('aria-label', label);
            w.appendChild(el('label', 'control-label tfe-field-label', label));
            w.appendChild(ctrl);
            return w;
        },

        _makeInput: function (type, val, onChange, onLive) {
            const inp = el('input', 'control-input');
            inp.type = type || 'text';
            inp.value = val != null ? String(val) : '';
            if (typeof onLive === 'function') {
                inp.oninput = () => onLive(inp.value);
                inp.onchange = () => { if (typeof onChange === 'function') onChange(inp.value); };
                inp.onkeydown = (e) => {
                    if (e.key === 'Enter') {
                        e.preventDefault();
                        inp.blur();
                    }
                };
            } else if (typeof onChange === 'function') {
                inp.oninput = () => {
                    this._editingInput = inp;
                    try { onChange(inp.value); }
                    finally { this._editingInput = null; }
                };
                inp.addEventListener('blur', () => { inp._undoCaptured = false; });
            }
            return inp;
        },

        _makePhosphorIconField: function (value, onChange) {
            const row = el('div', 'svg-studio-icon-pick');
            const inp = el('input', 'control-input');
            inp.type = 'text';
            inp.placeholder = 'ph-sliders';
            inp.value = value || 'ph-sliders';
            inp.setAttribute('aria-label', 'Section Icon');
            inp.spellcheck = false;
            const btn = el('button', 'btn-tool svg-studio-icon-pick-btn');
            btn.type = 'button';
            btn.title = 'Choose a Phosphor icon';
            btn.setAttribute('aria-label', 'Choose a Phosphor icon');
            const paint = () => {
                const cls = String(inp.value || '').trim() || 'ph-sliders';
                btn.textContent = '';
                btn.appendChild(el('i', 'ph-bold ' + cls));
            };
            const normalize = (raw) => {
                let cls = String(raw || '').trim();
                if (!cls) return 'ph-sliders';
                if (cls.indexOf('ph-') !== 0) cls = 'ph-' + cls.replace(/^ph\s+/, '');
                return cls;
            };
            const commit = (raw) => {
                const cls = normalize(raw);
                inp.value = cls;
                paint();
                if (typeof onChange === 'function' && cls !== value) onChange(cls);
            };
            paint();
            inp.addEventListener('change', () => commit(inp.value));
            btn.onclick = () => {
                if (typeof Dashboard === 'undefined' || typeof Dashboard.openIconBrowser !== 'function') return;
                Dashboard.openIconBrowser(inp.value || 'ph-sliders', (iconClass) => commit(iconClass));
            };
            row.appendChild(inp);
            row.appendChild(btn);
            return row;
        },

        _makeSelect: function (options, val, onChange, settings) {
            if (typeof Editor !== 'undefined' && typeof Editor.createCustomSelect === 'function') {
                const wrapper = Editor.createCustomSelect(options || [], val != null ? String(val) : '', settings);
                wrapper.onchange = () => {
                    if (typeof onChange === 'function') onChange(wrapper.value);
                };
                if (!this._trackedSelects) this._trackedSelects = [];
                this._trackedSelects.push(wrapper);
                return wrapper;
            }
            const sel = el('select', 'control-input');
            (options || []).forEach((o) => {
                const opt = el('option', '', o.text != null ? o.text : o.value);
                opt.value = o.value;
                sel.appendChild(opt);
            });
            sel.value = val != null ? String(val) : '';
            sel.onchange = () => onChange(sel.value);
            return sel;
        },

        _makeCheckbox: function (label, checked, onChange) {
            const row = el('label', 'ds-checkbox-row' + (checked ? ' is-checked' : ''));
            if (FIELD_TIPS[label]) row.dataset.editorTooltip = 'smartsvg.' + FIELD_TIPS[label];
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.className = 'ds-checkbox';
            cb.checked = !!checked;
            cb.onchange = () => {
                row.classList.toggle('is-checked', cb.checked);
                if (typeof onChange === 'function') onChange(cb.checked);
            };
            row.appendChild(cb);
            row.appendChild(el('span', 'ds-checkbox-row__status', label));
            return row;
        },

        _makeColorPicker: function (opts) {
            const o = opts || {};
            if (typeof EditorColorPicker !== 'undefined' && typeof EditorColorPicker.attach === 'function' && o.mountEl) {
                const ctrl = EditorColorPicker.attach({
                    mountCard: o.mountEl,
                    allowThemeTokens: true,
                    positionMode: 'anchor',
                    zIndex: 10060,
                    triggerTitle: o.title || 'Choose theme or custom color',
                    getRaw: o.getRaw,
                    setValue: o.setValue,
                    onClear: o.onClear
                });
                if (ctrl) {
                    if (!this._trackedColorPickers) this._trackedColorPickers = [];
                    this._trackedColorPickers.push(ctrl);
                }
                return ctrl;
            }
            // Fallback when EditorColorPicker is not loaded
            const tokenOpts = getThemeTokensList().map((t) => ({ value: '@' + t.key, text: 'Theme: ' + t.label }));
            const cur = o.getRaw ? o.getRaw() : '';
            if (cur && !tokenOpts.some((t) => t.value === cur)) {
                tokenOpts.unshift({ value: cur, text: cur });
            }
            const sel = this._makeSelect(tokenOpts, cur, (v) => {
                if (typeof o.setValue === 'function') o.setValue(v, true, 'theme');
            });
            if (o.mountEl) o.mountEl.appendChild(sel);
            return null;
        }
    };

    global.SvgStudioEditor = SvgStudioEditor;
})(typeof window !== 'undefined' ? window : this);
