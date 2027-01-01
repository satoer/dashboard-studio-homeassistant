// SVG interface styling is opt-in. Artwork retains its authored geometry.
class SvgDesign {
    static get specs() {
        if (!this._specs) {
            this._specs = [
                ['panel-bg', 'Background', '@surface'],
                ['panel-opacity', 'Background Opacity', 100],
                ['panel-radius', 'Corner Radius', 12, 'defaultCornerRadius'],
                ['panel-border', 'Border Color', '@border', 'borderColor'],
                ['panel-border-width', 'Border Width', 1, 'defaultBorderWidth'],
                ['panel-border-opacity', 'Border Opacity', 100, 'defaultBorderOpacity'],
                ['inset-bg', 'Background', '@surfaceAlt'],
                ['inset-opacity', 'Background Opacity', 100],
                ['inset-radius', 'Corner Radius', 6, 'panel-radius'],
                ['divider-color', 'Color', '@border'],
                ['divider-width', 'Width', 1],
                ['divider-opacity', 'Opacity', 60],
                ['button-radius', 'Corner Radius', 12, 'panel-radius'],
                ['button-bg', 'Background', '@surfaceHover'],
                ['button-active-bg', 'Background (On)', '@accent'],
                ['button-inactive-bg', 'Background (Off)', '@controlOff'],
                ['button-text', 'Text Color', '@text'],
                ['button-active-text', 'Text Color (On)', '@onAccent'],
                ['button-border', 'Border Color', '@border', 'panel-border'],
                ['button-border-width', 'Border Width', 1, 'panel-border-width'],
                ['button-border-opacity', 'Border Opacity', 100, 'panel-border-opacity'],
                ['button-disabled-opacity', 'Disabled Opacity', 40],
                ['icon-stroke-width', 'Stroke Width', 2],
                ['icon-linecap', 'Line Cap', 'round', '', ['round', 'butt', 'square']],
                ['icon-linejoin', 'Line Join', 'round', '', ['round', 'miter', 'bevel']]
            ].map(function (a) {
                const prop = a[0].replace(/-([a-z])/g, function (_, c) { return c.toUpperCase(); });
                const key = 'svgDesign' + prop[0].toUpperCase() + prop.slice(1);
                return { name: a[0], prop: prop, key: key, label: a[1], fallback: a[2], from: a[3],
                    options: a[4], type: a[4] ? 'select' : typeof a[2] === 'number' ? 'number' : 'color' };
            });
        }
        return this._specs;
    }

    static resolve(local) {
        const master = typeof MASTER_SETTINGS === 'undefined' ? {} : MASTER_SETTINGS;
        const out = {};
        this.specs.forEach(function (s) {
            let v = local && local[s.prop];
            if (v == null || v === '') v = master[s.key];
            if (v == null || v === '') {
                v = s.from && s.from.indexOf('-') !== -1 ? out[s.from] : master[s.from];
                if (s.name === 'inset-radius' && v != null) v /= 2;
            }
            if (v == null || v === '' || (s.options && s.options.indexOf(v) < 0)) v = s.fallback;
            if (s.type === 'number') v = isFinite(Number(v)) ? Math.max(0, Number(v)) : s.fallback;
            out[s.name] = v;
        });
        return out;
    }

    static fields(instance) {
        const fields = [];
        const balance = function (row) {
            for (let i = 0; i < row.length;) {
                const remaining = row.length - i;
                const count = remaining === 4 ? 2 : Math.min(3, remaining);
                for (let j = 0; j < count; j++) row[i++].cols = 12 / count;
            }
        };
        let row = [];
        let last;
        this.specs.forEach(function (s) {
            const group = s.name.split('-')[0];
            if (last !== group || s.name === 'button-text' || s.name === 'button-border') {
                balance(row);
                row = [];
            }
            if (last !== group) {
                fields.push({ type: 'heading', label: group[0].toUpperCase() + group.slice(1) + 's', cols: 12 });
                last = group;
            }
            const f = { key: s.key, label: s.label, type: s.type, cols: 4, noBind: true, svgDesignToken: s.name };
            if (instance) f.objectNested = { root: 'svgDesign', prop: s.prop };
            if (s.type === 'number') {
                f.min = 0;
                f.step = 0.5;
                if (/opacity$/.test(s.name)) { f.max = 100; f.step = 1; }
            }
            if (s.options) f.options = s.options.map(function (v) { return { value: v, text: v[0].toUpperCase() + v.slice(1) }; });
            row.push(f);
            fields.push(f);
        });
        balance(row);
        return fields;
    }

    // Built-in widgets save a snapshot of the SVG. Match only stock layers
    // and copy design references, never the template's data or behaviors.
    static linkSavedLayers(saved, current) {
        const parser = new DOMParser();
        const doc = parser.parseFromString(saved, 'image/svg+xml');
        const reference = parser.parseFromString(current, 'image/svg+xml');
        if (doc.querySelector('parsererror') || reference.querySelector('parsererror') ||
            doc.documentElement.getAttribute('viewBox') !== reference.documentElement.getAttribute('viewBox')) return null;

        // Older unit variants covered the panel with an opaque duplicate.
        const masks = doc.querySelectorAll('rect[id^="range-bg-"],rect[id^="target-bg-"],rect[id^="current-bg-"]');
        masks.forEach(function (rect) {
            if (!reference.getElementById(rect.id) && !rect.hasAttribute('style') &&
                /^var\(--ds-surfaceAlt,/.test(rect.getAttribute('fill') || '')) rect.remove();
        });
        const before = doc.querySelectorAll('*');
        const after = reference.querySelectorAll('*');
        if (before.length !== after.length) return null;
        let changed = false;
        for (let i = 0; i < before.length; i++) {
            const node = before[i];
            const ref = after[i];
            if (node.localName !== ref.localName || node.id !== ref.id) return null;
            if (node.hasAttribute('data-design-role')) continue;
            for (const attr of ['fill', 'stroke', 'fill-opacity', 'stroke-opacity', 'stroke-width', 'stroke-linecap', 'stroke-linejoin']) {
                const value = ref.getAttribute(attr);
                if (!value || !/^var\(--ds-(panel|inset|divider|button|icon)-/.test(value)) continue;
                const old = node.getAttribute(attr);
                // Keep explicit paints, widths and other authored overrides.
                const fallback = value.slice(value.indexOf(',') + 1, -1).trim();
                if (old && old !== fallback && !(old.startsWith('var(') && old.endsWith(fallback + ')'))) continue;
                node.setAttribute(attr, value);
                changed = true;
            }
            if (node.localName === 'rect' && node.getAttribute('rx') === ref.getAttribute('rx') &&
                !node.hasAttribute('ry') && !node.style.rx && !node.style.ry) {
                for (const axis of ['rx', 'ry']) {
                    const value = ref.style.getPropertyValue(axis);
                    if (value.indexOf('var(--ds-') === 0) node.style.setProperty(axis, value);
                }
            }
        }
        return changed ? new XMLSerializer().serializeToString(doc.documentElement) : null;
    }

    static sync(host, c, cache, theme) {
        const svg = cache.designSvg && cache.designSvg.parentNode === host ? cache.designSvg : host.querySelector('svg');
        if (!svg) return;
        const fit = [svg.getAttribute('viewBox'), svg.getAttribute('preserveAspectRatio'), c && c.width, c && c.height, c && c.svgPadding].join('|');
        const epoch = typeof Dashboard !== 'undefined' ? Dashboard._globalConfigEpoch : null;
        const local = c && c.svgDesign;
        if (cache.designSvg === svg && cache.observer && epoch != null && cache.designEpoch === epoch &&
            cache.designLocal === local && cache.designTheme === theme && cache.designFit === fit) return;
        cache.designFit = fit;
        cache.designEpoch = epoch;
        cache.designTheme = theme;
        cache.designLocal = local;
        const values = this.resolve(local);
        const sig = theme + JSON.stringify(values) + fit;
        if (cache.designSvg !== svg) {
            if (cache.observer) cache.observer.disconnect();
            cache.designSvg = svg;
            cache.designSig = null;
            cache.stretched = false;
            if (!cache.gallery && typeof ResizeObserver !== 'undefined') {
                cache.observer = new ResizeObserver(function () { SvgDesign.paint(host, cache); });
                cache.observer.observe(svg);
            }
        }
        if (cache.designSig === sig && cache.observer) return;
        cache.designSig = sig;
        cache.designValues = values;
        cache.dimmed = c && c.deactivated ? BaseWidget.getDeactivatedColor(c) : '';
        this.paint(host, cache);
    }

    static paint(host, cache) {
        const svg = cache.designSvg;
        const vb = svg.viewBox && svg.viewBox.baseVal;
        const par = svg.getAttribute('preserveAspectRatio') || '';
        // Thumbnails share one design-space scale. Pixel compensation would
        // turn small cards into pills and make fine strokes dominate the art.
        let sx = !cache.gallery && vb && vb.width ? svg.clientWidth / vb.width || 1 : 1;
        let sy = !cache.gallery && vb && vb.height ? svg.clientHeight / vb.height || 1 : 1;
        if (par !== 'none') sx = sy = /slice/.test(par) ? Math.max(sx, sy) : Math.min(sx, sy);
        // A non-uniform transform needs non-scaling strokes to keep both axes
        // the same thickness. The outer dashboard transform still applies.
        const stretched = par === 'none' && Math.abs(sx - sy) > 0.0001;
        const screen = stretched && svg.getScreenCTM ? svg.getScreenCTM() : null;
        const scale = stretched ? (screen ? sx / (Math.hypot(screen.a, screen.b) || sx) : 1) : sx;
        if (stretched !== cache.stretched) {
            cache.stretched = stretched;
            if (stretched) {
                const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
                style.setAttribute('data-ds-runtime', '1');
                const scope = '[data-ds-svg-scope="' + svg.getAttribute('data-ds-svg-scope') + '"] ';
                style.textContent = ['panel-border', 'button-border', 'divider', 'icon-stroke'].map(function (k) {
                    const token = '--ds-' + k + '-width';
                    return scope + '[stroke-width*="' + token + '"],' + scope + '[style*="' + token + '"]';
                }).join(',') + '{vector-effect:non-scaling-stroke}';
                svg.appendChild(style);
                cache.strokeStyle = style;
            } else if (cache.strokeStyle) {
                cache.strokeStyle.remove();
                cache.strokeStyle = null;
            }
        }
        const set = function (key, v) {
            if (host.style.getPropertyValue(key) !== String(v)) host.style.setProperty(key, String(v));
        };
        this.specs.forEach(function (s) {
            let v = cache.designValues[s.name];
            const key = '--ds-' + s.name;
            if (s.type === 'color') v = cache.dimmed || BaseWidget.resolveCssColor(v);
            if (/opacity$/.test(s.name)) v = Math.min(1, v / 100);
            if (/width$/.test(s.name)) v /= scale;
            if (/radius$/.test(s.name)) {
                if (cache.gallery) v = s.fallback;
                set(key + '-y', (v / sy) + 'px');
                v = (v / sx) + 'px';
            }
            set(key, v);
        });
        // Legacy viewers may ignore CSS geometry on SVG rectangles.
        if (typeof CSS === 'undefined' || !CSS.supports('rx', '1px')) {
            svg.querySelectorAll('rect[style*="radius"]').forEach(function (rect) {
                const m = /var\((--ds-[a-z]+-radius)/.exec(rect.getAttribute('style'));
                if (!m) return;
                rect.setAttribute('rx', host.style.getPropertyValue(m[1]));
                rect.setAttribute('ry', host.style.getPropertyValue(m[1] + '-y'));
            });
        }
    }
}

// Runtime field keys are flat so the standard editor, formulas and live topics
// work unchanged. The save boundary folds them into ordered repeater records.
class SvgRows {
    static id() {
        return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    }

    static prefix(id) { return 'dsr' + id + '_'; }

    static key(field, id) {
        return field.replace(/^(svg(?:In|Col|Act|Sl)_)/, '$1' + this.prefix(id));
    }

    static pack(data, order, bindings) {
        if (!order) return data;
        const nested = {};
        const byId = Object.create(null);
        Object.keys(order).forEach(function (name) {
            if (!Array.isArray(order[name]) || SmartSvgWidget._isUnsafeKey(name)) return;
            nested[name] = order[name].map(function (row) {
                const entry = bindings ? {} : { id: row.id };
                byId[row.id] = entry;
                return entry;
            });
        });
        Object.keys(data).forEach(function (key) {
            const m = /^(svg(?:In|Col|Act|Sl)_)dsr([a-z0-9]+)_(.+)$/.exec(key);
            if (!m || !byId[m[2]]) return;
            byId[m[2]][m[1] + m[3]] = data[key];
            delete data[key];
        });
        const shared = {};
        Object.keys(data).forEach(key => {
            const m = /^(svg(?:Col|Act|Sl)_)dsr(auto[a-z0-9]+shared)_(.+)$/.exec(key);
            if (!m) return;
            if (!shared[m[2]]) shared[m[2]] = {};
            shared[m[2]][m[1] + m[3]] = data[key];
            delete data[key];
        });
        if (Object.keys(shared).length) data.svgShared = shared;
        data.svgRepeaters = nested;
        return data;
    }

    static unpack(ov, bindings) {
        const a = Object.assign({}, ov);
        const b = Object.assign({}, bindings);
        [a,b].forEach(bag => {
            Object.keys(bag.svgShared || {}).forEach(id => {
                if (!/^auto[a-z0-9]+shared$/.test(id)) return;
                Object.keys(bag.svgShared[id]).forEach(key => {
                    if (/^svg(Col|Act|Sl)_/.test(key)) bag[SvgRows.key(key, id)] = bag.svgShared[id][key];
                });
            });
            delete bag.svgShared;
        });
        const order = {};
        const used = new Set();
        Object.keys(a.svgRepeaters || {}).forEach(function (name) {
            if (SmartSvgWidget._isUnsafeKey(name) || !Array.isArray(a.svgRepeaters[name])) return;
            order[name] = a.svgRepeaters[name].map(function (r, i) {
                const id = r && /^[a-z0-9]{1,48}$/.test(r.id || '') && !used.has(r.id) ? r.id : SvgRows.id();
                used.add(id);
                const expand = function (dest, row) {
                    Object.keys(row || {}).forEach(function (key) {
                        if (/^svg(In|Col|Sl|Act)_/.test(key)) dest[SvgRows.key(key, id)] = row[key];
                    });
                };
                expand(a, r);
                expand(b, b.svgRepeaters && b.svgRepeaters[name] && b.svgRepeaters[name][i]);
                return { id: id };
            });
        });
        if (a.svgRepeaters) a.svgRepeaters = order;
        delete b.svgRepeaters;
        return [a, b];
    }

    static normalize(raw, bp) {
        if (raw.repeaters == null) return;
        if (!Array.isArray(raw.repeaters)) throw Error('Put repeaters in a JSON array, with one object per list. Omit repeaters for a single item.');
        if (!raw.repeaters.length) return;
        const seen = new Set();
        let budget = 200;
        const valid = function (id) {
            return typeof id === 'string' && /^[a-zA-Z][\w.-]{0,79}$/.test(id) && !(id in Object.prototype);
        };
        raw.repeaters.forEach(function (r, index) {
            const where = 'repeaters[' + index + ']';
            if (!r || !valid(r.id) || !valid(r.templateId)) throw Error(where + ' needs id and templateId. Start each with a letter and use up to 80 letters, digits, dots, underscores or hyphens.');
            if (seen.has(r.id)) throw Error(where + ' has a duplicate ID "' + r.id + '". Give each list a unique id and update its topic mapping.');
            if (r.repeaters) throw Error('List "' + r.id + '" contains nested repeaters. Move each list to the top-level repeaters array with its own group.');
            seen.add(r.id);
            const layout = r.layout || 'vertical';
            if (r.sizing != null && ['fixed', 'grow', 'fit'].indexOf(r.sizing) < 0) throw Error('Invalid sizing for ' + r.id + '. Choose fixed, grow or fit, or omit sizing.');
            const cols = layout === 'vertical' ? 1 : layout === 'horizontal' ? r.max : r.columns;
            const min = r.min == null ? 1 : r.min;
            const count = r.defaultCount == null ? min : r.defaultCount;
            const x = r.stepX == null ? 0 : r.stepX;
            const y = r.stepY == null ? 0 : r.stepY;
            budget -= r.max;
            const problem = reason => { throw Error('Invalid spacing or count for ' + r.id + '. ' + reason); };
            if (['vertical', 'horizontal', 'grid'].indexOf(layout) < 0) problem('Set layout to vertical, horizontal or grid.');
            if (![min, r.max, count].every(Number.isInteger) || min < 0 || count < min ||
                count > r.max || r.max < 1 || r.max > 100) problem('Use whole numbers with 0 ≤ min ≤ defaultCount ≤ max and max between 1 and 100.');
            if (budget < 0) problem('The combined max is ' + (200 - budget) + ' so far. Reduce list sizes to 200 items in total.');
            if (!Number.isInteger(cols) || cols < 1) problem('Set columns to a whole number of at least 1 for a grid.');
            if (!Number.isFinite(x) || !Number.isFinite(y) || (layout !== 'vertical' && x <= 0) ||
                (layout !== 'horizontal' && y <= 0)) problem('Use numeric spacing. Set stepY above zero for vertical lists, stepX for horizontal lists and both for grids.');
            ['inputs', 'colors', 'actions', 'formulas', 'behaviors', 'previewItems'].forEach(function (part) {
                if (r[part] == null) return;
                if (!Array.isArray(r[part]) || r[part].some(function (d) {
                    if (!d || typeof d !== 'object' || Array.isArray(d)) return true;
                    if (part === 'previewItems') return false;
                    return part === 'behaviors' ? !d.type || !d.target : !d.id;
                })) throw Error('Check ' + r.id + '.' + part + '. Supply an array of objects' + (part === 'previewItems' ? '.' : part === 'behaviors' ? ' with type and target.' : ' with an id each.'));
            });
            const local = SmartSvgWidget.normalizeBlueprint({ inputs: r.inputs, actions: r.actions, colors: r.colors, formulas: r.formulas, behaviors: r.behaviors });
            if (local.formulas.length > SmartSvgWidget.MAX_REPEATER_FORMULAS) {
                throw Error('List ' + r.id + ' has ' + local.formulas.length + ' formulas. The limit is ' + SmartSvgWidget.MAX_REPEATER_FORMULAS + ' per list.');
            }
            const item = Object.assign({}, r, { inputs: local.inputs, actions: local.actions, colors: local.colors,
                formulas: local.formulas, behaviors: local.behaviors, layout: layout, columns: cols, stepX: x, stepY: y, min: min,
                defaultCount: count, section: String(r.section || r.id), itemLabel: String(r.itemLabel || 'Item'),
                addLabel: String(r.addLabel || 'Add ' + (r.itemLabel || 'Item')),
                previewItems: Array.isArray(r.previewItems) ? SmartSvgWidget._cloneJson(r.previewItems.slice(0, r.max)) : [] });
            const ids = new Set();
            local.inputs.concat(local.colors, local.actions, local.formulas).forEach(function (d) {
                if (!valid(d.id) || ids.has(d.id)) throw Error('Check field "' + d.id + '" in ' + r.id + '. Give inputs, colors, actions and formulas distinct IDs starting with a letter. Use up to 80 letters, digits, dots, underscores or hyphens.');
                ids.add(d.id);
            });
            if (r.visibilityField && !local.inputs.some(function (i) { return i.id === r.visibilityField && i.type === 'boolean'; })) {
                throw Error('Set visibilityField in ' + r.id + ' to a boolean item input. Add "' + r.visibilityField + '" as a boolean or remove visibilityField.');
            }
            if (r.titleField && !local.inputs.some(function (i) { return i.id === r.titleField; })) throw Error('List ' + r.id + ' has no input named "' + r.titleField + '". Set titleField to an item input ID or remove it.');
            const checkRef = function (id, allowFormula) {
                if (!id) return;
                const rawRef = String(id);
                const isGlobal = rawRef.indexOf('global.') === 0;
                const name = isGlobal ? rawRef.slice(7) : rawRef;
                const localDefs = allowFormula ? local.inputs.concat(local.formulas) : local.inputs;
                const rootDefs = allowFormula ? bp.inputs.concat(bp.formulas) : bp.inputs;
                const defs = isGlobal ? rootDefs : localDefs.concat(rootDefs);
                if (!defs.some(function (i) { return i.id === name; })) {
                    throw Error('Unknown ' + (allowFormula ? 'input or formula' : 'input') + ' "' + id + '" in list ' + r.id + '. Use an existing item ID or global.<id> for a shared input.');
                }
            };
            local.behaviors.forEach(function (b) {
                ['input', 'prefixInput', 'suffixInput', 'minInput', 'maxInput'].forEach(function (k) {
                    const allowFormula = !(k === 'input' && b.type === 'slider');
                    checkRef(b[k], allowFormula);
                });
                if (b.type === 'action' && !local.actions.some(function (a) { return a.id === b.action; })) throw Error('List ' + r.id + ' has no action "' + b.action + '". Define it in the list actions or change the action on layer ' + b.target + '.');
            });
            local.actions.forEach(function (a) { checkRef(a.targetInput, false); });
            bp.repeaters.push(item);
        });
        const caps = bp.meta.capabilities || [];
        if (caps.indexOf('repeat') < 0) caps.push('repeat');
        if (bp.repeaters.some(function (r) { return r.formulas && r.formulas.length > 0; }) && caps.indexOf('formulas') < 0) {
            caps.push('formulas');
        }
        bp.meta.capabilities = caps;
    }

    static validate(bp, root) {
        if (!bp.repeaters || !bp.repeaters.length) return;
        const nodes = new Map();
        root.querySelectorAll('[id]').forEach(function (el) {
            const id = el.getAttribute('id');
            if (nodes.has(id)) throw Error('Duplicate SVG ID "' + id + '". Rename one layer and update the behavior and template references to it.');
            nodes.set(id, el);
        });
        const groups = [];
        let size = 0;
        bp.repeaters.forEach(function (r) {
            const g = nodes.get(r.templateId);
            if (!g || g.localName !== 'g' || g.closest('defs, symbol') ||
                groups.some(function (other) { return other.contains(g) || g.contains(other); })) {
                throw Error('List ' + r.id + ' needs its own <g id="' + r.templateId + '">. Match templateId exactly and keep this group outside defs, symbol and other list templates.');
            }
            groups.push(g);
            Object.defineProperty(r, '_elementCount', { value: 1 + g.querySelectorAll('*').length, configurable: true });
            size += r._elementCount * r.max;
            if (size > 12000) throw Error('Lists would generate at least ' + size + ' SVG elements. Lower max or simplify the group for ' + r.id + ' to stay within 12,000 elements.');
            r.behaviors.forEach(function (b) {
                if (!g.contains(nodes.get(b.target) || null) || (b.knob && !g.contains(nodes.get(b.knob) || null))) {
                    throw Error('Check layer "' + b.target + '" in list ' + r.id + '. Put the target and any slider knob inside group "' + r.templateId + '" or change their IDs in the behavior.');
                }
            });
            if (bp.behaviors.some(function (b) { return g.contains(nodes.get(b.target) || null) || (b.knob && g.contains(nodes.get(b.knob) || null)); })) {
                throw Error('A top-level behavior uses a layer in "' + r.templateId + '". Move that behavior into the behaviors array for list ' + r.id + '.');
            }
        });
    }

    static scope(r, id) {
        const prefix = this.prefix(id);
        const localInputs = new Set(r.inputs.map(function (i) { return i.id; }));
        const localRefs = new Set(r.inputs.concat(r.formulas || []).map(function (i) { return i.id; }));
        const ref = function (v) {
            if (!v) return v;
            v = String(v);
            if (v.indexOf('global.') === 0) return v.slice(7);
            return localRefs.has(v) ? prefix + v : v;
        };
        const rewriteExpr = function (expr, allowFormulas) {
            if (!expr || typeof expr !== 'string') return expr;
            const set = allowFormulas ? localRefs : localInputs;
            return expr.replace(/\{\{([^}]+)\}\}/g, function (match, inner) {
                const name = String(inner).trim();
                if (name.indexOf('global.') === 0) return '{{' + name.slice(7) + '}}';
                return set.has(name) ? '{{' + prefix + name + '}}' : match;
            });
        };
        const clone = function (d) {
            const copy = Object.assign({}, d, { id: prefix + d.id, section: 'default' });
            if (copy.visibleWhen) copy.visibleWhen = rewriteExpr(copy.visibleWhen, false);
            return copy;
        };
        return {
            inputs: r.inputs.map(clone), colors: r.colors.map(clone), sections: [],
            formulas: (r.formulas || []).map(function (f) {
                return Object.assign({}, f, { id: prefix + f.id, formula: rewriteExpr(f.formula, true) });
            }),
            actions: r.actions.map(function (a) { return Object.assign(clone(a), { targetInput: ref(a.targetInput) }); }),
            behaviors: r.behaviors.map(function (b) {
                const copy = Object.assign({}, b);
                ['input', 'minInput', 'maxInput', 'prefixInput', 'suffixInput'].forEach(function (k) {
                    if (copy[k]) copy[k] = ref(copy[k]);
                });
                if (copy.action) copy.action = prefix + copy.action;
                return copy;
            })
        };
    }

    static get sizeOptions() {
        return [
            { value: 'grow', text: 'Grow Widget' },
            { value: 'fit', text: 'Scale to Fit' },
            { value: 'fixed', text: 'Fixed Limit' }
        ];
    }

    static title(r, count, sizing) {
        return r.section + ' (' + count + (sizing === 'fixed' ? ' / ' + r.max : '') + ')';
    }

    static sizing(r, c) {
        const value = c && c.svgDesign && c.svgDesign['listSizing_' + r.id];
        return value === 'grow' || value === 'fit' || value === 'fixed' ? value : r.sizing || 'grow';
    }

    // The SVG reserves max slots in its original viewBox. A flexible list
    // extends only the trailing edge, so its header and origin stay put.
    static extent(bp, config) {
        const ext = { width: 0, height: 0, growWidth: 0, growHeight: 0, fit: false };
        (bp.repeaters || []).forEach(function (r) {
            const sizing = SvgRows.sizing(r, config);
            if (sizing === 'fixed') return;
            const count = SvgRows.rows(r, config, false).length;
            if (count <= r.max) return;
            const dx = r.layout === 'horizontal' ? (count - r.max) * r.stepX : 0;
            const dy = r.layout === 'horizontal' ? 0 :
                (Math.ceil(count / r.columns) - Math.ceil(r.max / r.columns)) * r.stepY;
            ext.width = Math.max(ext.width, dx);
            ext.height = Math.max(ext.height, dy);
            if (sizing === 'grow') {
                ext.growWidth = Math.max(ext.growWidth, dx);
                ext.growHeight = Math.max(ext.growHeight, dy);
            } else ext.fit = true;
        });
        return ext;
    }

    static updateView(ctx, c) {
        if (!ctx.blueprint.repeaters.length) return null;
        if (ctx.extent && ctx.order === c.svgRepeaters && ctx.sizeDesign === c.svgDesign) return ctx.extent;
        const svg = ctx.svgEl;
        const box = svg.viewBox.baseVal;
        if (!box.width || !box.height) return null;
        if (!ctx.originalBox) ctx.originalBox = { x: box.x, y: box.y, width: box.width, height: box.height };
        const base = ctx.originalBox;
        const ext = this.extent(ctx.blueprint, c);
        const width = base.width + ext.width;
        const height = base.height + ext.height;
        if (box.width !== width || box.height !== height) {
            svg.setAttribute('viewBox', [base.x, base.y, width, height].join(' '));
        }
        ctx.order = c.svgRepeaters;
        ctx.sizeDesign = c.svgDesign;
        ctx.extent = ext;
        return ext;
    }

    // Resize only on structural edits, in the same history entry as the
    // rows. A topic update, undo or reload must never grow the widget again.
    static resize(widget, next, bp) {
        const ctx = widget._svgCtx;
        if (!ctx || !ctx.originalBox || !ctx.extent) return;
        const before = widget._autoFeed ? this.extent(bp, widget.overrides) : ctx.extent;
        const after = this.extent(bp, next);
        const c = widget.config;
        const adjust = function (axis, key, pixels) {
            if (before[key] === after[key]) return;
            const size = Number(widget._autoFeed && widget.overrides[axis] || c[axis]);
            // clientWidth/clientHeight are rounded. Round the surrounding
            // padding instead so adding and removing a row is reversible.
            const inner = pixels ? size - Math.round(size - pixels) : size;
            const change = inner * (after[key] - before[key]) / (ctx.originalBox[axis] + before[key]);
            if (isFinite(change)) next[axis] = Math.max(1, Math.round((size + change) * 100) / 100);
        };
        adjust('width', 'growWidth', ctx.svgEl.clientWidth);
        adjust('height', 'growHeight', ctx.svgEl.clientHeight);
    }

    // max bounds the drawing. Only fixed layouts also cap the saved list.
    static full(r, count) {
        return this.sizing(r) === 'fixed' && count >= r.max;
    }

    static rows(r, c, preview) {
        if (preview) {
            const samples = r.previewItems || [];
            return Array.from({ length: Math.min(r.max, samples.length || r.defaultCount) }, function (_, i) {
                return { sample: samples[i] || {} };
            });
        }
        const rows = c.svgRepeaters && c.svgRepeaters[r.id];
        if (Array.isArray(rows)) return this.sizing(r, c) !== 'fixed' || rows.length <= r.max ? rows : rows.slice(0, r.max);
        return [];
    }

    // One field default cannot describe each copy. Preview samples are the
    // gallery artwork and the first saved items. Fill a list only while none
    // of its items have stored values, so later edits and resets stay put.
    static applySamples(r, ov, rows) {
        const samples = r.previewItems;
        if (!ov || !samples || !samples.length || !rows || !rows.length) return;
        const fields = [];
        (r.inputs || []).forEach(function (inp) { fields.push(['In', inp.id]); });
        (r.colors || []).forEach(function (col) { fields.push(['Col', col.id]); });
        if (!fields.length) return;
        const storedKey = function (kind, fieldId, rowId) {
            return SvgRows.key('svg' + kind + '_' + fieldId, rowId);
        };
        for (let i = 0; i < rows.length; i++) {
            for (let f = 0; f < fields.length; f++) {
                if (Object.prototype.hasOwnProperty.call(ov, storedKey(fields[f][0], fields[f][1], rows[i].id))) return;
            }
        }
        for (let n = 0; n < rows.length; n++) {
            const sample = samples[n];
            if (!sample || typeof sample !== 'object') continue;
            for (let f = 0; f < fields.length; f++) {
                const fieldId = fields[f][1];
                if (!Object.prototype.hasOwnProperty.call(sample, fieldId)) continue;
                const value = sample[fieldId];
                if (value === undefined || value === null) continue;
                ov[storedKey(fields[f][0], fieldId, rows[n].id)] = (typeof value === 'object')
                    ? SmartSvgWidget._cloneJson(value) : value;
            }
        }
    }

    static syncModel(bp, ov, bindings, preserve) {
        const order = {};
        const keep = new Map();
        const previous = new Set();
        let lost = false;
        (bp.repeaters || []).forEach(function (r) {
            const old = preserve && ov.svgRepeaters && ov.svgRepeaters[r.id];
            const rows = old ? SvgRows.rows(r, ov, false).slice() : [];
            const count = old ? r.min : r.defaultCount;
            while (rows.length < count) rows.push({ id: SvgRows.id() });
            order[r.id] = rows;
            rows.forEach(function (row) { keep.set(row.id, r); });
        });
        Object.keys(ov.svgRepeaters || {}).forEach(function (name) {
            ov.svgRepeaters[name].forEach(function (row) {
                previous.add(row.id);
                if (!keep.has(row.id)) lost = true;
            });
        });
        [ov, bindings].forEach(function (bag) {
            Object.keys(bag || {}).forEach(function (k) {
                const m = /^svg(In|Col|Act|Sl)_dsr([a-z0-9]+)_(.+)$/.exec(k);
                if (!m || !previous.has(m[2])) return;
                const r = keep.get(m[2]);
                const fields = r && (m[1] === 'Act' ? r.actions : m[1] === 'Col' ? r.colors : r.inputs);
                const base = m[3].replace(/_(?:bind|correct)_.+$/, '');
                const name = m[1] === 'Act' || m[1] === 'Sl' ? base.slice(0, base.lastIndexOf('_')) : base;
                if (!fields || !fields.some(function (f) { return name === f.id; })) {
                    delete bag[k];
                    lost = true;
                }
            });
        });
        if (bp.repeaters && bp.repeaters.length) {
            ov.svgRepeaters = order;
            bp.repeaters.forEach(function (r) { SvgRows.applySamples(r, ov, order[r.id]); });
        } else delete ov.svgRepeaters;
        return lost;
    }

    // Stylesheets outside the template cannot target a single generated ID.
    // Preserve their selector scope and resolve local paint servers on each row.
    static prepareStyles(parent, source) {
        const ids = new Map();
        const refs = new Set();
        [source].concat(Array.from(source.querySelectorAll('[id]'))).forEach(function (el) {
            if (el.id) ids.set(el.id, el.getAttribute('data-ds-orig-id'));
        });
        parent.svgEl.querySelectorAll('style').forEach(function (style) {
            if (source.contains(style)) return;
            const css = style.textContent;
            const next = css.replace(/url\(\s*["']?#([\w.-]+)["']?\s*\)|#([\w-]+)/g, function (match, ref, id) {
                const orig = ids.get(ref || id);
                if (!orig || !/^[\w-]+$/.test(orig)) return match;
                if (!ref) return '[data-ds-orig-id="' + orig + '"]';
                refs.add(orig);
                return 'var(--ds-local-' + orig + ')';
            });
            if (css !== next) style.textContent = next;
        });
        return refs;
    }

    static mount(parent, source, r, row) {
        const wrapper = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        const clone = source.cloneNode(true);
        const idMap = Object.create(null);
        const remap = new Map();
        const key = r.id + ':' + row.id;
        const prefix = parent.instancePrefix + r.id + '-' + row.id + '-';
        wrapper.setAttribute('data-ds-item', key);
        wrapper.appendChild(clone);
        const nodes = [clone].concat(Array.from(clone.querySelectorAll('*')));
        nodes.forEach(function (el) {
            const id = el.getAttribute('data-ds-orig-id');
            if (!id) return;
            idMap[id] = el;
            remap.set(el.id, prefix + id);
            el.id = prefix + id;
        });
        const replace = function (text) {
            return text.replace(/#([\w.-]+)/g, function (match, id) { return remap.has(id) ? '#' + remap.get(id) : match; });
        };
        nodes.forEach(function (el) {
            Array.from(el.attributes).forEach(function (a) {
                if (a.value.indexOf('#') >= 0) a.value = replace(a.value);
                if (/^aria-(?:labelledby|describedby)$/.test(a.name)) {
                    a.value = a.value.split(/\s+/).map(function (id) { return remap.get(parent.instancePrefix + id) || id; }).join(' ');
                }
            });
            if (el.localName === 'style') el.textContent = replace(el.textContent);
        });
        const scoped = this.scope(r, row.id);
        const ctx = SmartSvgWidget.createRuntimeContext({ instancePrefix: prefix, svgEl: wrapper,
            idMap: idMap, blueprint: scoped, mode: parent.mode });
        ctx.item = true;
        ctx.rootSvg = parent.svgEl;
        ctx.node = wrapper;
        ctx.rowKey = key;
        ctx.inputIds = new Set(scoped.inputs.map(function (i) { return i.id; }));
        (scoped.formulas || []).forEach(function (f) {
            const refs = SmartSvgWidget._extractFormulaRefs(f.formula);
            for (let ri = 0; ri < refs.length; ri++) ctx.inputIds.add(refs[ri]);
        });
        scoped.behaviors.forEach(function (b) {
            ['input', 'prefixInput', 'suffixInput', 'minInput', 'maxInput'].forEach(function (k) {
                if (b[k]) ctx.inputIds.add(b[k]);
            });
        });
        wrapper._dsContext = ctx;
        return ctx;
    }

    static render(parent, bp, config, preview, anim) {
        if (!bp.repeaters || !bp.repeaters.length) return;
        const demo = parent.mode === 'gallery' || parent.mode === 'studio';
        const c = demo ? Object.assign({}, config) : config;
        const used = new Set();
        if (!parent.items) { parent.items = new Map(); parent.templates = new Map(); }
        bp.repeaters.forEach(function (r, listIndex) {
            let template = parent.templates.get(r.id);
            if (!template) {
                const source = parent.idMap[r.templateId];
                if (!source || !source.parentNode) return;
                const end = document.createComment('repeat');
                source.parentNode.replaceChild(end, source);
                template = { source: source, end: end, refs: SvgRows.prepareStyles(parent, source) };
                parent.templates.set(r.id, template);
            }
            let pos = 0;
            let previous = null;
            const rows = SvgRows.rows(r, c, demo);
            if (!rows.length && parent.mode === 'studio') rows.push({ sample: {} });
            rows.forEach(function (row, index) {
                if (demo) row.id = 'preview' + listIndex + 'x' + index;
                const key = r.id + ':' + row.id;
                used.add(key);
                let child = parent.items.get(key);
                if (!child) {
                    child = SvgRows.mount(parent, template.source, r, row);
                    template.refs.forEach(function (id) {
                        child.node.style.setProperty('--ds-local-' + id, 'url(#' + child.instancePrefix + id + ')');
                    });
                    child.section = r.section;
                    parent.items.set(key, child);
                    template.end.parentNode.insertBefore(child.node, template.end);
                }
                if (previous && previous.nextSibling !== child.node) previous.parentNode.insertBefore(child.node, previous.nextSibling);
                previous = child.node;
                if (index === 0 && parent.mode === 'studio') {
                    Object.keys(child.idMap).forEach(function (id) { parent.idMap[id] = child.idMap[id]; });
                }
                child.number = index + 1;
                const scope = child.blueprint;
                const prefix = SvgRows.prefix(row.id);
                if (demo) {
                    r.inputs.forEach(function (inp) {
                        const sample = row.sample[inp.id];
                        c['svgIn_' + prefix + inp.id] = sample == null ? inp.default : sample;
                    });
                }
                const visKey = prefix + r.visibilityField;
                const val = preview && preview[visKey] !== undefined ? preview[visKey] : c['svgIn_' + visKey];
                const visible = row.ready !== false && (!r.visibilityField || (BaseWidget.coerceBindingBoolean ? BaseWidget.coerceBindingBoolean(val) : !/^(?:false|0|off|no|)$/i.test(String(val))));
                if (child.visible !== visible) child.node.style.display = visible ? '' : 'none';
                child.visible = visible;
                if (!visible) return;
                const columns = r.layout === 'horizontal' ? rows.length : r.columns;
                const tx = 'translate(' + ((pos % columns) * r.stepX) + ' ' + (Math.floor(pos / columns) * r.stepY) + ')';
                pos++;
                if (child.tx !== tx) { child.node.setAttribute('transform', tx); child.tx = tx; }
                let dirty = !child.last || child.theme !== parent.themeCache.designSig || child.fit !== c.svgAutoFitLabels;
                child.theme = parent.themeCache.designSig;
                child.fit = c.svgAutoFitLabels;
                if (!child.last) child.last = Object.create(null);
                child.parentComputed = parent.computedValues || null;
                child.inputIds.forEach(function (id) {
                    let value;
                    if (child.parentComputed && Object.prototype.hasOwnProperty.call(child.parentComputed, id)) {
                        value = child.parentComputed[id];
                    } else {
                        value = preview && preview[id] !== undefined ? preview[id] : c['svgIn_' + id];
                    }
                    if (child.last[id] !== value) { child.last[id] = value; dirty = true; }
                });
                r.colors.forEach(function (col) {
                    const raw = demo ? row.sample[col.id] : c['svgCol_' + prefix + col.id];
                    const value = c.deactivated ? BaseWidget.getDeactivatedColor(c) : BaseWidget.resolveCssColor(raw || col.default);
                    const colorKey = 'color:' + col.id;
                    if (child.themeCache[colorKey] === value) return;
                    child.themeCache[colorKey] = value;
                    child.node.style.setProperty('--svg-' + col.id, value);
                    dirty = true;
                });
                if (dirty || demo) SmartSvgWidget.applyRuntimeToDom(child, c, scope, preview);
                (child.animTargets || []).forEach(function (target) { anim.push(target); });
            });
        });
        parent.items.forEach(function (ctx, key) {
            if (used.has(key)) return;
            SmartSvgWidget.disposeContext(ctx);
            ctx.node.remove();
            ['animState', 'baseTransformMap'].forEach(function (name) {
                const state = parent[name];
                if (!state) return;
                Object.keys(state).forEach(function (id) {
                    if (id.indexOf(ctx.instancePrefix) >= 0) delete state[id];
                });
            });
            parent.items.delete(key);
        });
    }

    static context(el, parent) {
        const row = el.closest('[data-ds-item]');
        return row && row._dsContext || parent;
    }
}

// Scheduled outputs observe the formula engine's actual deadlines. No DOM or
// per-second rendering is required, even when another dashboard page is active.
class SvgTimers {
    static definitions(bp) {
        const defs = Array.isArray(bp.timers) ? bp.timers.slice(0, 10) : [];
        const seen = new Set();
        return defs.filter(function (d) {
            if (!d || typeof d.id !== 'string' || !/^[a-z][a-z0-9_-]{0,63}$/i.test(d.id) || seen.has(d.id)) return false;
            seen.add(d.id);
            return true;
        });
    }

    static slots(bp, o) {
        const defs = SvgTimers.definitions(bp);
        const count = o.svgTimerCount == null ? defs.length : Math.min(10, Math.max(0, Number(o.svgTimerCount) || 0));
        return Array.from({ length: count }, function (_, i) {
            const d = defs[i] || {};
            const p = 'svgTimer_' + (d.id || String(i + 1)) + '_';
            const source = o[p + 'source'] === undefined ? d.input : o[p + 'source'];
            const input = typeof source === 'string' ? source : '';
            const key = input ? 'svgIn_' + input : p + 'binding';
            return { p, key, d, input };
        });
    }

    static schema(bp) {
        // Visibility uses saved editor values, which omit inherited SVG defaults.
        const defaults = {};
        SvgTimers.defaults(defaults, bp);
        const fields = [
            { key: 'svgSharedTopic', type: 'topic', label: 'Shared Output Topic', cols: 12, editorTier: 'both' },
            { key: 'svgSharedPrefix', default: defaults.svgSharedPrefix, type: 'text', label: 'Command Prefix', cols: 12, noBind: true, editorTier: 'both' },
            { key: 'svgTimerCount', default: defaults.svgTimerCount, type: 'select', label: 'Automatic Triggers', cols: 12, noBind: true,
                options: Array.from({ length: 11 }, (_, i) => ({ value: String(i), text: i ? String(i) : 'None' })) }
        ];
        const choices = [{ value: '', text: 'Independent Binding' }].concat(
            bp.inputs.map(inp => ({ value: inp.id, text: inp.label || inp.id })));
        SvgTimers.slots(bp, { svgTimerCount: 10 }).forEach(function (slot, i) {
            const p = slot.p;
            const show = v => Number(v.svgTimerCount == null ? defaults.svgTimerCount : v.svgTimerCount) > i;
            function add(key, type, label, options, condition) {
                fields.push({ key: p + key, type, label, cols: 12, options, default: defaults[p + key], noBind: key !== 'binding',
                    dependsOn: condition ? ['svgTimerCount', p + 'source'] : ['svgTimerCount'],
                    visibleWhen: v => show(v) && (!condition || condition(v)) });
            }
            const label = typeof slot.d.label === 'string' ? slot.d.label : '';
            add('enabled', 'checkbox', 'Enable ' + (label || slot.d.id || 'Timer ' + (i + 1)));
            add('source', 'select', 'Countdown Source', choices);
            add('binding', 'text', 'Countdown Binding (use a countdown formula)', undefined, v => !(v[p + 'source'] === undefined ? slot.input : v[p + 'source']));
            add('shared', 'checkbox', 'Send to Shared Output');
            add('topic', 'topic', 'Individual Timer Output Topic (optional)');
            add('command', 'text', 'Timer Command');
        });
        return { id: 'svg_outputs', title: 'Output & Trigger', icon: 'ph-lightning', editorTier: 'both', fields };
    }

    static defaults(c, bp) {
        if (c.svgSharedPrefix === undefined) c.svgSharedPrefix = typeof bp.commandPrefix === 'string' ? bp.commandPrefix : '';
        if (c.svgTimerCount == null) c.svgTimerCount = String(SvgTimers.definitions(bp).length);
        SvgTimers.slots(bp, c).forEach(function ({ p, d }) {
            if (c[p + 'source'] === undefined) c[p + 'source'] = typeof d.input === 'string' ? d.input : '';
            if (c[p + 'shared'] === undefined) c[p + 'shared'] = true;
            if (c[p + 'command'] === undefined) c[p + 'command'] = d.sharedCommand || d.id || 'refresh';
        });
    }

    static topic(raw) {
        const path = String(raw || '').trim();
        if (!path || /[+#\0]/.test(path)) return '';
        const driver = typeof DataDriverRegistry !== 'undefined' && DataDriverRegistry.get();
        if (!driver || !driver.eventTopicRoot) return path;
        const name = path.indexOf('/') < 0 ? path : path.replace(/^(?:homey|homeassistant)?\/event\//, '');
        if (!name || (name === path && path.indexOf('/') >= 0)) return '';
        return '/event/' + (name.indexOf('timer/') === 0 ? name : 'timer/' + name);
    }

    constructor(widget) {
        this.widget = widget;
        this.armed = new Map();
        this.last = new Map();
        this.sent = [];
        this.blocked = new Set();
    }

    stop() {
        clearTimeout(this.wake);
        this.armed.clear();
    }

    sync() {
        const w = this.widget;
        clearTimeout(this.wake);
        if (Dashboard.widgets[w.id] !== w || BaseWidget.isPreviewWidgetId(w.id)) return this.stop();
        const o = w.overrides;
        const bp = SmartSvgWidget.parseSvgBlueprint(SmartSvgWidget.resolveRawSvgForConfig(o)).blueprint;
        const now = Date.now();
        const next = new Map();
        const feed = w._feedFor(bp);
        let earliest = Infinity;
        for (const slot of SvgTimers.slots(bp, o)) {
            const { p, key, input } = slot;
            if (o[p + 'enabled'] !== true || (input && !bp.inputs.some(i => i.id === input))) continue;
            const formula = o[key + '_bind_formula'];
            if (typeof formula !== 'string' || !FormulaEngine.hasCountdown(formula)) continue;
            // A station board may receive one snapshot in dozens of events.
            // Evaluate only committed values, including any formula dependencies.
            const path = feed && feed.marker && w.bindings[key] && TopicRepeaters.resolve(w.bindings[key]);
            if (path && feed.shared.has(path)) {
                if (!feed.completed || !feed.values.has(path)) continue;
                const result = FormulaEngine.evaluate(formula, feed.values.get(path),
                    topic => FormulaEngine.coerceValue(feed.values.get(TopicRepeaters.resolve(topic))),
                    { countdownContext: w.id + '::' + key });
                if (result.failed) continue;
            } else {
                w.resolveValue(key, '');
                if (!w._lastFormulaEvaluated) continue;
            }
            const end = FormulaEngine.countdownDeadline(w.id, key);
            if (end === null) continue;
            if (end > now) {
                next.set(p, end);
                earliest = Math.min(earliest, end);
            } else if (this.armed.get(p) === end && !Dashboard.isEditMode) {
                this.armed.delete(p);
                this.fire(slot, o, bp, now);
            }
        }
        this.armed = next;
        if (next.size) this.wake = setTimeout(() => this.sync(), Math.min(2147483647, Math.max(1, earliest - Date.now())));
    }

    fire(slot, o, bp, now) {
        const { p, d } = slot;
        const command = o[p + 'command'] === undefined ? d.sharedCommand || d.id || 'refresh' : o[p + 'command'];
        if (typeof command !== 'string' || !command.trim() || this.blocked.has(p)) return;
        if (this.last.has(p) && now - this.last.get(p) < 10000) return;
        const prefix = o.svgSharedPrefix === undefined ? bp.commandPrefix : o.svgSharedPrefix;
        const outputs = new Map();
        if (o[p + 'shared'] !== false) outputs.set(SvgTimers.topic(o.svgSharedTopic), String(prefix || '') + command);
        const individual = SvgTimers.topic(o[p + 'topic']);
        if (!outputs.has(individual)) outputs.set(individual, command);
        this.sent = this.sent.filter(t => now - t < 60000);
        for (const [topic, value] of outputs) {
            if (!topic || value.length > 512) continue;
            if (this.sent.length >= 12) {
                this.blocked.add(p);
                console.warn('SmartSVG timer stopped after reaching the automatic output limit', this.widget.id, p);
                break;
            }
            this.last.set(p, now);
            this.sent.push(now);
            Dashboard.send(topic, value);
        }
    }
}

/**
 * SmartSVG Widget (lightweight viewer & editor runtime).
 * Visual SVG Studio lives in assets/svg-studio-editor.js and lazy-loads only on user request.
 * Viewer runtime stays strictly Safari 12 / iOS 12 compatible (no ?. or ??).
 */
class SmartSvgWidget extends BaseWidget {
    constructor(containerId, id, overrides, bindings) {
        const parts = SvgRows.unpack(overrides, bindings);
        const parsed = SmartSvgWidget.parseSvgBlueprint(SmartSvgWidget.resolveRawSvgForConfig(parts[0]));
        if (parsed.blueprint.repeaters.length && !parsed.error) SvgRows.syncModel(parsed.blueprint, parts[0], parts[1], true);
        super(containerId, id, parts[0], parts[1]);
        this._configureTimers();
    }

    update(payload, replace) {
        super.update(payload, replace);
        this._configureTimers();
    }

    updateBindings(payload, replace) {
        super.updateBindings(payload, replace);
        this._queueTimers();
    }

    _configureTimers() {
        if (typeof Dashboard === 'undefined' || !Dashboard.widgets || BaseWidget.isPreviewWidgetId(this.id)) return;
        const enabled = Object.keys(this.overrides).some(k => /^svgTimer_.*_enabled$/.test(k) && this.overrides[k] === true);
        if (!enabled) {
            if (this._timers) this._timers.stop();
            this._timers = null;
            return;
        }
        if (!this._timers) this._timers = new SvgTimers(this);
        this._queueTimers();
    }

    _queueTimers() {
        if (!this._timers || this._timerPending) return;
        this._timerPending = true;
        Promise.resolve().then(() => {
            this._timerPending = false;
            if (this._timers) this._timers.sync();
        });
    }

    static packRows(data, order, bindings) { return SvgRows.pack(data, order, bindings); }

    static get globalSettings() {
        const settings = {};
        SvgDesign.specs.forEach(function (s) { settings[s.key] = s.from ? null : s.fallback; });
        return settings;
    }

    static get globalSchema() {
        return [{ type: 'heading', label: 'SVG Design System', cols: 12 }].concat(SvgDesign.fields());
    }

    static get metadata() {
        return {
            label: "SmartSVG Widgets",
            shortName: "SmartSVG",
            icon: "ph-bezier-curve",
            category: "Graphics",
            menuPlacement: "bottom",
            color_dark: "hsl(265, 80%, 70%)",
            color_light: "hsl(265, 75%, 42%)",
            version: "3.0.10",
            date: "2027-01-01"
        };
    }

    static get DEFAULT_CATEGORIES() {
        return [
            'Appliances',
            'Climate',
            'Controls',
            'Covers & Blinds',
            'Energy',
            'EV & Mobility',
            'Internet',
            'Lighting',
            'Localization',
            'Media',
            'Music',
            'Rooms',
            'Security',
            'Sensors',
            'Tools',
            'Video',
            'Weather'
        ];
    }

    static normalizeCategories(rawCategories, legacyCategory) {
        const canonicalMap = {};
        const defaults = SmartSvgWidget.DEFAULT_CATEGORIES;
        for (let di = 0; di < defaults.length; di++) {
            canonicalMap[defaults[di].toLowerCase()] = defaults[di];
        }
        let items = [];
        if (Array.isArray(rawCategories)) {
            items = rawCategories.slice();
        } else if (typeof rawCategories === 'string' && rawCategories.trim()) {
            items = rawCategories.split(',');
        }
        if (typeof legacyCategory === 'string' && legacyCategory.trim()) {
            items.push(legacyCategory);
        }
        const out = [];
        const seen = {};
        for (let i = 0; i < items.length; i++) {
            const cleaned = SmartSvgWidget._decodeXmlEntities(String(items[i] == null ? '' : items[i])).trim();
            if (!cleaned) continue;
            const key = cleaned.toLowerCase();
            if (seen[key]) continue;
            seen[key] = true;
            out.push(Object.prototype.hasOwnProperty.call(canonicalMap, key) ? canonicalMap[key] : cleaned);
        }
        return out;
    }

    static get AUDIO_TRIGGERS() {
        return [{ key: 'tap', label: 'On Tap' }];
    }

    static get DEFAULT_PRESET_ID() {
        return 'animated-fan-control';
    }

    static get DEFAULT_PRESET_FILE() {
        return 'animated-fan-control.svg';
    }

    static get DEFAULT_IMAGE_URL() {
        return 'images/placeholder.jpg';
    }

    /** Empty canvas with a viewBox so Studio can draw on it. Saved as a real SVG, not a missing file. */
    static get BLANK_SVG() {
        const bp = SmartSvgWidget._emptyBlueprint();
        bp.meta.name = 'Blank Drawing';
        return SmartSvgWidget.serializeSvgWithBlueprint(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"></svg>',
            bp,
            true
        );
    }

    static get DEFAULT_SVG() {
        return [
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="21 21 158 158">',
            '  <metadata id="ds-svg-config">' + SmartSvgWidget._cdataWrapJson(JSON.stringify({
                version: 1,
                meta: {
                    name: "Quick Ring Gauge",
                    author: "Dashboard Studio",
                    description: "Starter circular gauge using Dashboard Studio theme colors.",
                    categories: ["Sensors", "Controls"],
                    tags: ["gauge", "starter"]
                },
                colors: [
                    { id: "ringColor", label: "Ring Color", default: "@accent", basic: true },
                    { id: "trackColor", label: "Track Color", default: "@controlOff", basic: false }
                ],
                sections: [
                    { id: "main", title: "SVG Data", icon: "ph-gauge", basic: true },
                    { id: "labels", title: "Labels", icon: "ph-text-aa", basic: true }
                ],
                inputs: [
                    { id: "value", section: "main", type: "number", label: "Value", default: 65, min: 0, max: 100, step: 1, basic: true },
                    { id: "caption", section: "labels", type: "text", label: "Caption", default: "LEVEL", basic: true }
                ],
                actions: [],
                behaviors: [
                    { target: "ring-progress", type: "progress", mode: "stroke", input: "value", min: 0, max: 100 },
                    { target: "val-text", type: "text", input: "value", decimals: 0, suffix: "%", anchor: "middle" },
                    { target: "cap-text", type: "text", input: "caption", anchor: "middle" }
                ]
            }, null, 2)) + '</metadata>',
            '  <circle id="ring-track" cx="100" cy="100" r="72" fill="none" stroke="var(--svg-trackColor, #475569)" stroke-width="14" stroke-linecap="var(--ds-icon-linecap, round)" />',
            '  <circle id="ring-progress" cx="100" cy="100" r="72" fill="none" stroke="var(--svg-ringColor, #67e8f9)" stroke-width="14" stroke-linecap="var(--ds-icon-linecap, round)" transform="rotate(-90 100 100)" />',
            '  <text id="val-text" x="100" y="106" fill="var(--ds-text, #f8fafc)" font-size="34" font-weight="700" text-anchor="middle" font-family="var(--ds-font, Inter, sans-serif)">65%</text>',
            '  <text id="cap-text" x="100" y="130" fill="var(--ds-textMuted, #94a3b8)" font-size="11" font-weight="600" text-anchor="middle" letter-spacing="1" font-family="var(--ds-font, Inter, sans-serif)">LEVEL</text>',
            '</svg>'
        ].join('\n');
    }

    static applyTypographyNestedToConfig(c) {
        BaseWidget.applyTypographyNestedToConfig(c, [
            ['widgetLabel', 'label'],
            ['svgText', 'svgText']
        ]);
    }

    static getNestedBindingOverlaySpec() {
        return BaseWidget.buildTypographyBindingOverlaySpec([
            ['widgetLabel', 'label'],
            ['svgText', 'svgText']
        ]);
    }

    static fillTypographyResolved(c, M) {
        BaseWidget.fillWidgetLabelTypographyResolved(c, M, 'label');
        const settings = M || (typeof MASTER_SETTINGS !== 'undefined' ? MASTER_SETTINGS : {});
        if (c && !c.svgTextFont) {
            c.svgTextFont = settings.fontFamily || "'Inter', sans-serif";
        }
    }

    static get BLUEPRINT_SCHEMA_VERSION() {
        return 1;
    }

    static get SUPPORTED_CAPABILITIES() {
        return ['repeat', 'formulas'];
    }

    static get MAX_ROOT_FORMULAS() {
        return 64;
    }

    static get MAX_REPEATER_FORMULAS() {
        return 32;
    }

    static _isValidBlueprintId(id) {
        return typeof id === 'string' && /^[a-zA-Z][\w.-]{0,79}$/.test(id) &&
            !SmartSvgWidget._isUnsafeKey(id) && !(id in Object.prototype);
    }

    static _extractFormulaRefs(expr) {
        if (!expr || typeof expr !== 'string') return [];
        const refs = [];
        const seen = Object.create(null);
        const re = /\{\{([^}]+)\}\}/g;
        let m;
        while ((m = re.exec(expr)) !== null) {
            const name = String(m[1]).trim();
            if (name && !seen[name]) {
                seen[name] = true;
                refs.push(name);
            }
        }
        return refs;
    }

    static _normalizeFormulas(rawList) {
        const out = [];
        if (!Array.isArray(rawList)) return out;
        for (let i = 0; i < rawList.length; i++) {
            const f = rawList[i];
            if (!f || typeof f !== 'object' || !f.id || typeof f.formula !== 'string') continue;
            const norm = {
                id: String(f.id),
                formula: SmartSvgWidget._decodeXmlEntities(f.formula)
            };
            if (f.fallback !== undefined) norm.fallback = f.fallback;
            SmartSvgWidget._copyUnknownKeys(f, norm, { id: 1, formula: 1, fallback: 1 });
            out.push(norm);
        }
        return out;
    }

    static _formulaUsesValueIdent(expr) {
        const stripped = String(expr || '')
            .replace(/\{\{[^}]*\}\}/g, '')
            .replace(/"[^"]*"|'[^']*'/g, '');
        return /\bvalue\b/.test(stripped);
    }

    static _validateFormulaExpr(expr, label, availableRefs, allowGlobal, rootRefs) {
        if (typeof expr !== 'string' || !expr.trim()) {
            return label + ' must be a non-empty formula string.';
        }
        const limit = (typeof FormulaEngine !== 'undefined' && FormulaEngine.formulaLimit)
            ? FormulaEngine.formulaLimit(expr)
            : 512;
        if (expr.length > limit) {
            return label + ' exceeds the ' + limit + '-character formula limit (' + expr.length + ').';
        }
        if (typeof FormulaEngine !== 'undefined' && FormulaEngine.validate) {
            const check = FormulaEngine.validate(expr);
            if (!check.ok) return label + ' has a formula error: ' + check.error;
        }
        if (typeof FormulaEngine !== 'undefined' && FormulaEngine.hasCountdown && FormulaEngine.hasCountdown(expr)) {
            return label + ' cannot use countdown(). Use countdown() only on live topic bindings or timers.';
        }
        if (SmartSvgWidget._formulaUsesValueIdent(expr)) {
            return label + ' cannot use "value". Reference inputs with {{inputId}} instead.';
        }
        const refs = SmartSvgWidget._extractFormulaRefs(expr);
        for (let i = 0; i < refs.length; i++) {
            const ref = refs[i];
            if (ref.indexOf('global.') === 0) {
                const gName = ref.slice(7);
                if (!allowGlobal || !rootRefs || !rootRefs.has(gName)) {
                    return label + ' references unknown shared field "{{' + ref + '}}".';
                }
            } else if (!availableRefs.has(ref) && !(allowGlobal && rootRefs && rootRefs.has(ref))) {
                return label + ' references unknown or later field "{{' + ref + '}}". Formulas can only reference inputs or earlier formulas.';
            }
        }
        return '';
    }

    static _evalBlueprintFormulas(formulas, readRef) {
        const computed = Object.create(null);
        if (!Array.isArray(formulas) || formulas.length === 0) return computed;
        if (typeof FormulaEngine === 'undefined' || !FormulaEngine.evaluate) return computed;
        for (let i = 0; i < formulas.length; i++) {
            const f = formulas[i];
            if (!f || !f.id || typeof f.formula !== 'string') continue;
            const res = FormulaEngine.evaluate(f.formula, undefined, function (ref) {
                const key = String(ref || '').trim();
                const raw = Object.prototype.hasOwnProperty.call(computed, key) ? computed[key] : readRef(key);
                return FormulaEngine.coerceValue(raw);
            }, { disallowValue: true });
            if (!res || res.failed) {
                computed[f.id] = f.fallback !== undefined ? f.fallback : 0;
            } else {
                computed[f.id] = res.value;
            }
        }
        return computed;
    }

    static evalBlueprintVisibleWhen(expr, bp, rawValues, prefix) {
        if (!expr || typeof expr !== 'string' || !expr.trim()) return true;
        if (typeof FormulaEngine === 'undefined' || !FormulaEngine.evaluate) return true;
        const p = prefix || '';
        const defs = (bp && Array.isArray(bp.inputs)) ? bp.inputs : [];
        const res = FormulaEngine.evaluate(expr, undefined, function (ref) {
            const name = String(ref || '').trim();
            const isGlobal = name.indexOf('global.') === 0;
            const cleanName = isGlobal ? name.slice(7) : name;
            const key = isGlobal ? ('svgIn_' + cleanName) : (p + cleanName);
            let raw;
            if (rawValues && Object.prototype.hasOwnProperty.call(rawValues, key) && rawValues[key] !== undefined && rawValues[key] !== null) {
                raw = rawValues[key];
            } else {
                for (let i = 0; i < defs.length; i++) {
                    if (defs[i] && defs[i].id === cleanName) {
                        raw = defs[i].default;
                        break;
                    }
                }
            }
            return FormulaEngine.coerceValue(raw);
        }, { disallowValue: true });
        if (!res || res.failed) return true;
        return BaseWidget.coerceBindingBoolean ? BaseWidget.coerceBindingBoolean(res.value) : Boolean(res.value);
    }

    static _extractVisibleWhenDeps(expr, keyPrefix) {
        const refs = SmartSvgWidget._extractFormulaRefs(expr);
        const out = [];
        const seen = Object.create(null);
        for (let i = 0; i < refs.length; i++) {
            const ref = refs[i];
            const key = ref.indexOf('global.') === 0 ? ('svgIn_' + ref.slice(7)) : ((keyPrefix || '') + ref);
            if (!seen[key]) {
                seen[key] = true;
                out.push(key);
            }
        }
        return out;
    }

    static _isElementHidden(el, stopEl) {
        let cur = el;
        while (cur && cur !== stopEl) {
            if (cur.style && (cur.style.display === 'none' || cur.style.opacity === '0')) return true;
            if (typeof cur.getAttribute === 'function' && cur.getAttribute('display') === 'none') return true;
            cur = cur.parentNode;
        }
        return false;
    }

    static _isUnsafeKey(k) {
        return k === '__proto__' || k === 'constructor' || k === 'prototype';
    }

    static _copyUnknownKeys(src, dest, knownMap) {
        if (!src || typeof src !== 'object' || !dest || typeof dest !== 'object') return;
        const keys = Object.keys(src);
        for (let i = 0; i < keys.length; i++) {
            const k = keys[i];
            if (SmartSvgWidget._isUnsafeKey(k)) continue;
            if (knownMap && Object.prototype.hasOwnProperty.call(knownMap, k)) continue;
            if (src[k] !== undefined) {
                dest[k] = SmartSvgWidget._cloneJson(src[k]);
            }
        }
    }

    static getUnsupportedCapabilities(blueprint) {
        const meta = blueprint && blueprint.meta && typeof blueprint.meta === 'object' ? blueprint.meta : null;
        const req = meta && Array.isArray(meta.capabilities) ? meta.capabilities : [];
        if (req.length === 0) return [];
        const supported = SmartSvgWidget.SUPPORTED_CAPABILITIES;
        const out = [];
        const seen = {};
        for (let i = 0; i < req.length; i++) {
            const cap = String(req[i] == null ? '' : req[i]).trim();
            if (!cap || seen[cap]) continue;
            seen[cap] = true;
            if (supported.indexOf(cap) === -1) out.push(cap);
        }
        return out;
    }

    static _emptyBlueprint() {
        return {
            version: SmartSvgWidget.BLUEPRINT_SCHEMA_VERSION,
            meta: { name: 'SmartSVG', author: '', description: '', categories: [], tags: [] },
            colors: [],
            sections: [],
            inputs: [],
            formulas: [],
            actions: [],
            behaviors: [],
            repeaters: []
        };
    }

    static _cloneJson(obj) {
        try {
            return JSON.parse(JSON.stringify(obj));
        } catch (e) {
            return obj;
        }
    }

    /** Decodes standard XML character entities emitted inside <metadata> JSON strings. */
    static _decodeXmlEntities(str) {
        if (typeof str !== 'string' || str.indexOf('&') === -1) return str;
        // One XML layer only. For example, &amp;#38; represents the literal text &#38;.
        const named = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' };
        return str.replace(/&(lt|gt|quot|apos|amp|#\d+|#x[\da-fA-F]+);/g, (entity, key) => {
            if (key[0] !== '#') return named[key];
            const n = key[1] === 'x' ? parseInt(key.slice(2), 16) : Number(key.slice(1));
            if (n === 9 || n === 10 || n === 13 || (n >= 32 && n <= 0xd7ff)
                || (n >= 0xe000 && n <= 0xfffd) || (n >= 0x10000 && n <= 0x10ffff)) {
                return String.fromCodePoint(n);
            }
            return entity;
        });
    }

    static normalizeBlueprint(raw) {
        const bp = SmartSvgWidget._emptyBlueprint();
        if (!raw || typeof raw !== 'object') return bp;

        if (raw.version != null && isFinite(Number(raw.version)) && Number(raw.version) >= 1) {
            bp.version = Number(raw.version);
        }

        if (raw.meta && typeof raw.meta === 'object') {
            bp.meta.name = raw.meta.name ? SmartSvgWidget._decodeXmlEntities(String(raw.meta.name)) : 'SmartSVG';
            bp.meta.author = raw.meta.author ? SmartSvgWidget._decodeXmlEntities(String(raw.meta.author)) : '';
            bp.meta.description = raw.meta.description ? SmartSvgWidget._decodeXmlEntities(String(raw.meta.description)) : '';
            bp.meta.categories = SmartSvgWidget.normalizeCategories(raw.meta.categories, raw.meta.category);
            bp.meta.tags = Array.isArray(raw.meta.tags) ? raw.meta.tags.map(function (t) { return String(t); }) : [];
            if (Array.isArray(raw.meta.capabilities)) {
                const caps = [];
                const seenCaps = {};
                for (let ci = 0; ci < raw.meta.capabilities.length; ci++) {
                    const cStr = String(raw.meta.capabilities[ci] == null ? '' : raw.meta.capabilities[ci]).trim();
                    if (!cStr || seenCaps[cStr]) continue;
                    seenCaps[cStr] = true;
                    caps.push(cStr);
                }
                if (caps.length > 0) {
                    bp.meta.capabilities = caps;
                }
            }
            if (typeof raw.meta.minAppVersion === 'string' && raw.meta.minAppVersion.trim()) {
                bp.meta.minAppVersion = raw.meta.minAppVersion.trim();
            }
            if (raw.meta.contact && typeof raw.meta.contact === 'object') {
                bp.meta.contact = {
                    homey: raw.meta.contact.homey === true,
                    homeAssistant: raw.meta.contact.homeAssistant === true
                };
            }
            if (raw.meta.library && typeof raw.meta.library === 'object') {
                const lib = raw.meta.library;
                const cleanLib = {};
                if (lib.source) cleanLib.source = String(lib.source);
                if (lib.id) cleanLib.id = String(lib.id);
                if (lib.creatorId) cleanLib.creatorId = String(lib.creatorId);
                if (lib.version != null && isFinite(Number(lib.version))) cleanLib.version = Number(lib.version);
                if (lib.updatedAt) cleanLib.updatedAt = String(lib.updatedAt);
                if (lib.contentHash) cleanLib.contentHash = String(lib.contentHash);
                if (lib.changeNote) cleanLib.changeNote = String(lib.changeNote);
                if (lib.basedOn && typeof lib.basedOn === 'object') {
                    cleanLib.basedOn = {
                        id: lib.basedOn.id ? String(lib.basedOn.id) : '',
                        name: lib.basedOn.name ? String(lib.basedOn.name) : '',
                        author: lib.basedOn.author ? String(lib.basedOn.author) : ''
                    };
                }
                SmartSvgWidget._copyUnknownKeys(lib, cleanLib, {
                    source: 1, id: 1, creatorId: 1, version: 1,
                    updatedAt: 1, contentHash: 1, changeNote: 1, basedOn: 1
                });
                if (Object.keys(cleanLib).length > 0) {
                    bp.meta.library = cleanLib;
                }
            }
            SmartSvgWidget._copyUnknownKeys(raw.meta, bp.meta, {
                name: 1, author: 1, description: 1, categories: 1, category: 1,
                tags: 1, contact: 1, library: 1, capabilities: 1, minAppVersion: 1
            });
        }

        if (Array.isArray(raw.colors)) {
            raw.colors.forEach(function (c) {
                if (!c || !c.id) return;
                const normCol = {
                    id: String(c.id),
                    label: c.label ? SmartSvgWidget._decodeXmlEntities(String(c.label)) : String(c.id),
                    default: c.default != null ? String(c.default) : '@accent',
                    basic: c.basic === true
                };
                if (typeof c.visibleWhen === 'string' && c.visibleWhen.trim()) {
                    normCol.visibleWhen = SmartSvgWidget._decodeXmlEntities(c.visibleWhen.trim());
                }
                if (typeof c.tooltip === 'string' && c.tooltip.trim()) {
                    normCol.tooltip = SmartSvgWidget._decodeXmlEntities(c.tooltip.trim());
                }
                SmartSvgWidget._copyUnknownKeys(c, normCol, { id: 1, label: 1, 'default': 1, basic: 1, visibleWhen: 1, tooltip: 1 });
                bp.colors.push(normCol);
            });
        }

        if (Array.isArray(raw.sections)) {
            raw.sections.forEach(function (s) {
                if (!s || !s.id) return;
                const normSec = {
                    id: String(s.id),
                    title: s.title ? SmartSvgWidget._decodeXmlEntities(String(s.title)) : String(s.id),
                    icon: s.icon ? String(s.icon) : 'ph-sliders',
                    basic: s.basic === true
                };
                if (typeof s.visibleWhen === 'string' && s.visibleWhen.trim()) {
                    normSec.visibleWhen = SmartSvgWidget._decodeXmlEntities(s.visibleWhen.trim());
                }
                if (typeof s.tooltip === 'string' && s.tooltip.trim()) {
                    normSec.tooltip = SmartSvgWidget._decodeXmlEntities(s.tooltip.trim());
                }
                SmartSvgWidget._copyUnknownKeys(s, normSec, { id: 1, title: 1, icon: 1, basic: 1, visibleWhen: 1, tooltip: 1 });
                bp.sections.push(normSec);
            });
        }

        if (Array.isArray(raw.inputs)) {
            raw.inputs.forEach(function (inp) {
                if (!inp || !inp.id) return;
                const t = inp.type ? String(inp.type) : 'text';
                const norm = {
                    id: String(inp.id),
                    section: inp.section ? String(inp.section) : 'default',
                    type: t,
                    label: inp.label ? SmartSvgWidget._decodeXmlEntities(String(inp.label)) : String(inp.id),
                    default: inp.default !== undefined ? inp.default : (t === 'number' ? 0 : (t === 'boolean' ? false : (t === 'color' ? '@accent' : ''))),
                    basic: inp.basic === true
                };
                if (inp.min !== undefined && inp.min !== null && inp.min !== '') norm.min = Number(inp.min);
                if (inp.max !== undefined && inp.max !== null && inp.max !== '') norm.max = Number(inp.max);
                if (inp.step !== undefined && inp.step !== null && inp.step !== '') norm.step = Number(inp.step);
                if (Array.isArray(inp.options)) {
                    norm.options = SmartSvgWidget._cloneJson(inp.options);
                    for (let oi = 0; oi < norm.options.length; oi++) {
                        if (norm.options[oi] && typeof norm.options[oi].text === 'string') {
                            norm.options[oi].text = SmartSvgWidget._decodeXmlEntities(norm.options[oi].text);
                        }
                    }
                }
                if (typeof inp.visibleWhen === 'string' && inp.visibleWhen.trim()) {
                    norm.visibleWhen = SmartSvgWidget._decodeXmlEntities(inp.visibleWhen.trim());
                }
                if (typeof inp.tooltip === 'string' && inp.tooltip.trim()) {
                    norm.tooltip = SmartSvgWidget._decodeXmlEntities(inp.tooltip.trim());
                }
                SmartSvgWidget._copyUnknownKeys(inp, norm, {
                    id: 1, section: 1, type: 1, label: 1, 'default': 1,
                    basic: 1, min: 1, max: 1, step: 1, options: 1, visibleWhen: 1, tooltip: 1
                });
                bp.inputs.push(norm);
            });
        }

        if (Array.isArray(raw.formulas)) {
            bp.formulas = SmartSvgWidget._normalizeFormulas(raw.formulas);
            if (bp.formulas.length > 0) {
                const caps = bp.meta.capabilities || [];
                if (caps.indexOf('formulas') < 0) caps.push('formulas');
                bp.meta.capabilities = caps;
            }
        }

        if (Array.isArray(raw.actions)) {
            raw.actions.forEach(function (act) {
                if (!act || !act.id) return;
                const normAct = {
                    id: String(act.id),
                    section: act.section ? String(act.section) : 'default',
                    label: act.label ? SmartSvgWidget._decodeXmlEntities(String(act.label)) : String(act.id),
                    mode: act.mode ? String(act.mode) : 'topic',
                    actionType: act.actionType ? String(act.actionType) : (act.mode === 'toggle' ? 'toggle' : 'topic'),
                    targetInput: act.targetInput ? String(act.targetInput) : '',
                    defaultTopic: act.defaultTopic ? String(act.defaultTopic) : '',
                    defaultPayloadOn: act.defaultPayloadOn !== undefined ? String(act.defaultPayloadOn) : 'true',
                    defaultPayloadOff: act.defaultPayloadOff !== undefined ? String(act.defaultPayloadOff) : 'false',
                    defaultConfirm: act.defaultConfirm === true,
                    basic: act.basic === true
                };
                if (act.stepDelta !== undefined && act.stepDelta !== null && act.stepDelta !== '') normAct.stepDelta = Number(act.stepDelta);
                if (act.stepMin !== undefined && act.stepMin !== null && act.stepMin !== '') normAct.stepMin = Number(act.stepMin);
                if (act.stepMax !== undefined && act.stepMax !== null && act.stepMax !== '') normAct.stepMax = Number(act.stepMax);
                if (typeof act.visibleWhen === 'string' && act.visibleWhen.trim()) {
                    normAct.visibleWhen = SmartSvgWidget._decodeXmlEntities(act.visibleWhen.trim());
                }
                if (typeof act.tooltip === 'string' && act.tooltip.trim()) {
                    normAct.tooltip = SmartSvgWidget._decodeXmlEntities(act.tooltip.trim());
                }
                SmartSvgWidget._copyUnknownKeys(act, normAct, {
                    id: 1, section: 1, label: 1, mode: 1, actionType: 1, targetInput: 1,
                    defaultTopic: 1, defaultPayloadOn: 1, defaultPayloadOff: 1, defaultConfirm: 1,
                    basic: 1, stepDelta: 1, stepMin: 1, stepMax: 1, visibleWhen: 1, tooltip: 1
                });
                bp.actions.push(normAct);
            });
        }

        if (Array.isArray(raw.behaviors)) {
            raw.behaviors.forEach(function (b) {
                if (!b || typeof b !== 'object' || !b.target || !b.type) return;
                const cloned = SmartSvgWidget._cloneJson(b);
                if (typeof cloned.prefix === 'string') cloned.prefix = SmartSvgWidget._decodeXmlEntities(cloned.prefix);
                if (typeof cloned.suffix === 'string') cloned.suffix = SmartSvgWidget._decodeXmlEntities(cloned.suffix);
                bp.behaviors.push(cloned);
            });
        }

        SvgRows.normalize(raw, bp);
        const setup = SmartSvgWidget.normalizeSetup(raw.setup);
        if (setup) bp.setup = setup;
        SmartSvgWidget._copyUnknownKeys(raw, bp, { repeaters: 1, setup: 1, svgSetup: 1,
            version: 1, meta: 1, colors: 1, sections: 1, inputs: 1, formulas: 1, actions: 1, behaviors: 1
        });

        return bp;
    }

    static get setupFormats() {
        return {
            'homey-homeyscript': 'Homey - HomeyScript',
            'ha-script': 'Home Assistant - Script',
            'ha-automation': 'Home Assistant - Automation',
            'ha-rest': 'Home Assistant - REST Configuration'
        };
    }

    static setupSlug(name) {
        return String(name || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
            .replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    }

    static setupPrefix(setup, name) {
        return [setup.topics && setup.topics.prefix, SmartSvgWidget.setupSlug(name)].filter(Boolean).join('-');
    }

    static resolveSetupText(text, prefix) {
        return String(text || '').split('[[ds:prefix]]').join(prefix);
    }

    // Whitelist only public template fields. svgSetup belongs to the dashboard instance.
    static normalizeSetup(raw) {
        if (!raw || typeof raw !== 'object') return;
        const str = v => typeof v === 'string' ? v : '';
        const out = {};
        if (str(raw.instructions).trim()) out.instructions = raw.instructions;
        if (Array.isArray(raw.code) && raw.code.length) {
            out.code = raw.code.map(c => ({ format: str(c && c.format), source: str(c && c.source) }));
        }
        if (raw.topics && typeof raw.topics === 'object') {
            // A retired list format must not prevent opening the drawing manually.
            const topics = Array.isArray(raw.topics.connections) ? { prefix: str(raw.topics.prefix) } : TopicRepeaters.normalize(raw.topics);
            if (topics.connections || topics.repeaters || (topics.prefix && out.code && out.code.some(b => b.source.includes('[[ds:prefix]]')))) out.topics = topics;
        }
        return Object.keys(out).length ? out : undefined;
    }

    // Match only a simple settings declaration followed by the Homey event-name pattern.
    // Never evaluate pasted code or replace matching strings throughout a script.
    static homeyPrefixFix(block, base) {
        if (!block || block.format !== 'homey-homeyscript' || /\[\[ds:/i.test(block.source)) return null;
        const source = block.source;
        const declaration = /^[ \t]*const[ \t]+(TOPIC_PREFIX|PREFIX|topicPrefix|prefix)[ \t]*=[ \t]*(['"])([a-z0-9]+(?:-[a-z0-9]+)*)\2[ \t]*;?[ \t]*(?:\/\/.*)?$/gm;
        const match = declaration.exec(source);
        if (!match || declaration.exec(source)) return null;
        const name = match[1], value = match[3];
        if (base && value !== base) return null;
        const before = source.slice(0, match.index);
        // Reject declarations inside multi-line strings, blocks or commented examples.
        const setting = /^const\s+\w+\s*=\s*(?:'[^'\\]*'|"[^"\\]*"|\w+)(?:\s*\+\s*(?:'[^'\\]*'|"[^"\\]*"|\w+))*\s*;?\s*(?:\/\/.*)?$/;
        if (!before.split(/\r?\n/).every(line => !line.trim() || line.trim().startsWith('//') || setting.test(line.trim()))) return null;
        const publisher = new RegExp('^\\s*(?:args\\s*:\\s*\\{\\s*)?name\\s*:\\s*' + name + '\\s*\\+\\s*["\']-["\']\\s*\\+', 'm');
        if (!publisher.test(source.slice(match.index + match[0].length))) return null;
        const start = match.index + match[0].indexOf(match[2]) + 1;
        return { name, value, line: before.split('\n').length,
            source: source.slice(0, start) + '[[ds:prefix]]' + source.slice(start + value.length) };
    }

    static reviewSetup(bp, instance) {
        const issues = [], notes = [];
        let setup;
        try { setup = SmartSvgWidget.normalizeSetup(bp.setup); }
        catch (e) { return { issues: [{ text: e.message, setup: true }], notes }; }
        if (!setup) return { issues, notes };
        let location = '';
        const error = (text, field, kind) => {
            const issue = { text: text, setup: true, field: field || location };
            if (kind) issue.kind = kind;
            issues.push(issue);
        };
        const topics = setup.topics || {};
        const rows = TopicRepeaters.fields(topics);
        TopicRepeaters.validate(topics, bp.repeaters || [], error);
        const formats = new Set(), inputs = new Set();
        const available = new Set((bp.inputs || []).map(i => i.id));
        const slug = /^[a-z0-9]+(-[a-z0-9]+)*$/;
        const token = '[[ds:prefix]]';
        const unresolved = text => /\[\[ds:/i.test(SmartSvgWidget.resolveSetupText(text, topics.prefix || ''));
        const code = setup.code || [];
        if ((setup.topics || code.some(c => c.source.includes(token))) && !slug.test(topics.prefix || '')) {
            error('Set Default Topic Prefix (setup.topics.prefix) to the shared start of your topic names, such as room-audio. Use lowercase letters or digits with single hyphens between words.', 'prefix');
        }
        for (const [index, block] of code.entries()) {
            location = 'code:' + index;
            const label = 'Script ' + (index + 1) + ' (' + (block.format || 'no format') + ')';
            if (!Object.prototype.hasOwnProperty.call(SmartSvgWidget.setupFormats, block.format) || formats.has(block.format)) {
                error(label + (formats.has(block.format)
                    ? ' repeats a format. Combine the two blocks into one or remove the extra block.'
                    : ' has an unsupported format. In setup.code use one of ' + Object.keys(SmartSvgWidget.setupFormats).join(', ') + '.'));
                continue;
            }
            formats.add(block.format);
            if (!block.source.trim()) {
                error(label + ' is empty. Paste the complete code into Companion Scripts or remove this block with ×.');
                continue;
            }
            if (unresolved(block.source)) {
                error(label + ' contains an unknown placeholder. Replace the unrecognized [[ds:…]] text with exactly ' + token + ' or remove it.');
                continue;
            }
            if (rows.length && block.format !== 'ha-rest' && !block.source.includes(token)) {
                const example = block.format === 'homey-homeyscript'
                    ? "Replace the fixed value in the existing prefix setting with '[[ds:prefix]]'. For example, use const TOPIC_PREFIX = '[[ds:prefix]]'; and send name: TOPIC_PREFIX + '-' + suffix."
                    : 'Use "homeassistant/event/[[ds:prefix]]-title" for data.topic, replacing title with your suffix.';
                error(label + ' needs a replaceable topic name so two copies of the widget can receive different values. ' +
                    'Keep the base name in Default Topic Prefix. ' + example + ' Copy Code fills in the name for each widget.', location, 'missing-prefix');
            }
        }
        for (const row of rows) {
            const list = row.repeater && (bp.repeaters || []).find(r => r.id === row.repeater);
            const id = JSON.stringify([row.repeater || '', row.input]);
            location = 'suffix:' + id;
            if (row.repeater ? !list || !list.inputs.some(i => i.id === row.input) : !available.has(row.input)) {
                error('The connection "' + (row.repeater ? row.repeater + ' / ' : '') + row.input + '" points to a missing input. Restore its ID in inputs or remove the connection and add the correct field.');
            }
            if (/_bind_|^dsr[a-z0-9]+_/i.test(row.input)) error('The connection "' + row.input + '" uses an internal binding ID. Use the original input ID from inputs or the list definition.');
            if (inputs.has(id)) error('Duplicate connection for ' + row.input + '. Keep one suffix per input and remove the extra mapping.');
            inputs.add(id);
            if (!slug.test(row.suffix)) error('Set Topic Suffix for "' + row.input + '" to the part after the prefix, such as track-title. Use lowercase letters or digits with single hyphens between words.');
            if (!row.formula) continue;
            location = 'formula:' + id;
            if (unresolved(row.formula)) error('The formula for "' + row.input + '" contains an unknown [[ds:…]] placeholder. Use exactly [[ds:prefix]] for the topic name.');
            const formula = SmartSvgWidget.resolveSetupText(row.formula, SmartSvgWidget.setupPrefix(setup, instance));
            if (typeof FormulaEngine !== 'undefined' && FormulaEngine.validate) {
                if (FormulaEngine.formulaLimit && formula.length > FormulaEngine.formulaLimit(formula)) {
                    error('The formula for "' + row.input + '" uses ' + formula.length + ' characters after inserting the topic name. The limit is ' + FormulaEngine.formulaLimit(formula) + '. Shorten the formula, prefix or instance name.');
                }
                const check = FormulaEngine.validate(formula);
                if (!check.ok) error('Check the formula for "' + row.input + '". ' + check.error + ' Use value for the incoming reading, for example round(value, 1), or clear the formula to pass it through.');
            }
            if (/\{\{[^}]+\}\}/.test(row.formula.replace(/\{\{(?:homey|homeassistant)?\/event\/\[\[ds:prefix\]\]-[a-z0-9-]+\}\}/g, ''))) {
                error('The formula for "' + row.input + '" references a fixed or malformed topic. Use {{/event/[[ds:prefix]]-suffix}} and replace suffix with the connected field’s suffix.');
            }
        }
        const warnings = SmartSvgWidget.setupWarnings(setup);
        return { issues, notes, warnings };
    }

    static setupWarnings(setup) {
        const warnings = [];
        if (!setup) return warnings;
        const credential = /((?:api[_-]?key|coingecko_key|access[_-]?token|password|secret|authorization|[?&](?:token|key))["']?\s*[:=](?!=)\s*(?:(?:Bearer|Basic)\s+)?)("[^"]+"|'[^']+'|\x60[^\x60]+\x60|[^\s"'\x60,;}&]+)/gi;
        const address = /https?:\/\/(?:localhost\b|127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|[\w-]+\.local\b)[^\s"'<>]*/gi;
        const scan = (label, text) => {
            if (!text) return;
            text.split(/\r\n?|\n/).forEach((line, index) => {
                const reasons = new Set();
                const snippet = line.replace(credential, (match, key, value) => {
                    // A YAML secret reference contains a lookup name, not the credential.
                    if (value === '!secret' && /!secret\s+[\w.-]+\s*$/.test(line)) return match;
                    if (/^(['"])\{\{\s*[\w.]+\s*\}\}\1$/.test(value)) return match;
                    if (/^(['"])YOUR_(?:[A-Z0-9]+_)*API_KEY\1$/.test(value)) {
                        reasons.add('API key placeholder');
                        return match;
                    }
                    reasons.add('Possible credential');
                    const q = /^["'\x60]/.test(value) ? value[0] : '';
                    return key + q + '••••••' + q;
                }).replace(address, () => {
                    reasons.add('Private address');
                    return '[private URL]';
                });
                if (reasons.size) warnings.push({
                    label, line: index + 1, snippet, reason: Array.from(reasons).join(' · '),
                    placeholderOnly: reasons.size === 1 && reasons.has('API key placeholder')
                });
            });
        };
        scan('Instructions', setup.instructions);
        for (const block of setup.code || []) scan(SmartSvgWidget.setupFormats[block.format] || 'Code', block.source);
        if (setup.topics) {
            for (const row of TopicRepeaters.fields(setup.topics)) scan('Formula · ' + row.input, row.formula);
        }
        return warnings;
    }

    static setupWarningPanel(warnings, local = false) {
        const panel = document.createElement('div');
        panel.className = 'svg-share-warning';
        const add = (tag, text) => {
            const node = document.createElement(tag);
            node.textContent = text;
            panel.appendChild(node);
        };
        add('strong', 'Check Before Sharing');
        if (warnings.every(item => item.placeholderOnly)) {
            add('p', 'These lines look like examples. You can proceed if the placeholders are still in place. Anyone who downloads the widget can read this code.');
        } else add('p', local
            ? 'The exported SVG will include the original values. Only this preview hides them.'
            : 'Sharing publishes the original values on satoer.com. Only this preview hides them. Replace private values in Docs before sharing.');
        for (const item of warnings) {
            add('b', item.label + ' · Line ' + item.line + ' · ' + item.reason);
            add('code', item.snippet);
        }
        return panel;
    }

    static loadSetup() {
        return Promise.all([
            WidgetScriptLoader.loadStylesheet('svg-setup.css'),
            WidgetScriptLoader.loadScript('svg-setup.js')
        ]).then(() => window.SvgSetup);
    }

    static _extractBalancedJsonObject(str) {
        if (typeof str !== 'string') return null;
        let i = 0;
        const len = str.length;
        while (i < len && /\s/.test(str.charAt(i))) i++;
        // Some exporters remove the metadata tags but leave the CDATA sections.
        if (str.startsWith('<![CDATA[', i)) {
            const start = i;
            do {
                const end = str.indexOf(']]>', i + 9);
                if (end < 0) return null;
                i = end + 3;
            } while (str.startsWith('<![CDATA[', i));
            return { jsonText: str.slice(start, i), endIndex: i };
        }
        if (i >= len || str.charAt(i) !== '{') return null;

        // XML serializers may escape the JSON quotes. Isolate the leading
        // text node before scanning braces, which can occur inside scripts.
        if (/^\{\s*&(?:quot|#0*34|#x0*22);/.test(str.slice(i))) {
            const nextTag = str.indexOf('<', i);
            const text = str.slice(i, nextTag < 0 ? len : nextTag).trimEnd();
            if (text.endsWith('}')) return { jsonText: text, endIndex: i + text.length };
        }

        const start = i;
        let depth = 0;
        let inString = false;
        let escaped = false;
        for (; i < len; i++) {
            const ch = str.charAt(i);
            if (inString) {
                if (escaped) {
                    escaped = false;
                } else if (ch === '\\') {
                    escaped = true;
                } else if (ch === '"') {
                    inString = false;
                }
                continue;
            }
            if (ch === '"') {
                inString = true;
            } else if (ch === '{') {
                depth++;
            } else if (ch === '}') {
                depth--;
                if (depth === 0) {
                    return {
                        jsonText: str.slice(start, i + 1),
                        endIndex: i + 1
                    };
                }
            }
        }
        return null;
    }

    static _isValidBlueprintObject(obj) {
        if (!obj || typeof obj !== 'object') return false;
        return Array.isArray(obj.behaviors)
            || Array.isArray(obj.inputs)
            || Array.isArray(obj.colors)
            || Array.isArray(obj.sections) || Array.isArray(obj.repeaters);
    }

    // Decode XML text once, leaving JSON in adjacent CDATA sections literal.
    static _stripCdata(text) {
        const src = String(text || '').trim();
        // Pre-CDATA widgets also stored unescaped JSON. Keep literal entity
        // examples in those scripts when the payload isn't XML text.
        if (src.indexOf('<![CDATA[') === -1 && /<|&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[\da-fA-F]+);)/.test(src)) return src;
        let i = 0;
        let out = '';
        while (i < src.length) {
            if (src.substr(i, 9) === '<![CDATA[') {
                i += 9;
                const end = src.indexOf(']]>', i);
                if (end < 0) return src;
                out += src.slice(i, end);
                i = end + 3;
            } else {
                const next = src.indexOf('<![CDATA[', i);
                if (next < 0) {
                    out += SmartSvgWidget._decodeXmlEntities(src.slice(i));
                    break;
                }
                out += SmartSvgWidget._decodeXmlEntities(src.slice(i, next));
                i = next;
            }
        }
        return out.trim();
    }

    /** CDATA payload for <metadata id="ds-svg-config">. Raw & < > stay legal. ]]> cannot close the section early. */
    static _cdataWrapJson(jsonStr) {
        const safe = String(jsonStr || '')
            .replace(/\]\]>/g, ']]]]><![CDATA[>')
            .replace(/<\/metadata/gi, part => '<\\/' + part.slice(2));
        return '<![CDATA[\n' + safe + '\n]]>';
    }

    static _parseBlueprintJson(text) {
        try {
            return JSON.parse(text);
        } catch (error) {
            // Generated RSS scripts sometimes escape regex brackets only once
            // in JSON. Preserve already paired backslashes and all other fields.
            const repaired = text.replace(/"source"\s*:\s*"(?:[^"\\]|\\.)*"/g, field =>
                field.replace(/\\\\|\\[\[\]]/g, pair => pair === '\\\\' ? pair : '\\' + pair));
            if (repaired === text) throw error;
            return JSON.parse(repaired);
        }
    }

    static _configError(e) {
        if (!(e instanceof SyntaxError)) return 'SmartSVG configuration in ds-svg-config. ' + e.message;
        // Some engines echo private source fragments in JSON parser errors.
        const position = /(?:position \d+|line \d+ column \d+)/gi;
        const at = (e.message.match(position) || []).join(', ');
        return 'SmartSVG configuration contains invalid JSON' + (at ? ' at ' + at : '') +
            '. In Raw SVG, check the JSON inside ds-svg-config for missing quotes, trailing commas and unmatched brackets. Escape quotes, backslashes and line breaks inside setup.code source strings.';
    }

    static parseSvgBlueprint(rawSvg) {
        const src = typeof rawSvg === 'string' ? rawSvg : '';
        if (!SmartSvgWidget._bpCacheMap) SmartSvgWidget._bpCacheMap = new Map();
        const cached = SmartSvgWidget._bpCacheMap.get(src);
        if (cached) return cached;

        let cleanSvgMarkup = src;
        let blueprint = SmartSvgWidget._emptyBlueprint();
        let error = null;
        let matched = false;

        // Tier 1: Canonical <metadata id="ds-svg-config">...</metadata> before DOMPurify strips metadata.
        const metaRegex = /<metadata\b[^>]*\bid\s*=\s*["']ds-svg-config["'][^>]*>([\s\S]*?)<\/metadata>/i;
        const m = src.match(metaRegex);
        if (m) {
            matched = true;
            const jsonText = SmartSvgWidget._stripCdata(m[1]);
            if (jsonText) {
                try {
                    const parsed = SmartSvgWidget._parseBlueprintJson(jsonText);
                    blueprint = SmartSvgWidget.normalizeBlueprint(parsed);
                } catch (e) {
                    error = SmartSvgWidget._configError(e);
                }
            }
            // Remove the indentation emitted with our metadata as well as the
            // element. Opening and saving repeatedly must not grow the file.
            const start = src.slice(0, m.index);
            cleanSvgMarkup = start.replace(/\r?\n  $/, '') + src.slice(m.index + m[0].length);
        }

        // A stripped ID or wrapper makes unrelated SVG metadata possible.
        // Only report failures for recognizable Dashboard Studio configurations.
        function readFallback(payload, requireVersion) {
            const text = SmartSvgWidget._stripCdata(payload);
            if (text.charAt(0) !== '{') return false;
            let parsed;
            try {
                parsed = SmartSvgWidget._parseBlueprintJson(text);
                if ((requireVersion && parsed.version == null) || !SmartSvgWidget._isValidBlueprintObject(parsed)) return false;
                blueprint = SmartSvgWidget.normalizeBlueprint(parsed);
                error = null;
                return true;
            } catch (e) {
                if (parsed || (/"version"\s*:/.test(text) && /"(?:setup|repeaters|behaviors|inputs)"\s*:/.test(text))) {
                    error = SmartSvgWidget._configError(e);
                }
                return false;
            }
        }

        // Tier 2: Generic metadata without the Dashboard Studio ID.
        if (!matched) {
            const anyMetaRegex = /<metadata\b[^>]*>([\s\S]*?)<\/metadata>/gi;
            let metaMatch;
            while ((metaMatch = anyMetaRegex.exec(src)) !== null) {
                if (!readFallback(metaMatch[1], false)) continue;
                cleanSvgMarkup = src.slice(0, metaMatch.index) + src.slice(metaMatch.index + metaMatch[0].length);
                matched = true;
                break;
            }
        }

        // Tier 3: Leading JSON or CDATA after the metadata tags were stripped.
        if (!matched) {
            const svgOpenMatch = src.match(/<svg\b[^>]*>/i);
            if (svgOpenMatch) {
                const afterSvgIdx = svgOpenMatch.index + svgOpenMatch[0].length;
                const tail = src.slice(afterSvgIdx);
                const extracted = SmartSvgWidget._extractBalancedJsonObject(tail);
                if (extracted && readFallback(extracted.jsonText, true)) {
                    cleanSvgMarkup = src.slice(0, afterSvgIdx) + tail.slice(extracted.endIndex);
                }
            }
        }

        if (blueprint.repeaters.length && typeof DOMParser !== 'undefined') {
            try {
                SvgRows.validate(blueprint, new DOMParser().parseFromString(cleanSvgMarkup, 'image/svg+xml'));
            } catch (e) {
                error = e.message;
                blueprint.repeaters = [];
            }
        }
        const autoLabels = SmartSvgWidget.extractAutoLabels(cleanSvgMarkup, blueprint);

        const result = {
            blueprint: blueprint,
            cleanSvgMarkup: cleanSvgMarkup,
            autoLabels: autoLabels,
            error: error
        };
        if (SmartSvgWidget._bpCacheMap.size >= 32) {
            SmartSvgWidget._bpCacheMap.clear();
        }
        SmartSvgWidget._bpCacheMap.set(src, result);
        return result;
    }

    /** Returns true if str contains alphabetic text that is not merely a numeric readout or unit symbol. */
    static _isTranslatableStaticText(str) {
        const s = String(str == null ? '' : str).trim();
        if (!s || s.length > 80) return false;
        if (!/[A-Za-z\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF\u4E00-\u9FFF]/.test(s)) return false;
        if (/^[-+]?\d+(?:[.,]\d+)?\s*(?:°?[cfk]|%|w|kw|mw|wh|kwh|mwh|v|mv|kv|a|ma|hz|khz|mhz|hpa|mbar|pa|bar|psi|ppm|ppb|ug\/m3|mg\/m3|db|dba|lux|lx|lm|km|km\/h|m\/s|mph|ft\/s|kt|kn|bft|mi|l|ml|dl|cl|gal|gpm|l\/min|l\/h|m3|rpm|min|sec|hr|hrs|d|px)$/i.test(s)) {
            return false;
        }
        if (/^(?:°?[cf]|w|kw|kwh|mw|mwh|wh|v|mv|kv|a|ma|hz|khz|mhz|hpa|mbar|pa|bar|psi|ppm|ppb|km|km\/h|m\/s|mph|ft\/s|kt|kn|bft|mi|l|ml|dl|cl|gal|gpm|l\/min|l\/h|m3|rpm|min|sec|hr|hrs|px|x)$/i.test(s)) {
            return false;
        }
        return true;
    }

    /** Deterministic config key for an auto-discovered static SVG label (survives layout edits). */
    static _labelKeyForText(origText) {
        const s = String(origText || '').trim();
        let slug = s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 16);
        if (!slug) slug = 'lbl';
        let h = 2166136261;
        for (let i = 0; i < s.length; i++) {
            h ^= s.charCodeAt(i);
            h = Math.imul(h, 16777619);
        }
        return 'svgLbl_' + slug + '_' + (h >>> 0).toString(16);
    }

    /** Converts a dashed/camel SVG element id into a readable inspector field label. */
    static _humanizeLabelId(idStr) {
        const cleaned = String(idStr || '')
            .replace(/^(txt|lbl|label)[-_]?/i, '')
            .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
            .replace(/[-_]+/g, ' ')
            .trim();
        if (!cleaned) return '';
        return cleaned.replace(/\b\w/g, function (c) { return c.toUpperCase(); });
    }

    /** Scans un-wired static text nodes and translatable prefixes/suffixes for the unified Labels fallback. */
    static extractAutoLabels(cleanSvgMarkup, blueprint) {
        const out = [];
        const bp = blueprint || {};
        const textTargets = {};
        if (Array.isArray(bp.behaviors)) {
            for (let bi = 0; bi < bp.behaviors.length; bi++) {
                const b = bp.behaviors[bi];
                if (b && b.type === 'text' && b.target) textTargets[b.target] = true;
            }
        }
        (bp.repeaters || []).forEach(function (r) {
            r.behaviors.forEach(function (b) { if (b.type === 'text') textTargets[b.target] = true; });
        });
        const seenText = {};
        const seenKeys = {};

        const addEntry = function (origText, rawText, hintLabel, kind) {
            const keyStr = String(origText || '').trim();
            if (!keyStr || seenText[keyStr]) return;
            const key = SmartSvgWidget._labelKeyForText(keyStr);
            if (seenKeys[key]) return;
            seenText[keyStr] = true;
            seenKeys[key] = true;
            out.push({
                key: key,
                origText: keyStr,
                default: rawText !== undefined ? String(rawText) : keyStr,
                label: hintLabel || ('Label: "' + keyStr + '"'),
                kind: kind || 'static'
            });
        };

        if (Array.isArray(bp.behaviors)) {
            for (let ai = 0; ai < bp.behaviors.length; ai++) {
                const ab = bp.behaviors[ai];
                if (!ab || ab.type !== 'text') continue;
                if (!ab.prefixInput && ab.prefix && SmartSvgWidget._isTranslatableStaticText(ab.prefix)) {
                    const pTrim = String(ab.prefix).trim();
                    const pHint = SmartSvgWidget._humanizeLabelId(ab.target) ? (SmartSvgWidget._humanizeLabelId(ab.target) + ' Prefix') : ('Prefix: "' + pTrim + '"');
                    addEntry(pTrim, String(ab.prefix), pHint, 'prefix');
                }
                if (!ab.suffixInput && ab.suffix && SmartSvgWidget._isTranslatableStaticText(ab.suffix)) {
                    const sTrim = String(ab.suffix).trim();
                    const sHint = SmartSvgWidget._humanizeLabelId(ab.target) ? (SmartSvgWidget._humanizeLabelId(ab.target) + ' Suffix') : ('Suffix: "' + sTrim + '"');
                    addEntry(sTrim, String(ab.suffix), sHint, 'suffix');
                }
            }
        }

        const src = String(cleanSvgMarkup || '').trim();
        if (!src || typeof DOMParser === 'undefined') return out;
        try {
            const parser = new DOMParser();
            let doc = parser.parseFromString(src, 'image/svg+xml');
            let svgEl = doc && doc.documentElement ? doc.documentElement : null;
            if (!svgEl || svgEl.nodeName.toLowerCase() !== 'svg' || svgEl.getElementsByTagName('parsererror').length > 0) {
                const htmlDoc = parser.parseFromString(src, 'text/html');
                svgEl = htmlDoc && htmlDoc.body ? htmlDoc.body.querySelector('svg') : null;
            }
            if (!svgEl) return out;

            const textEls = svgEl.querySelectorAll('text');
            for (let ti = 0; ti < textEls.length; ti++) {
                const tEl = textEls[ti];
                if (tEl.closest && tEl.closest('defs')) continue;
                const tId = tEl.getAttribute('id') || '';
                if (tId && textTargets[tId]) continue;

                const tspans = tEl.querySelectorAll('tspan');
                if (tspans.length > 0) {
                    for (let si = 0; si < tspans.length; si++) {
                        const sp = tspans[si];
                        if (sp.querySelectorAll('tspan').length > 0) continue;
                        const spId = sp.getAttribute('id') || '';
                        if (spId && textTargets[spId]) continue;
                        const txt = String(sp.textContent || '').trim();
                        if (!SmartSvgWidget._isTranslatableStaticText(txt)) continue;
                        const hint = SmartSvgWidget._humanizeLabelId(spId || tId);
                        addEntry(txt, txt, hint || ('Label: "' + txt + '"'), 'static');
                    }
                } else {
                    const txt = String(tEl.textContent || '').trim();
                    if (!SmartSvgWidget._isTranslatableStaticText(txt)) continue;
                    const hint = SmartSvgWidget._humanizeLabelId(tId);
                    addEntry(txt, txt, hint || ('Label: "' + txt + '"'), 'static');
                }
            }
        } catch (_e) { /* ignore malformed XML during extraction */ }

        return out;
    }

    // Keep imported paths, styles, definitions and whitespace intact. Match quoted
    // attributes as a whole so a '>' in an accessible label cannot split the root.
    static _saveRoot(markup) {
        let source = String(markup || '').trim();
        while (source.startsWith('<?') || source.startsWith('<!--')) {
            const end = source.startsWith('<?') ? '?>' : '-->';
            const index = source.indexOf(end);
            if (index < 0) return null;
            source = source.slice(index + end.length).trimStart();
        }
        const match = /^<svg(?=[\s/>])(?:[^"'<>]|"[^"]*"|'[^']*')*>/.exec(source);
        if (!match) return null;
        const selfClosing = match[0].endsWith('/>');
        let open = match[0].slice(0, selfClosing ? -2 : -1).trimEnd();
        const attrs = open.replace(/"[^"]*"|'[^']*'/g, '""');
        if (!/\sxmlns\s*=/.test(attrs)) open += ' xmlns="http://www.w3.org/2000/svg"';
        const rest = source.slice(match[0].length);
        if (/<clipPath[\s/>]/.test(rest) && !/\soverflow\s*=/.test(attrs) && !/\boverflow\s*:/i.test(open)) {
            open += ' overflow="hidden"';
        }
        return { open: open + '>', rest: (selfClosing ? '</svg>' : '') + rest };
    }

    static categoryAdvice(categories, inSettings = true) {
        const list = SmartSvgWidget.normalizeCategories(categories);
        const where = inSettings ? ' in Widget Info.' : '.';
        if (list.length < 1 || list.length > 3) return 'Choose one to three gallery categories' + where;
        if (list.some(c => !SmartSvgWidget.DEFAULT_CATEGORIES.includes(c))) return 'Replace custom categories with matching gallery categories' + where;
        return '';
    }

    // Run only at editor boundaries. Keep references to the original behavior
    // objects so the Studio inspector can jump directly to a broken connection.
    static reviewSvgSave(markup, bp) {
        const { issues, notes, warnings = [] } = SmartSvgWidget.reviewSetup(bp);
        const result = { issues, notes, warnings, category: SmartSvgWidget.categoryAdvice(bp.meta && bp.meta.categories) };
        const parts = SmartSvgWidget._saveRoot(markup);
        if (!parts) {
            issues.push({ text: 'The drawing needs one complete SVG root element, <svg>…</svg>. Remove Markdown fences and any explanation outside the SVG.' });
            return result;
        }
        if (typeof DOMParser === 'undefined') return result;
        const doc = new DOMParser().parseFromString(parts.open + parts.rest, 'image/svg+xml');
        const root = doc.documentElement;
        if (doc.querySelector('parsererror') || root.localName !== 'svg' || root.namespaceURI !== 'http://www.w3.org/2000/svg') {
            const parserError = doc.querySelector('parsererror');
            const at = parserError && parserError.textContent.match(/line \d+.*?column \d+/i);
            issues.push({ text: parserError ? 'The drawing XML is malformed' + (at ? ' near ' + at[0] + ' (excluding widget metadata)' : '') +
                '. In Raw SVG, close each tag, quote attributes and write &amp; for a literal ampersand.'
                : 'Use <svg xmlns="http://www.w3.org/2000/svg"> as the root in Raw SVG. Keep the existing size and viewBox.' });
            return result;
        }
        const ids = new Set();
        let unsafe = false, hidden = false, missingFallback = false;
        for (const node of doc.querySelectorAll('*')) {
            if (node.id) {
                if (ids.has(node.id) || node.id === 'ds-svg-config') issues.push({ text: 'The ID "' + node.id + '" is ' + (node.id === 'ds-svg-config' ? 'reserved for widget metadata' : 'used more than once') + '. Rename the layer and update references to its ID in Raw SVG.' });
                ids.add(node.id);
            }
            if (/^(script|foreignObject)$/i.test(node.localName) || node.getAttributeNames().some(k => /^on/i.test(k))) unsafe = true;
            if (!missingFallback && ['fill','stroke','stop-color'].some(k => /var\(\s*--(?:ds|svg)-[\w-]+\s*\)/.test(node.getAttribute(k)))) missingFallback = true;
        }
        if (unsafe) issues.push({ text: 'Raw SVG contains a script, foreignObject or on… event attribute. Remove these from the drawing and use behaviors for interaction. Keep external scripts in Docs → Companion Scripts.' });
        if (!root.viewBox || !root.viewBox.baseVal || !root.viewBox.baseVal.width || !root.viewBox.baseVal.height) notes.push('Set a viewBox with a positive width and height so the drawing scales correctly.');
        if (root.querySelector('clipPath') && (root.style.overflow || root.getAttribute('overflow')) !== 'hidden') {
            notes.push('Use overflow="hidden" on the SVG to keep clipped artwork inside the drawing.');
        }
        if (!bp.sections.some(s => s.id === 'labels' && s.basic)) notes.push('Use Editable Label for titles and captions. Show the Labels section in Basic settings.');
        if (missingFallback) notes.push('Add a fallback color to each theme color so the SVG also works in other viewers.');
        try { SvgRows.validate(SmartSvgWidget.normalizeBlueprint(bp), root); }
        catch (e) { issues.push({ text: e.message }); }
        const rootInputIds = new Set(bp.inputs.map(i => i.id));
        const rootFormulaIds = new Set((bp.formulas || []).map(f => f.id));
        const rootAllRefs = new Set([...rootInputIds, ...rootFormulaIds]);
        for (const scope of [bp, ...bp.repeaters]) {
            const isRep = scope !== bp;
            const scopePrefix = isRep ? 'List ' + scope.id + ' · ' : '';
            const scopeInputIds = new Set(scope.inputs.map(i => i.id));
            const scopeFormulas = Array.isArray(scope.formulas) ? scope.formulas : [];
            const maxFormulas = isRep ? SmartSvgWidget.MAX_REPEATER_FORMULAS : SmartSvgWidget.MAX_ROOT_FORMULAS;
            if (scopeFormulas.length > maxFormulas) {
                issues.push({ text: scopePrefix + 'Formulas count (' + scopeFormulas.length + ') exceeds the limit of ' + maxFormulas + '.' });
            }
            const usedIds = new Set([...scope.inputs, ...scope.colors, ...scope.actions].map(d => d.id));
            const availableForFormula = new Set(scopeInputIds);
            const scopeFormulaIds = new Set();
            for (const f of scopeFormulas) {
                if (!SmartSvgWidget._isValidBlueprintId(f.id)) {
                    issues.push({ text: scopePrefix + 'Formula ID "' + f.id + '" is invalid. Start with a letter and use up to 80 letters, digits, dots, underscores or hyphens.' });
                } else if (usedIds.has(f.id)) {
                    issues.push({ text: scopePrefix + 'Formula ID "' + f.id + '" duplicates an existing input, color, action or formula ID.' });
                } else {
                    usedIds.add(f.id);
                    scopeFormulaIds.add(f.id);
                }
                const fErr = SmartSvgWidget._validateFormulaExpr(f.formula, scopePrefix + 'Formula "' + f.id + '"', availableForFormula, isRep, rootAllRefs);
                if (fErr) issues.push({ text: fErr });
                availableForFormula.add(f.id);
            }
            const visEntries = [];
            if (!isRep) scope.sections.forEach(s => { if (s.visibleWhen) visEntries.push(['Section "' + s.id + '"', s.visibleWhen]); });
            scope.colors.forEach(c => { if (c.visibleWhen) visEntries.push(['Color "' + c.id + '"', c.visibleWhen]); });
            scope.inputs.forEach(i => { if (i.visibleWhen) visEntries.push(['Input "' + i.id + '"', i.visibleWhen]); });
            scope.actions.forEach(a => { if (a.visibleWhen) visEntries.push(['Action "' + a.id + '"', a.visibleWhen]); });
            for (const [label, expr] of visEntries) {
                const vErr = SmartSvgWidget._validateFormulaExpr(expr, scopePrefix + label + ' visibleWhen', scopeInputIds, isRep, rootInputIds);
                if (vErr) issues.push({ text: vErr });
            }
            const hasInput = ref => scopeInputIds.has(ref) || (isRep && rootInputIds.has(String(ref).replace(/^global\./, '')));
            const hasRef = ref => {
                const rStr = String(ref);
                if (isRep && rStr.indexOf('global.') === 0) return rootAllRefs.has(rStr.slice(7));
                return scopeInputIds.has(rStr) || scopeFormulaIds.has(rStr) || (isRep && rootAllRefs.has(rStr));
            };
            const isFormulaOnly = ref => {
                const rStr = String(ref);
                if (isRep && rStr.indexOf('global.') === 0) return rootFormulaIds.has(rStr.slice(7)) && !rootInputIds.has(rStr.slice(7));
                return scopeFormulaIds.has(rStr) && !scopeInputIds.has(rStr);
            };
            for (const b of scope.behaviors) {
                const error = text => issues.push({ scope, b, text: scopePrefix + b.type + ' on "' + b.target + '" · ' + text });
                if (!ids.has(b.target)) error('The target layer is missing. Restore its SVG id or point target to an existing layer.');
                if (b.knob && !ids.has(b.knob)) error('Slider knob "' + b.knob + '" is missing. Select a knob layer or correct the knob ID in Raw SVG.');
                if (b.type === 'action') {
                    const act = scope.actions.find(a => a.id === b.action);
                    if (!act) error('Choose an existing tap action or add "' + (b.action || 'an action') + '" to actions and reference its ID.');
                    else if (act.targetInput && !hasInput(act.targetInput)) {
                        error(isFormulaOnly(act.targetInput)
                            ? 'Action "' + act.id + '" cannot target read-only formula "' + act.targetInput + '". Point targetInput to an editable input.'
                            : 'Action "' + act.id + '" points to a missing field "' + act.targetInput + '". Set targetInput to an existing input ID.');
                    }
                } else if (!b.input && /^(text|color|progress|rotate|spin|flow|visibility|opacity|state|animation|slider|graph|image)$/.test(b.type)) error('Choose a field in Design or set input to an existing input ID in Raw SVG.');
                for (const k of ['input','minInput','maxInput','prefixInput','suffixInput']) {
                    if (!b[k]) continue;
                    if (k === 'input' && b.type === 'slider') {
                        if (!hasInput(b[k])) error(isFormulaOnly(b[k])
                            ? 'A slider cannot target read-only formula "' + b[k] + '". Use an editable numeric input.'
                            : k + ' references missing field "' + b[k] + '". Reconnect it to an existing input or restore the original input ID.');
                    } else if (!hasRef(b[k])) error(k + ' references missing field "' + b[k] + '". Reconnect it to an existing input or formula.');
                }
                if (b.type === 'visibility' || b.type === 'state') {
                    const node = doc.getElementById(b.target);
                    if (node && node.matches('[display="none"],[visibility="hidden"],[opacity="0"]')) hidden = true;
                }
            }
        }
        if (hidden) notes.push('Remove fixed hiding attributes from layers controlled by a state or visibility field.');
        return result;
    }

    static serializeSvgWithBlueprint(svgMarkup, blueprint, normalized) {
        const clean = String(svgMarkup || '').replace(/(?:\r?\n  )?<metadata\b[^>]*\bid\s*=\s*["']ds-svg-config["'][^>]*>[\s\S]*?<\/metadata>/gi, '');
        const root = SmartSvgWidget._saveRoot(clean);
        if (!root) return '';
        const norm = normalized ? blueprint : SmartSvgWidget.normalizeBlueprint(blueprint);
        const out = norm.setup ? Object.assign({}, norm, { setup: SmartSvgWidget.normalizeSetup(norm.setup) }) : Object.assign({}, norm);
        if (Array.isArray(out.formulas) && out.formulas.length === 0) delete out.formulas;
        const jsonStr = JSON.stringify(out, null, 2);
        const metaBlock = '\n  <metadata id="ds-svg-config">' + SmartSvgWidget._cdataWrapJson(jsonStr) + '</metadata>';
        return root.open + metaBlock + root.rest;
    }

    static buildExportSvg(widget, options) {
        if (!widget) return '';
        const opts = options || {};
        const raw = (widget.overrides && widget.overrides.svgCode) ? widget.overrides.svgCode : SmartSvgWidget.DEFAULT_SVG;
        const parsed = SmartSvgWidget.parsedForWidget(widget, raw);
        if (parsed.error) return '';
        const bp = SmartSvgWidget._cloneJson(parsed.blueprint);
        const ov = (widget.overrides && typeof widget.overrides === 'object') ? widget.overrides : {};

        if (opts.includeCurrentValues !== false) {
            bp.colors.forEach(function (col) {
                const k = 'svgCol_' + col.id;
                if (ov[k] !== undefined && ov[k] !== null && ov[k] !== '') {
                    col.default = String(ov[k]);
                }
            });
            bp.inputs.forEach(function (inp) {
                const k = 'svgIn_' + inp.id;
                if (ov[k] !== undefined && ov[k] !== null) {
                    inp.default = ov[k];
                }
                if (SmartSvgWidget._isAssetInputType(inp.type) && SmartSvgWidget._isPrivateAssetUrlForExport(inp.default)) {
                    inp.default = '';
                }
            });
        }
        if (opts.categories !== undefined) {
            bp.meta.categories = SmartSvgWidget.normalizeCategories(opts.categories);
        }
        if (typeof opts.name === 'string' && opts.name.trim()) {
            bp.meta.name = opts.name.trim();
        }
        if (typeof opts.author === 'string' && opts.author.trim()) {
            bp.meta.author = opts.author.trim();
        }
        if (typeof opts.description === 'string') {
            bp.meta.description = opts.description.trim();
        }
        if (Array.isArray(opts.tags)) {
            bp.meta.tags = opts.tags.map(function (t) { return String(t); });
        }
        if (opts.library && typeof opts.library === 'object') {
            bp.meta.library = SmartSvgWidget._cloneJson(opts.library);
        }
        return SmartSvgWidget.shareableSvg(parsed.cleanSvgMarkup, bp, opts.setupConfirmed);
    }

    static shareableSvg(markup, bp, setupConfirmed = false) {
        let clean;
        try { clean = SmartSvgWidget.normalizeBlueprint(SmartSvgWidget._cloneJson(bp)); }
        catch (e) { return ''; }
        const review = SmartSvgWidget.reviewSvgSave(markup, clean);
        if (review.issues.length || (setupConfirmed !== true && review.warnings.some(item => !item.placeholderOnly))) return '';
        const scrub = function (node) {
            if (!node || typeof node !== 'object') return;
            Object.keys(node).forEach(function (k) {
                if (/topic$|^(?:bindings|svgRepeaters|svgShared|svgSetup|overrides|urlTo|pageTo|items|savedItems)$|_bind_/i.test(k)) {
                    delete node[k];
                } else if (typeof node[k] === 'string' && SmartSvgWidget._isPrivateAssetUrlForExport(node[k])) {
                    node[k] = '';
                } else scrub(node[k]);
            });
            if (node.actionType === 'url' || node.actionType === 'page') node.actionType = 'none';
        };
        (clean.repeaters || []).forEach(function (r) {
            const ids = new Set(r.inputs.concat(r.colors).map(function (i) { return i.id; }));
            r.previewItems = r.previewItems.map(function (sample) {
                const out = {};
                Object.keys(sample || {}).forEach(function (k) { if (ids.has(k)) out[k] = sample[k]; });
                return out;
            });
        });
        const setup = clean.setup;
        delete clean.setup;
        scrub(clean);
        if (setup) clean.setup = setup;
        const safeMarkup = markup.replace(/(\b(?:xlink:)?href\s*=\s*)(["'])(.*?)\2/gi, function (match, attr, q, url) {
            return SmartSvgWidget._isPrivateAssetUrlForExport(url) ? '' : match;
        });
        return SmartSvgWidget.serializeSvgWithBlueprint(safeMarkup, clean, true);
    }

    static _fallbackStripUnsafeSvg(markup) {
        const src = String(markup || '').trim();
        if (!src || typeof DOMParser === 'undefined') return '';
        if (/<!\s*(DOCTYPE|ENTITY)\b/i.test(src)) return '';
        let doc = null;
        try {
            const parser = new DOMParser();
            doc = parser.parseFromString(src, 'image/svg+xml');
        } catch (_e) {
            return '';
        }
        if (!doc || !doc.documentElement || doc.querySelector('parsererror')) return '';
        if (String(doc.documentElement.localName || '').toLowerCase() !== 'svg') return '';

        const allowed = {
            svg: 1, g: 1, defs: 1, symbol: 1, use: 1, image: 1, title: 1, desc: 1,
            path: 1, rect: 1, circle: 1, ellipse: 1, line: 1, polyline: 1, polygon: 1,
            text: 1, tspan: 1, textpath: 1, lineargradient: 1, radialgradient: 1, stop: 1,
            clippath: 1, mask: 1, pattern: 1, filter: 1, fegaussianblur: 1, fedropshadow: 1,
            feoffset: 1, feblend: 1, fecolormatrix: 1, femerge: 1, femergenode: 1,
            fecomposite: 1, feflood: 1, femorphology: 1, feturbulence: 1, fedisplacementmap: 1,
            fecomponenttransfer: 1, fefuncr: 1, fefuncg: 1, fefuncb: 1, fefunca: 1,
            feconvolvematrix: 1, fediffuselighting: 1, fespecularlighting: 1,
            fedistantlight: 1, fepointlight: 1, fespotlight: 1, fetile: 1,
            animate: 1, animatetransform: 1, animatemotion: 1, mpath: 1, set: 1,
            style: 1, marker: 1, 'switch': 1, view: 1
        };
        const safeFragRe = /^#[A-Za-z0-9_:\-]+$/;
        const toRemove = [];
        const walk = function (node) {
            if (!node || node.nodeType !== 1) return;
            const tag = String(node.localName || node.nodeName || '').toLowerCase();
            if (!allowed[tag]) {
                toRemove.push(node);
                return;
            }
            if (tag === 'style') {
                node.textContent = SmartSvgWidget._sanitizeSvgCssText(node.textContent);
            }
            if (node.attributes) {
                const rmAttrs = [];
                for (let ai = 0; ai < node.attributes.length; ai++) {
                    const attr = node.attributes[ai];
                    const aName = String(attr.name || '').toLowerCase();
                    const aLocal = String(attr.localName || attr.name || '').toLowerCase();
                    const aVal = String(attr.value || '');
                    if (aLocal.indexOf('on') === 0) {
                        rmAttrs.push(attr.name);
                        continue;
                    }
                    if (aLocal === 'href' || aName === 'xlink:href') {
                        if (tag === 'image') {
                            const safeImg = SmartSvgWidget._sanitizeImageUrl(aVal);
                            if (safeImg) attr.value = safeImg;
                            else rmAttrs.push(attr.name);
                        } else if (!safeFragRe.test(aVal.trim())) {
                            rmAttrs.push(attr.name);
                        }
                        continue;
                    }
                    if (aLocal === 'style') {
                        attr.value = SmartSvgWidget._sanitizeSvgCssText(aVal);
                        continue;
                    }
                    if (/(javascript:|vbscript:|data\s*:\s*text\/html|data\s*:\s*image\/svg\+xml)/i.test(aVal)) {
                        rmAttrs.push(attr.name);
                        continue;
                    }
                    if (/(?:url|image-set|-webkit-image-set)\s*\(/i.test(aVal)) {
                        attr.value = SmartSvgWidget._sanitizeSvgCssText(aVal);
                    }
                }
                for (let ri = 0; ri < rmAttrs.length; ri++) {
                    node.removeAttribute(rmAttrs[ri]);
                }
            }
            const children = node.childNodes;
            for (let ci = 0; ci < children.length; ci++) {
                walk(children[ci]);
            }
        };
        walk(doc.documentElement);
        for (let r = 0; r < toRemove.length; r++) {
            if (toRemove[r].parentNode) toRemove[r].parentNode.removeChild(toRemove[r]);
        }
        try {
            return new XMLSerializer().serializeToString(doc.documentElement);
        } catch (_e2) {
            return '';
        }
    }

    /** Strips unsafe directives, CSS escapes, image-set, and external url() calls via fixed-point passes. */
    static _sanitizeSvgCssText(cssText) {
        let css = String(cssText || '');
        for (let pass = 0; pass < 10; pass++) {
            const prev = css;
            css = css.replace(/\/\*[\s\S]*?\*\//g, '');
            css = css.replace(/\\([0-9a-fA-F]{1,6})\s?/g, function (_m, hex) {
                const cp = parseInt(hex, 16);
                if (!isFinite(cp) || cp <= 0 || cp > 0x10FFFF) return '';
                if (typeof String.fromCodePoint === 'function') {
                    try { return String.fromCodePoint(cp); } catch (_e) { return ''; }
                }
                return cp < 65536 ? String.fromCharCode(cp) : '';
            });
            css = css.replace(/\\([^\r\n\f0-9a-fA-F])/g, '$1');
            css = css.replace(/@(?:import|charset|namespace|font-face|page|property)\b[^;{]*(?:\{[^}]*\}|;|$)/gi, '');
            css = css.replace(/expression\s*\([^)]*\)/gi, 'none');
            css = css.replace(/-moz-binding\s*:[^;]*(?:;|$)/gi, '');
            css = css.replace(/behavior\s*:[^;]*(?:;|$)/gi, '');
            css = css.replace(/(?:javascript|vbscript|data)\s*:/gi, 'blocked:');
            css = css.replace(/(?:-webkit-)?image-set\s*\([^)]*\)/gi, 'none');
            css = css.replace(/url\(([^)]*)\)/gi, function (_m, inner) {
                const cleaned = String(inner || '').trim().replace(/^['"]|['"]$/g, '').trim();
                if (/^#[A-Za-z0-9_:\-]+$/.test(cleaned)) return 'url(' + cleaned + ')';
                return 'none';
            });
            if (css === prev) break;
        }
        return css.replace(/\\/g, '');
    }

    /** Installs scoped DOMPurify hooks so <use href="#...">, SVG class, and sanitized inline style survive. */
    static _ensureSvgPurifyHook() {
        if (SmartSvgWidget._svgPurifyHookInstalled) return;
        if (typeof window === 'undefined' || !window.DOMPurify || typeof window.DOMPurify.addHook !== 'function') return;
        SmartSvgWidget._svgPurifyHookInstalled = true;
        const safeFragRe = /^#[a-zA-Z0-9_:\-.]+$/;
        window.DOMPurify.addHook('uponSanitizeAttribute', function (node, data) {
            if (!SmartSvgWidget._purifyActive || !data) return;
            const tag = node && node.nodeName ? String(node.nodeName).toLowerCase() : '';
            const attr = String(data.attrName || '').toLowerCase();
            if (tag === 'use' && (attr === 'href' || attr === 'xlink:href')) {
                const val = data.attrValue == null ? '' : String(data.attrValue).trim();
                if (safeFragRe.test(val)) {
                    data.attrValue = val;
                    data.forceKeepAttr = true;
                    data.keepAttr = true;
                } else {
                    data.attrValue = '';
                    data.keepAttr = false;
                    data.forceKeepAttr = false;
                }
                return;
            }
            if (tag === 'image' && (attr === 'href' || attr === 'xlink:href')) {
                const safeImg = SmartSvgWidget._sanitizeImageUrl(data.attrValue);
                if (safeImg) {
                    data.attrValue = safeImg;
                    data.forceKeepAttr = true;
                    data.keepAttr = true;
                } else {
                    data.attrValue = '';
                    data.keepAttr = false;
                    data.forceKeepAttr = false;
                }
                return;
            }
            if (attr === 'style') {
                data.attrValue = SmartSvgWidget._sanitizeSvgCssText(data.attrValue);
                data.forceKeepAttr = true;
                data.keepAttr = true;
                return;
            }
            if (attr === 'class') {
                data.forceKeepAttr = true;
                data.keepAttr = true;
            }
        });
        window.DOMPurify.addHook('afterSanitizeAttributes', function (node) {
            if (!SmartSvgWidget._purifyActive || !node || !node.nodeName) return;
            if (node.hasAttribute && node.hasAttribute('style')) {
                node.setAttribute('style', SmartSvgWidget._sanitizeSvgCssText(node.getAttribute('style')));
            }
            const tagName = String(node.nodeName).toLowerCase();
            if (tagName === 'image') {
                const iHref = node.getAttribute('href');
                if (iHref !== null && !SmartSvgWidget._sanitizeImageUrl(iHref)) {
                    node.removeAttribute('href');
                }
                const iXHref = node.getAttribute('xlink:href');
                if (iXHref !== null && !SmartSvgWidget._sanitizeImageUrl(iXHref)) {
                    node.removeAttribute('xlink:href');
                    if (typeof node.removeAttributeNS === 'function') {
                        node.removeAttributeNS('http://www.w3.org/1999/xlink', 'href');
                    }
                }
                return;
            }
            if (tagName !== 'use') return;
            const href = node.getAttribute('href');
            if (href !== null && !safeFragRe.test(String(href).trim())) {
                node.removeAttribute('href');
            }
            const xHref = node.getAttribute('xlink:href');
            if (xHref !== null && !safeFragRe.test(String(xHref).trim())) {
                node.removeAttribute('xlink:href');
                if (typeof node.removeAttributeNS === 'function') {
                    node.removeAttributeNS('http://www.w3.org/1999/xlink', 'href');
                }
            }
        });
    }

    static _sanitizeImageUrl(rawUrl) {
        if (rawUrl === undefined || rawUrl === null) return '';
        let s = String(rawUrl).replace(/[\u0000-\u001F\u007F]/g, '').trim();
        if (!s) return '';
        if (/^\/\//.test(s)) return '';
        if (/^(javascript|vbscript|data\s*:\s*text\/|data\s*:\s*application\/|data\s*:\s*image\/svg\+xml)/i.test(s)) return '';
        if (/^data:/i.test(s)) {
            if (/^data:image\/(?:png|jpeg|jpg|gif|webp|avif);base64,[A-Za-z0-9+/=\s]+$/i.test(s)) {
                return s.replace(/\s+/g, '');
            }
            return '';
        }
        if (/^(https?:|blob:)/i.test(s)) return s;
        if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(s)) return '';
        return s;
    }

    static _isAssetInputType(type) {
        return type === 'image' || type === 'audio' || type === 'video' || type === 'media' || type === 'file' || type === 'url';
    }

    static _isPrivateAssetUrlForExport(rawUrl) {
        const s = rawUrl == null ? '' : String(rawUrl).trim();
        if (!s) return false;
        if (/^blob:/i.test(s)) return true;
        if (/^data:/i.test(s)) return s.length > 2048;
        if (/^\/(?:api|local|hassio|media)\//i.test(s)) return true;
        if (/[?&](?:token|access_token|authSig|key)=/i.test(s)) return true;
        if (/^https?:\/\/(?:localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+|[a-z0-9-]+\.local)(?:[:/]|$)/i.test(s)) {
            return true;
        }
        return false;
    }

    static _isPrivateImageUrlForExport(rawUrl) {
        return SmartSvgWidget._isPrivateAssetUrlForExport(rawUrl);
    }

    static _resolveImageUrl(rawUrl, fallbackOpt) {
        const cleanPrimary = SmartSvgWidget._sanitizeImageUrl(rawUrl);
        const resolveRel = function (u) {
            if (!u) return '';
            if (/^(?:https?:|blob:|data:|\/)/i.test(u)) return u;
            return SmartSvgWidget._assetUrl(u);
        };
        let primary = resolveRel(cleanPrimary);
        let fallback = '';
        if (fallbackOpt !== 'none' && fallbackOpt !== false && fallbackOpt !== 'placeholder') {
            if (typeof fallbackOpt === 'string' && fallbackOpt.trim()) {
                fallback = resolveRel(SmartSvgWidget._sanitizeImageUrl(fallbackOpt));
            } else {
                fallback = resolveRel(SmartSvgWidget.DEFAULT_IMAGE_URL);
            }
        }
        if (!primary && fallback) {
            primary = fallback;
            fallback = '';
        }
        return { primary: primary, fallback: fallback };
    }

    static sanitizeSvgMarkup(cleanSvgMarkup) {
        const raw = String(cleanSvgMarkup || '').trim();
        if (!raw) return '';
        if (typeof window !== 'undefined' && window.DOMPurify && typeof window.DOMPurify.sanitize === 'function') {
            SmartSvgWidget._ensureSvgPurifyHook();
            SmartSvgWidget._purifyActive = true;
            try {
                return window.DOMPurify.sanitize(raw, {
                    USE_PROFILES: { svg: true, svgFilters: true },
                    ADD_TAGS: ['use', 'image'],
                    ADD_ATTR: ['href', 'xlink:href', 'dominant-baseline', 'vector-effect', 'preserveAspectRatio'],
                    FORBID_TAGS: ['script', 'foreignObject', 'iframe', 'object', 'embed'],
                    FORBID_ATTR: ['onload', 'onerror', 'onclick', 'onmouseover', 'onmouseenter', 'onmouseleave', 'onmousedown', 'onmouseup', 'onfocus', 'onblur', 'onanimationstart', 'onanimationend']
                });
            } finally {
                SmartSvgWidget._purifyActive = false;
            }
        }
        return SmartSvgWidget._fallbackStripUnsafeSvg(raw);
    }

    static _rewriteUrlRefs(str, prefix, idSet) {
        if (!str || str.indexOf('url(') === -1) return str;
        return str.replace(/url\(\s*(['"]?)#([^)'"\s]+)\1\s*\)/g, function (full, q, refId) {
            if (idSet[refId]) {
                return 'url(' + q + '#' + prefix + refId + q + ')';
            }
            return full;
        });
    }

    static _splitCssSelectors(selectorList) {
        const out = [];
        let cur = '';
        let parenDepth = 0;
        let bracketDepth = 0;
        let inQuote = '';
        let escaped = false;
        const src = String(selectorList || '');
        for (let i = 0; i < src.length; i++) {
            const ch = src.charAt(i);
            if (inQuote) {
                cur += ch;
                if (escaped) escaped = false;
                else if (ch === '\\') escaped = true;
                else if (ch === inQuote) inQuote = '';
                continue;
            }
            if (ch === '"' || ch === "'") {
                inQuote = ch;
                cur += ch;
            } else if (ch === '(') {
                parenDepth += 1;
                cur += ch;
            } else if (ch === ')') {
                if (parenDepth > 0) parenDepth -= 1;
                cur += ch;
            } else if (ch === '[') {
                bracketDepth += 1;
                cur += ch;
            } else if (ch === ']') {
                if (bracketDepth > 0) bracketDepth -= 1;
                cur += ch;
            } else if (ch === ',' && parenDepth === 0 && bracketDepth === 0) {
                out.push(cur);
                cur = '';
            } else {
                cur += ch;
            }
        }
        if (cur) out.push(cur);
        return out;
    }

    static _rewriteAnimationNames(declBody, kfMap) {
        return String(declBody || '').replace(/((?:-webkit-)?animation(?:-name)?\s*:\s*)([^;}]+)/gi, function (m, propPrefix, val) {
            let nextVal = val;
            for (const origKf in kfMap) {
                if (!Object.prototype.hasOwnProperty.call(kfMap, origKf)) continue;
                const esc = origKf.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                const re = new RegExp('(^|[\\s,])' + esc + '(?=$|[\\s,])', 'g');
                nextVal = nextVal.replace(re, '$1' + kfMap[origKf]);
            }
            return propPrefix + nextVal;
        });
    }

    static _processCssBlocks(css, scopeSelector, prefix, idSet, kfMap) {
        let out = '';
        let i = 0;
        const len = css.length;

        while (i < len) {
            let openIdx = -1;
            let inQuote = '';
            let escaped = false;
            for (let j = i; j < len; j++) {
                const ch = css.charAt(j);
                if (inQuote) {
                    if (escaped) escaped = false;
                    else if (ch === '\\') escaped = true;
                    else if (ch === inQuote) inQuote = '';
                    continue;
                }
                if (ch === '"' || ch === "'") {
                    inQuote = ch;
                } else if (ch === '{') {
                    openIdx = j;
                    break;
                }
            }

            if (openIdx === -1) {
                break;
            }

            let header = css.slice(i, openIdx).trim();
            let depth = 0;
            let closeIdx = -1;
            inQuote = '';
            escaped = false;
            for (let k = openIdx; k < len; k++) {
                const ch = css.charAt(k);
                if (inQuote) {
                    if (escaped) escaped = false;
                    else if (ch === '\\') escaped = true;
                    else if (ch === inQuote) inQuote = '';
                    continue;
                }
                if (ch === '"' || ch === "'") {
                    inQuote = ch;
                } else if (ch === '{') {
                    depth += 1;
                } else if (ch === '}') {
                    depth -= 1;
                    if (depth === 0) {
                        closeIdx = k;
                        break;
                    }
                }
            }

            if (closeIdx === -1) {
                break;
            }

            // Discard any dangling statement before a semicolon (e.g. "@x; body")
            let lastSemi = -1;
            inQuote = '';
            escaped = false;
            for (let h = 0; h < header.length; h++) {
                const ch = header.charAt(h);
                if (inQuote) {
                    if (escaped) escaped = false;
                    else if (ch === '\\') escaped = true;
                    else if (ch === inQuote) inQuote = '';
                    continue;
                }
                if (ch === '"' || ch === "'") inQuote = ch;
                else if (ch === ';') lastSemi = h;
            }
            if (lastSemi !== -1) {
                header = header.slice(lastSemi + 1).trim();
            }

            const body = css.slice(openIdx + 1, closeIdx);
            if (!header) {
                i = closeIdx + 1;
                continue;
            }

            if (header.charAt(0) === '@') {
                const kfMatch = header.match(/^(@(?:-webkit-)?keyframes\s+)([a-zA-Z0-9_-]+)/i);
                if (kfMatch) {
                    const nextName = kfMap[kfMatch[2]] || (prefix + kfMatch[2]);
                    out += kfMatch[1] + nextName + ' {' + SmartSvgWidget._rewriteUrlRefs(body, prefix, idSet) + '}\n';
                } else if (/^@(media|supports|container|layer)\b/i.test(header)) {
                    out += header + ' {\n' + SmartSvgWidget._processCssBlocks(body, scopeSelector, prefix, idSet, kfMap) + '}\n';
                }
            } else {
                const parts = SmartSvgWidget._splitCssSelectors(header);
                const scopedParts = [];
                for (let pi = 0; pi < parts.length; pi++) {
                    let sel = parts[pi].trim();
                    if (!sel) continue;
                    sel = sel.replace(/#([a-zA-Z_-][a-zA-Z0-9_-]*)/g, function (m, idName) {
                        return Object.prototype.hasOwnProperty.call(idSet, idName) ? ('#' + prefix + idName) : m;
                    });
                    if (/^svg(?=$|[\s.:#\[,>+~])/i.test(sel)) {
                        scopedParts.push(sel.replace(/^svg/i, 'svg' + scopeSelector));
                    } else if (/^(:root|html|body)(?=$|[\s.:#\[,>+~])/i.test(sel)) {
                        scopedParts.push(sel.replace(/^(:root|html|body)/i, scopeSelector));
                    } else {
                        scopedParts.push(scopeSelector + ' ' + sel);
                    }
                }
                if (scopedParts.length > 0) {
                    const cleanBody = SmartSvgWidget._rewriteAnimationNames(
                        SmartSvgWidget._rewriteUrlRefs(body, prefix, idSet),
                        kfMap
                    );
                    out += scopedParts.join(', ') + ' {' + cleanBody + '}\n';
                }
            }
            i = closeIdx + 1;
        }
        return out;
    }

    static _rewriteAndScopeSvgStyle(cssText, scopeSelector, prefix, idSet, outKfMap) {
        const rawCss = String(cssText || '');
        if (!rawCss.trim()) return '';

        const css = SmartSvgWidget._sanitizeSvgCssText(rawCss);

        const kfMap = {};
        const kfScanRe = /@(?:-webkit-)?keyframes\s+([a-zA-Z0-9_-]+)/gi;
        let kfMatch;
        while ((kfMatch = kfScanRe.exec(css)) !== null) {
            const kfName = kfMatch[1];
            if (kfName) {
                kfMap[kfName] = prefix + kfName;
                if (outKfMap) outKfMap[kfName] = prefix + kfName;
            }
        }

        return SmartSvgWidget._processCssBlocks(css, scopeSelector, prefix, idSet || {}, kfMap);
    }

    static _normalizeRootSvgElement(svgEl, preserveOverflow = false) {
        if (!svgEl || !svgEl.getAttribute) return;
        if (!svgEl.getAttribute('viewBox')) {
            const parseAbsLen = (raw) => {
                const s = String(raw || '').trim();
                const m = s.match(/^([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s*(px|pt)?$/i);
                if (!m) return NaN;
                const val = parseFloat(m[1]);
                if (!isFinite(val) || val <= 0) return NaN;
                return String(m[2] || '').toLowerCase() === 'pt' ? (val * 96 / 72) : val;
            };
            const wNum = parseAbsLen(svgEl.getAttribute('width'));
            const hNum = parseAbsLen(svgEl.getAttribute('height'));
            if (isFinite(wNum) && isFinite(hNum) && wNum > 0 && hNum > 0) {
                svgEl.setAttribute('viewBox', '0 0 ' + wNum + ' ' + hNum);
            }
        }
        svgEl.removeAttribute('width');
        svgEl.removeAttribute('height');

        if (svgEl.style && svgEl.hasAttribute('style')) {
            const propsToStrip = [
                'width', 'height', 'min-width', 'max-width',
                'min-height', 'max-height', 'vertical-align',
                'overflow', 'display', 'position'
            ];
            for (let i = 0; i < propsToStrip.length; i++) {
                if (preserveOverflow && propsToStrip[i] === 'overflow') continue;
                svgEl.style.removeProperty(propsToStrip[i]);
            }
            if (!String(svgEl.getAttribute('style') || '').trim()) {
                svgEl.removeAttribute('style');
            }
        }
    }

    static sanitizeAndNamespaceSvg(cleanSvgMarkup, instancePrefix) {
        const safeMarkup = SmartSvgWidget.sanitizeSvgMarkup(cleanSvgMarkup);
        if (!safeMarkup) return { svgEl: null, idMap: {} };

        const parser = new DOMParser();
        let doc = parser.parseFromString(safeMarkup, 'image/svg+xml');
        let svgEl = doc && doc.documentElement ? doc.documentElement : null;

        if (!svgEl || svgEl.nodeName.toLowerCase() !== 'svg' || svgEl.getElementsByTagName('parsererror').length > 0) {
            const htmlDoc = parser.parseFromString(safeMarkup, 'text/html');
            svgEl = htmlDoc && htmlDoc.body ? htmlDoc.body.querySelector('svg') : null;
        }
        if (!svgEl) return { svgEl: null, idMap: {} };

        const imported = document.importNode(svgEl, true);
        const prefix = String(instancePrefix || 'ds-svg-');
        imported.setAttribute('data-ds-svg-scope', prefix);
        const idMap = Object.create(null);
        const idSet = Object.create(null);

        const allWithId = imported.querySelectorAll('[id]');
        for (let i = 0; i < allWithId.length; i++) {
            const node = allWithId[i];
            const origId = node.getAttribute('id');
            if (!origId) continue;
            idSet[origId] = true;
            idMap[origId] = node;
            node.setAttribute('data-ds-orig-id', origId);
            node.setAttribute('id', prefix + origId);
        }

        const scopeAttr = '[data-ds-svg-scope="' + prefix + '"]';
        const styleEls = imported.querySelectorAll('style');
        const allKfMap = {};
        for (let si = 0; si < styleEls.length; si++) {
            const st = styleEls[si];
            st.textContent = SmartSvgWidget._rewriteAndScopeSvgStyle(st.textContent || '', scopeAttr, prefix, idSet, allKfMap);
        }
        const hasKfRewrites = Object.keys(allKfMap).length > 0;

        const urlAttrs = ['fill', 'stroke', 'clip-path', 'mask', 'filter', 'marker-start', 'marker-mid', 'marker-end', 'style'];
        const allNodes = imported.querySelectorAll('*');
        for (let j = 0; j < allNodes.length; j++) {
            const el = allNodes[j];
            if (el.localName === 'rect' && el.style && !el.hasAttribute('ry') && !el.style.getPropertyValue('ry')) {
                const rx = el.style.getPropertyValue('rx');
                const match = /var\(\s*(--ds-(?:inset|button|panel)-radius)\b/.exec(rx);
                if (match) el.style.setProperty('ry', rx.replace(match[1], match[1] + '-y'));
            }
            for (let a = 0; a < urlAttrs.length; a++) {
                const attrName = urlAttrs[a];
                let val = el.getAttribute(attrName);
                if (!val) continue;
                if (val.indexOf('url(') !== -1) {
                    val = SmartSvgWidget._rewriteUrlRefs(val, prefix, idSet);
                    el.setAttribute(attrName, val);
                }
                if (attrName === 'style' && hasKfRewrites && /animation/i.test(val)) {
                    el.setAttribute('style', SmartSvgWidget._rewriteAnimationNames(val, allKfMap));
                }
            }
            const tagLower = el.nodeName ? String(el.nodeName).toLowerCase() : '';
            const hrefVal = el.getAttribute('href');
            if (hrefVal && hrefVal.charAt(0) === '#') {
                const refId = hrefVal.slice(1);
                if (idSet[refId]) {
                    const nsRef = '#' + prefix + refId;
                    el.setAttribute('href', nsRef);
                    if (tagLower === 'use' && typeof el.setAttributeNS === 'function') {
                        el.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', nsRef);
                    }
                }
            }
            const xHrefVal = el.getAttribute('xlink:href');
            if (xHrefVal && xHrefVal.charAt(0) === '#') {
                const xRefId = xHrefVal.slice(1);
                if (idSet[xRefId]) {
                    const nsXRef = '#' + prefix + xRefId;
                    el.setAttribute('xlink:href', nsXRef);
                    if (typeof el.setAttributeNS === 'function') {
                        el.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', nsXRef);
                    }
                    if (tagLower === 'use' && !el.getAttribute('href')) {
                        el.setAttribute('href', nsXRef);
                    }
                }
            }
        }

        SmartSvgWidget._normalizeRootSvgElement(imported);

        const stampPaths = function (parent, prefixPath) {
            const kids = parent.children || [];
            let idx = 0;
            for (let i = 0; i < kids.length; i++) {
                const ch = kids[i];
                const tag = ch.nodeName ? ch.nodeName.toLowerCase() : '';
                if (tag === 'metadata') continue;
                const p = prefixPath ? (prefixPath + '.' + idx) : String(idx);
                ch.setAttribute('data-ds-src-path', p);
                stampPaths(ch, p);
                idx += 1;
            }
        };
        stampPaths(imported, '');

        return { svgEl: imported, idMap: idMap };
    }

    static _assetUrl(relPath) {
        if (typeof WidgetScriptLoader !== 'undefined' && typeof WidgetScriptLoader.authenticatedAssetUrl === 'function') {
            return WidgetScriptLoader.authenticatedAssetUrl(relPath);
        }
        return relPath;
    }

    static loadPresetManifest() {
        if (SmartSvgWidget._presetManifest) return Promise.resolve(SmartSvgWidget._presetManifest);
        if (SmartSvgWidget._presetManifestPromise) return SmartSvgWidget._presetManifestPromise;
        const url = SmartSvgWidget._assetUrl('widgets/presets/smartsvg/presets-manifest.json');
        SmartSvgWidget._presetManifestPromise = fetch(url, { cache: 'no-cache' })
            .then(function (res) {
                if (!res.ok) throw new Error('HTTP ' + res.status);
                return res.json();
            })
            .then(function (list) {
                SmartSvgWidget._presetManifest = Array.isArray(list) ? list : [];
                if (typeof Editor !== 'undefined' && Editor.currentId && typeof Dashboard !== 'undefined' && Dashboard.widgets) {
                    const active = Dashboard.widgets[Editor.currentId];
                    if (active && active instanceof SmartSvgWidget && !SmartSvgWidget._manifestNotifiedEditor) {
                        SmartSvgWidget._manifestNotifiedEditor = true;
                        Editor.loadWidget(active.id);
                    }
                }
                return SmartSvgWidget._presetManifest;
            })
            .catch(function (err) {
                delete SmartSvgWidget._presetManifestPromise;
                console.warn('[SmartSvgWidget] Failed to load preset manifest:', err);
                return [];
            });
        return SmartSvgWidget._presetManifestPromise;
    }

    static fetchPresetSvg(file) {
        if (!file) return Promise.resolve('');
        if (!SmartSvgWidget._presetSvgCache) SmartSvgWidget._presetSvgCache = {};
        if (SmartSvgWidget._presetSvgCache[file]) return Promise.resolve(SmartSvgWidget._presetSvgCache[file]);
        // A preset is editable widget source. Revalidate it once per session
        // even on hosts that give SVG images a long cache lifetime.
        const url = SmartSvgWidget._assetUrl('widgets/presets/smartsvg/' + file);
        if (!SmartSvgWidget._presetRequests) SmartSvgWidget._presetRequests = new Map();
        const pending = SmartSvgWidget._presetRequests.get(file);
        if (pending) return pending;
        const request = fetch(url, { cache: 'no-cache' })
            .then(function (res) {
                if (!res.ok) throw new Error('HTTP ' + res.status);
                return res.text();
            })
            .then(function (svgText) {
                SmartSvgWidget._presetSvgCache[file] = svgText;
                return svgText;
            }).finally(function () { SmartSvgWidget._presetRequests.delete(file); });
        SmartSvgWidget._presetRequests.set(file, request);
        return request;
    }

    static fetchDefaultSvg() {
        return SmartSvgWidget.fetchPresetSvg(SmartSvgWidget.DEFAULT_PRESET_FILE);
    }

    static resolveRawSvgForConfig(cfg) {
        if (cfg && cfg.svgCode && typeof cfg.svgCode === 'string' && cfg.svgCode.trim()) {
            return cfg.svgCode;
        }
        if (cfg && cfg.svgPreset === '') return SmartSvgWidget.BLANK_SVG;
        const presetId = (cfg && cfg.svgPreset) ? String(cfg.svgPreset) : SmartSvgWidget.DEFAULT_PRESET_ID;
        const file = presetId.indexOf('.svg') !== -1 ? presetId : (presetId + '.svg');
        if (SmartSvgWidget._presetSvgCache && SmartSvgWidget._presetSvgCache[file]) {
            return SmartSvgWidget._presetSvgCache[file];
        }
        return SmartSvgWidget.DEFAULT_SVG;
    }

    static compareAppVersions(a, b) {
        const pa = String(a || '').replace(/^[^0-9]*/, '').split('.');
        const pb = String(b || '').replace(/^[^0-9]*/, '').split('.');
        const len = Math.max(pa.length, pb.length);
        for (let i = 0; i < len; i++) {
            const na = parseInt(pa[i], 10);
            const nb = parseInt(pb[i], 10);
            const va = isFinite(na) ? na : 0;
            const vb = isFinite(nb) ? nb : 0;
            if (va < vb) return -1;
            if (va > vb) return 1;
        }
        return 0;
    }

    static _isInputValueCompatible(val, newInp) {
        if (!newInp) return { ok: true };
        const type = newInp.type || 'text';
        if (type === 'number') {
            if (val === '' || val === null || val === undefined || typeof val === 'boolean') {
                return { ok: false, reason: 'Not a valid number' };
            }
            const num = Number(val);
            if (!isFinite(num)) return { ok: false, reason: 'Not a valid number' };
            if (typeof newInp.min === 'number' && isFinite(newInp.min) && num < newInp.min) {
                return { ok: false, reason: 'Below new minimum (' + newInp.min + ')' };
            }
            if (typeof newInp.max === 'number' && isFinite(newInp.max) && num > newInp.max) {
                return { ok: false, reason: 'Above new maximum (' + newInp.max + ')' };
            }
            return { ok: true };
        }
        if (type === 'boolean') {
            if (typeof val === 'boolean') return { ok: true };
            const s = String(val == null ? '' : val).trim().toLowerCase();
            if (s === 'true' || s === 'false' || s === '0' || s === '1') return { ok: true };
            return { ok: false, reason: 'Expected true or false' };
        }
        if (type === 'select') {
            const opts = Array.isArray(newInp.options) ? newInp.options : [];
            const valStr = String(val == null ? '' : val);
            for (let i = 0; i < opts.length; i++) {
                const o = opts[i];
                if (o && String(o.value) === valStr) return { ok: true };
            }
            return { ok: false, reason: 'Option "' + valStr + '" no longer exists' };
        }
        if (type === 'color') {
            if (typeof val === 'string' && val.trim() !== '') return { ok: true };
            return { ok: false, reason: 'Not a valid color' };
        }
        if (typeof val === 'string' || typeof val === 'number') return { ok: true };
        return { ok: false, reason: 'Expected text value' };
    }

    static _areBindingTypesCompatible(oldType, newType) {
        if (!oldType || oldType === newType) return true;
        if (oldType === 'text' && newType === 'select') return true;
        if (oldType === 'select' && newType === 'text') return true;
        if (oldType === 'number' && newType === 'text') return true;
        if (oldType === 'color' && newType === 'text') return true;
        return false;
    }

    static analyzeSvgUpgrade(widget, oldBp, newBp) {
        const hasOwn = function (obj, k) {
            return Boolean(obj) && Object.prototype.hasOwnProperty.call(obj, k);
        };
        const toMap = function (arr) {
            const map = {};
            if (Array.isArray(arr)) {
                for (let i = 0; i < arr.length; i++) {
                    const item = arr[i];
                    if (item && item.id) map[item.id] = item;
                }
            }
            return map;
        };
        const toSliderMap = function (bp) {
            const map = {};
            const list = (bp && Array.isArray(bp.behaviors)) ? bp.behaviors : [];
            for (let i = 0; i < list.length; i++) {
                const b = list[i];
                if (b && b.type === 'slider' && b.input) map[b.input] = b;
            }
            return map;
        };
        const fmtVal = function (v) {
            if (v === undefined) return '(default)';
            if (v === null) return '(empty)';
            if (typeof v === 'boolean') return v ? 'On' : 'Off';
            if (typeof v === 'number') return String(v);
            const s = String(v);
            if (!s) return '(empty)';
            return s.length > 32 ? (s.slice(0, 29) + '...') : s;
        };
        const valuesEqual = function (a, b) {
            try { return JSON.stringify(a) === JSON.stringify(b); } catch (_e) { return a === b; }
        };
        const stripBindModifier = function (k) {
            return String(k || '').replace(/_bind_[A-Za-z0-9]+$/, '');
        };
        const extractPrefixedId = function (baseKey, prefix) {
            if (baseKey.indexOf(prefix) !== 0) return '';
            const rest = baseKey.slice(prefix.length);
            const lastUs = rest.lastIndexOf('_');
            if (lastUs <= 0) return '';
            return rest.slice(0, lastUs);
        };
        const describeBind = function (bindVal) {
            if (typeof bindVal === 'string') return bindVal.length > 36 ? (bindVal.slice(0, 33) + '...') : bindVal;
            if (bindVal && typeof bindVal === 'object' && bindVal.topic) {
                const t = String(bindVal.topic);
                return t.length > 36 ? (t.slice(0, 33) + '...') : t;
            }
            return 'Bound topic';
        };

        const ov = (widget && widget.overrides && typeof widget.overrides === 'object') ? widget.overrides : {};
        const bindings = (widget && widget.bindings && typeof widget.bindings === 'object') ? widget.bindings : {};
        const oldInputs = toMap(oldBp && oldBp.inputs);
        const newInputs = toMap(newBp && newBp.inputs);
        const oldColors = toMap(oldBp && oldBp.colors);
        const newColors = toMap(newBp && newBp.colors);
        const oldActions = toMap(oldBp && oldBp.actions);
        const newActions = toMap(newBp && newBp.actions);
        const oldSliders = toSliderMap(oldBp);
        const newSliders = toSliderMap(newBp);
        const newFormulas = toMap(newBp && newBp.formulas);
        const oldRepeaters = toMap(oldBp && oldBp.repeaters);
        const newRepeaters = toMap(newBp && newBp.repeaters);

        const rows = [];
        const incompatibleInputIds = {};
        const incompatibleBindingInputIds = {};

        // Inputs
        const inputIds = {};
        const ovKeys = Object.keys(ov);
        const bindKeys = Object.keys(bindings);
        for (let i = 0; i < ovKeys.length; i++) {
            const k = ovKeys[i];
            if (/^svg(In|Col|Act|Sl)_dsr[a-z0-9]+_/.test(k)) continue;
            const bk = stripBindModifier(k);
            if (bk.indexOf('svgIn_') === 0) inputIds[bk.slice(6)] = true;
        }
        for (let i = 0; i < bindKeys.length; i++) {
            const k = bindKeys[i];
            if (/^svg(In|Col|Act|Sl)_dsr[a-z0-9]+_/.test(k)) continue;
            const bk = stripBindModifier(k);
            if (bk.indexOf('svgIn_') === 0) inputIds[bk.slice(6)] = true;
        }

        const seenInputIds = Object.keys(inputIds);
        for (let i = 0; i < seenInputIds.length; i++) {
            const id = seenInputIds[i];
            const oldInp = oldInputs[id] || null;
            const newInp = newInputs[id] || null;
            const ovKey = 'svgIn_' + id;
            const hasOv = hasOwn(ov, ovKey);
            const hasBind = Boolean(bindings[ovKey]);
            const label = (newInp && newInp.label) || (oldInp && oldInp.label) || id;
            const configured = hasBind ? ('Topic: ' + describeBind(bindings[ovKey])) : fmtVal(ov[ovKey]);

            if (!newInp) {
                if (hasBind || hasOv) {
                    const detail = newFormulas[id]
                        ? 'Replaced by internal formula (removed from save file)'
                        : 'Setting removed in new version (removed from save file)';
                    rows.push({ kind: 'Input', id: id, label: label, configured: configured, status: 'removed', detail: detail });
                }
                continue;
            }

            const isCustomized = hasBind || !oldInp || (hasOv && !valuesEqual(ov[ovKey], oldInp.default));
            const typeCompat = !oldInp || SmartSvgWidget._areBindingTypesCompatible(oldInp.type, newInp.type);

            if (hasBind && !typeCompat) {
                incompatibleBindingInputIds[id] = true;
                incompatibleInputIds[id] = true;
                rows.push({
                    kind: 'Input',
                    id: id,
                    label: label,
                    configured: configured,
                    status: 'reset',
                    detail: 'Type changed (' + oldInp.type + ' -> ' + newInp.type + '). Topic binding cleared and reset to ' + fmtVal(newInp.default)
                });
            } else if (hasOv && !hasBind) {
                const valCheck = SmartSvgWidget._isInputValueCompatible(ov[ovKey], newInp);
                if (!typeCompat || !valCheck.ok) {
                    incompatibleInputIds[id] = true;
                    const reason = !typeCompat
                        ? ('Type changed (' + oldInp.type + ' -> ' + newInp.type + ')')
                        : valCheck.reason;
                    rows.push({
                        kind: 'Input',
                        id: id,
                        label: label,
                        configured: configured,
                        status: 'reset',
                        detail: reason + ', reset to ' + fmtVal(newInp.default)
                    });
                } else if (isCustomized) {
                    rows.push({ kind: 'Input', id: id, label: label, configured: configured, status: 'kept', detail: 'Custom value kept' });
                }
            } else if (hasBind) {
                if (hasOv) {
                    const valCheck = SmartSvgWidget._isInputValueCompatible(ov[ovKey], newInp);
                    if (!valCheck.ok) incompatibleInputIds[id] = true;
                }
                rows.push({ kind: 'Input', id: id, label: label, configured: configured, status: 'kept', detail: 'Topic binding kept' });
            }
        }

        // Colors
        const colorIds = {};
        for (let i = 0; i < ovKeys.length; i++) {
            const k = ovKeys[i];
            if (/^svg(In|Col|Act|Sl)_dsr[a-z0-9]+_/.test(k)) continue;
            const bk = stripBindModifier(k);
            if (bk.indexOf('svgCol_') === 0) colorIds[bk.slice(7)] = true;
        }
        for (let i = 0; i < bindKeys.length; i++) {
            const k = bindKeys[i];
            if (/^svg(In|Col|Act|Sl)_dsr[a-z0-9]+_/.test(k)) continue;
            const bk = stripBindModifier(k);
            if (bk.indexOf('svgCol_') === 0) colorIds[bk.slice(7)] = true;
        }
        const seenColorIds = Object.keys(colorIds);
        for (let i = 0; i < seenColorIds.length; i++) {
            const id = seenColorIds[i];
            const oldCol = oldColors[id] || null;
            const newCol = newColors[id] || null;
            const ovKey = 'svgCol_' + id;
            const hasOv = hasOwn(ov, ovKey);
            const hasBind = Boolean(bindings[ovKey]);
            const label = (newCol && newCol.label) || (oldCol && oldCol.label) || id;
            const configured = hasBind ? ('Topic: ' + describeBind(bindings[ovKey])) : fmtVal(ov[ovKey]);
            if (!newCol) {
                if (hasBind || hasOv) {
                    rows.push({ kind: 'Color', id: id, label: label, configured: configured, status: 'removed', detail: 'Color removed in new version (removed from save file)' });
                }
            } else if (hasBind || (hasOv && (!oldCol || ov[ovKey] !== oldCol.default))) {
                rows.push({ kind: 'Color', id: id, label: label, configured: configured, status: 'kept', detail: hasBind ? 'Color topic binding kept' : 'Custom color kept' });
            }
        }

        // Actions & Sliders grouped by ID
        const inspectPrefixedGroup = function (prefix, kind, oldMap, newMap) {
            const groups = {};
            const addFrom = function (source, isBind) {
                const keys = Object.keys(source);
                for (let i = 0; i < keys.length; i++) {
                    const k = keys[i];
                    if (/^svg(In|Col|Act|Sl)_dsr[a-z0-9]+_/.test(k)) continue;
                    const bk = stripBindModifier(k);
                    const id = extractPrefixedId(bk, prefix);
                    if (!id) continue;
                    if (!groups[id]) groups[id] = { hasBind: false, hasOv: false, sampleBind: null };
                    if (isBind && source[k]) {
                        groups[id].hasBind = true;
                        if (!groups[id].sampleBind) groups[id].sampleBind = source[k];
                    } else if (!isBind) {
                        groups[id].hasOv = true;
                    }
                }
            };
            addFrom(ov, false);
            addFrom(bindings, true);
            const ids = Object.keys(groups);
            for (let i = 0; i < ids.length; i++) {
                const id = ids[i];
                const g = groups[id];
                const oldItem = oldMap[id] || null;
                const newItem = newMap[id] || null;
                const label = (newItem && newItem.label) || (oldItem && oldItem.label) || id;
                const configured = g.hasBind ? ('Topic: ' + describeBind(g.sampleBind)) : 'Custom settings';
                if (!newItem) {
                    rows.push({ kind: kind, id: id, label: label, configured: configured, status: 'removed', detail: 'Removed from save file' });
                } else if (g.hasBind || g.hasOv) {
                    rows.push({ kind: kind, id: id, label: label, configured: configured, status: 'kept', detail: g.hasBind ? (kind + ' topic binding kept') : (kind + ' settings kept') });
                }
            }
        };
        inspectPrefixedGroup('svgAct_', 'Action', oldActions, newActions);
        inspectPrefixedGroup('svgSl_', 'Slider', oldSliders, newSliders);

        // Repeaters
        let repeatersChanged = false;
        const oldRepIds = Object.keys(oldRepeaters);
        for (let i = 0; i < oldRepIds.length; i++) {
            const id = oldRepIds[i];
            const oldRep = oldRepeaters[id];
            const newRep = newRepeaters[id];
            if (!newRep) {
                repeatersChanged = true;
                rows.push({ kind: 'Repeater', id: id, label: (oldRep && oldRep.section) || id, configured: 'Repeating list', status: 'removed', detail: 'List removed in new version (removed from save file)' });
            } else {
                const oldFields = Object.keys(toMap(oldRep.inputs)).sort().join(',');
                const newFields = Object.keys(toMap(newRep.inputs)).sort().join(',');
                if (oldFields !== newFields) repeatersChanged = true;
            }
        }
        const newRepIds = Object.keys(newRepeaters);
        for (let i = 0; i < newRepIds.length; i++) {
            if (!oldRepeaters[newRepIds[i]]) repeatersChanged = true;
        }

        // New settings added
        const newSettings = [];
        const addNewFrom = function (arr, oldMap, kind) {
            if (!Array.isArray(arr)) return;
            for (let i = 0; i < arr.length; i++) {
                const it = arr[i];
                if (it && it.id && !oldMap[it.id]) {
                    newSettings.push({ kind: kind, id: it.id, label: it.label || it.id, type: it.type || '' });
                }
            }
        };
        addNewFrom(newBp && newBp.inputs, oldInputs, 'Input');
        addNewFrom(newBp && newBp.colors, oldColors, 'Color');
        addNewFrom(newBp && newBp.actions, oldActions, 'Action');

        const statusOrder = { removed: 0, reset: 1, kept: 2 };
        rows.sort(function (a, b) {
            const oa = hasOwn(statusOrder, a.status) ? statusOrder[a.status] : 9;
            const ob = hasOwn(statusOrder, b.status) ? statusOrder[b.status] : 9;
            if (oa !== ob) return oa - ob;
            return String(a.label || '').localeCompare(String(b.label || ''));
        });

        let keptCount = 0;
        let resetCount = 0;
        let removedCount = 0;
        for (let i = 0; i < rows.length; i++) {
            if (rows[i].status === 'kept') keptCount += 1;
            else if (rows[i].status === 'reset') resetCount += 1;
            else if (rows[i].status === 'removed') removedCount += 1;
        }

        const oldSetupSig = JSON.stringify({
            topics: (oldBp && oldBp.setup && oldBp.setup.topics) ? oldBp.setup.topics : null,
            code: (oldBp && oldBp.setup && oldBp.setup.code) ? oldBp.setup.code : null
        });
        const newSetupSig = JSON.stringify({
            topics: (newBp && newBp.setup && newBp.setup.topics) ? newBp.setup.topics : null,
            code: (newBp && newBp.setup && newBp.setup.code) ? newBp.setup.code : null
        });
        const setupChanged = oldSetupSig !== newSetupSig;
        const minAppVersion = (newBp && newBp.meta && newBp.meta.minAppVersion) ? String(newBp.meta.minAppVersion) : '';
        const curAppVer = (typeof window !== 'undefined' && window.DASHBOARD_VERSION) ? String(window.DASHBOARD_VERSION) : '';
        const appVersionBlocked = Boolean(minAppVersion && curAppVer && SmartSvgWidget.compareAppVersions(curAppVer, minAppVersion) < 0);

        return {
            rows: rows,
            newSettings: newSettings,
            counts: { kept: keptCount, reset: resetCount, removed: removedCount, added: newSettings.length },
            incompatibleInputIds: incompatibleInputIds,
            incompatibleBindingInputIds: incompatibleBindingInputIds,
            setupChanged: setupChanged,
            repeatersChanged: repeatersChanged,
            minAppVersion: minAppVersion,
            appVersionBlocked: appVersionBlocked
        };
    }

    static async applySvgToWidget(widget, svgText, options) {
        if (!widget) return false;
        if (!svgText || !String(svgText).trim()) svgText = SmartSvgWidget.BLANK_SVG;
        const opts = options || {};
        const preserveBindings = opts.preserveBindings === true;
        const prev = (widget.overrides && typeof widget.overrides === 'object') ? widget.overrides : {};
        const parsed = SmartSvgWidget.parseSvgBlueprint(svgText);
        const bp = parsed.blueprint;

        const issue = SmartSvgWidget.reviewSvgSave(parsed.cleanSvgMarkup, bp).issues[0];
        const problem = parsed.error || (issue && issue.text);
        if (problem) {
            if (typeof CustomDialog !== 'undefined') CustomDialog.alert(problem + (issue && issue.kind === 'missing-prefix'
                ? ' Import the file inside SmartSVG Studio to repair it in Docs before applying it.' : ''), 'Invalid SmartSVG');
            return false;
        }
        const validInputs = {};
        const validColors = {};
        const validActions = {};
        const validSliders = {};
        if (bp && Array.isArray(bp.inputs)) {
            for (let i = 0; i < bp.inputs.length; i++) {
                if (bp.inputs[i] && bp.inputs[i].id) validInputs[bp.inputs[i].id] = true;
            }
        }
        if (bp && Array.isArray(bp.colors)) {
            for (let c = 0; c < bp.colors.length; c++) {
                if (bp.colors[c] && bp.colors[c].id) validColors[bp.colors[c].id] = true;
            }
        }
        if (bp && Array.isArray(bp.actions)) {
            for (let a = 0; a < bp.actions.length; a++) {
                if (bp.actions[a] && bp.actions[a].id) validActions[bp.actions[a].id] = true;
            }
        }
        if (bp && Array.isArray(bp.behaviors)) {
            for (let bsi = 0; bsi < bp.behaviors.length; bsi++) {
                const sb = bp.behaviors[bsi];
                if (sb && sb.type === 'slider' && sb.input) validSliders[sb.input] = true;
            }
        }

        const stripBindModifier = function (k) {
            return String(k || '').replace(/_bind_[A-Za-z0-9]+$/, '');
        };

        const matchesPrefixedId = function (baseKey, prefix, idMap) {
            if (baseKey.indexOf(prefix) !== 0) return false;
            const rest = baseKey.slice(prefix.length);
            const lastUs = rest.lastIndexOf('_');
            if (lastUs <= 0) return false;
            const idPart = rest.slice(0, lastUs);
            return Object.prototype.hasOwnProperty.call(idMap, idPart);
        };

        const nextOverrides = {};
        const keys = Object.keys(prev);
        const before = prev.svgCode ? SmartSvgWidget.parseSvgBlueprint(prev.svgCode).blueprint : null;
        const analysis = preserveBindings ? SmartSvgWidget.analyzeSvgUpgrade(widget, before, bp) : null;
        const adoptNewDefaults = opts.adoptNewDefaults === true;
        const oldInputsById = {};
        const newInputsById = {};
        const oldColorsById = {};
        const newColorsById = {};
        if (before && Array.isArray(before.inputs)) {
            for (let i = 0; i < before.inputs.length; i++) {
                if (before.inputs[i] && before.inputs[i].id) oldInputsById[before.inputs[i].id] = before.inputs[i];
            }
        }
        if (bp && Array.isArray(bp.inputs)) {
            for (let i = 0; i < bp.inputs.length; i++) {
                if (bp.inputs[i] && bp.inputs[i].id) newInputsById[bp.inputs[i].id] = bp.inputs[i];
            }
        }
        if (before && Array.isArray(before.colors)) {
            for (let i = 0; i < before.colors.length; i++) {
                if (before.colors[i] && before.colors[i].id) oldColorsById[before.colors[i].id] = before.colors[i];
            }
        }
        if (bp && Array.isArray(bp.colors)) {
            for (let i = 0; i < bp.colors.length; i++) {
                if (bp.colors[i] && bp.colors[i].id) newColorsById[bp.colors[i].id] = bp.colors[i];
            }
        }
        const sameSource = before && prev.svgSetup && (before.meta.library && bp.meta.library
            ? before.meta.library.id === bp.meta.library.id
            : before.meta.name === bp.meta.name || (before.setup && before.setup.topics && bp.setup && bp.setup.topics &&
                before.setup.topics.prefix === bp.setup.topics.prefix));
        const hasBindings = widget.bindings && typeof widget.bindings === 'object';
        for (let k = 0; k < keys.length; k++) {
            const key = keys[k];
            if (/^svg(Shared|Timer)/.test(key) && (!preserveBindings || !sameSource || /^svgTimer_.*_enabled$/.test(key))) continue;
            if (key === 'svgSetup' && (!preserveBindings || !bp.setup || !sameSource)) continue;
            if (/^svg(In|Col|Act|Sl)_dsr[a-z0-9]+_/.test(key)) { nextOverrides[key] = prev[key]; continue; }
            const baseKey = stripBindModifier(key);
            if (baseKey.indexOf('svgIn_') === 0) {
                const inpId = baseKey.slice(6);
                if (!preserveBindings || !Object.prototype.hasOwnProperty.call(validInputs, inpId)) continue;
                const isBindMod = baseKey !== key;
                if (isBindMod && analysis && analysis.incompatibleBindingInputIds[inpId]) continue;
                if (!isBindMod && analysis && analysis.incompatibleInputIds[inpId]) continue;
                if (!isBindMod && adoptNewDefaults && !(hasBindings && widget.bindings[key])) {
                    const oldInp = oldInputsById[inpId];
                    const newInp = newInputsById[inpId];
                    if (oldInp && newInp) {
                        let sameAsOld = false;
                        let diffFromNew = false;
                        try {
                            sameAsOld = JSON.stringify(prev[key]) === JSON.stringify(oldInp.default);
                            diffFromNew = JSON.stringify(newInp.default) !== JSON.stringify(oldInp.default);
                        } catch (_e) {
                            sameAsOld = prev[key] === oldInp.default;
                            diffFromNew = newInp.default !== oldInp.default;
                        }
                        if (sameAsOld && diffFromNew) continue;
                    }
                }
                nextOverrides[key] = SmartSvgWidget._cloneJson(prev[key]);
                continue;
            }
            if (baseKey.indexOf('svgCol_') === 0) {
                const colId = baseKey.slice(7);
                if (!preserveBindings || !Object.prototype.hasOwnProperty.call(validColors, colId)) continue;
                const isBindMod = baseKey !== key;
                if (!isBindMod && adoptNewDefaults && !(hasBindings && widget.bindings[key])) {
                    const oldCol = oldColorsById[colId];
                    const newCol = newColorsById[colId];
                    if (oldCol && newCol && prev[key] === oldCol.default && newCol.default !== oldCol.default) continue;
                }
                nextOverrides[key] = SmartSvgWidget._cloneJson(prev[key]);
                continue;
            }
            if (baseKey.indexOf('svgAct_') === 0) {
                if (preserveBindings && matchesPrefixedId(baseKey, 'svgAct_', validActions)) {
                    nextOverrides[key] = SmartSvgWidget._cloneJson(prev[key]);
                }
                continue;
            }
            if (baseKey.indexOf('svgSl_') === 0) {
                if (preserveBindings && matchesPrefixedId(baseKey, 'svgSl_', validSliders)) {
                    nextOverrides[key] = SmartSvgWidget._cloneJson(prev[key]);
                }
                continue;
            }
            if (baseKey.indexOf('svgLbl_') === 0 || baseKey === 'svgAutoFitLabels') {
                if (preserveBindings) {
                    nextOverrides[key] = SmartSvgWidget._cloneJson(prev[key]);
                }
                continue;
            }
            nextOverrides[key] = SmartSvgWidget._cloneJson(prev[key]);
        }

        let nextBindings = null;
        if (hasBindings) {
            nextBindings = {};
            const bKeys = Object.keys(widget.bindings);
            for (let b = 0; b < bKeys.length; b++) {
                const bk = bKeys[b];
                if (/^svg(Shared|Timer)/.test(bk) && (!preserveBindings || !sameSource)) continue;
                if (/^svg(In|Col|Act|Sl)_dsr[a-z0-9]+_/.test(bk)) { nextBindings[bk] = widget.bindings[bk]; continue; }
                const baseBk = stripBindModifier(bk);
                if (baseBk.indexOf('svgIn_') === 0) {
                    const inpId = baseBk.slice(6);
                    if (analysis && analysis.incompatibleBindingInputIds[inpId]) continue;
                    if (preserveBindings && Object.prototype.hasOwnProperty.call(validInputs, inpId)) nextBindings[bk] = SmartSvgWidget._cloneJson(widget.bindings[bk]);
                } else if (baseBk.indexOf('svgCol_') === 0) {
                    if (preserveBindings && Object.prototype.hasOwnProperty.call(validColors, baseBk.slice(7))) nextBindings[bk] = SmartSvgWidget._cloneJson(widget.bindings[bk]);
                } else if (baseBk.indexOf('svgAct_') === 0) {
                    if (preserveBindings && matchesPrefixedId(baseBk, 'svgAct_', validActions)) nextBindings[bk] = SmartSvgWidget._cloneJson(widget.bindings[bk]);
                } else if (baseBk.indexOf('svgSl_') === 0) {
                    if (preserveBindings && matchesPrefixedId(baseBk, 'svgSl_', validSliders)) nextBindings[bk] = SmartSvgWidget._cloneJson(widget.bindings[bk]);
                } else if (baseBk.indexOf('svgLbl_') === 0 || baseBk === 'svgAutoFitLabels') {
                    if (preserveBindings) nextBindings[bk] = SmartSvgWidget._cloneJson(widget.bindings[bk]);
                } else {
                    nextBindings[bk] = SmartSvgWidget._cloneJson(widget.bindings[bk]);
                }
            }
        }

        if (nextOverrides.svgDesign) {
            const lists = new Set(bp.repeaters.map(function (r) { return 'listSizing_' + r.id; }));
            Object.keys(nextOverrides.svgDesign).forEach(function (key) {
                if (key.indexOf('listSizing_') === 0 && (!preserveBindings || !lists.has(key))) {
                    delete nextOverrides.svgDesign[key];
                }
            });
            if (!Object.keys(nextOverrides.svgDesign).length) delete nextOverrides.svgDesign;
        }
        if (SvgRows.syncModel(bp, nextOverrides, nextBindings, preserveBindings) && opts.skipRepeaterConfirm !== true) {
            const msg = 'This SVG change removes configured items or their fields and bindings. Apply it?';
            const ok = typeof CustomDialog !== 'undefined' ? await CustomDialog.confirm(msg, 'Replace SmartSVG Items?') : window.confirm(msg);
            if (!ok) return false;
        }
        if (preserveBindings) SvgRows.resize(widget, nextOverrides, bp);
        nextOverrides.svgPreset = opts.presetId !== undefined ? String(opts.presetId) : '';
        nextOverrides.svgCode = SmartSvgWidget.serializeSvgWithBlueprint(parsed.cleanSvgMarkup, bp, true);
        Dashboard.beginHistoryAction('Apply SmartSVG');
        try {
            Dashboard.updateWidget(widget.id, nextOverrides, true);
            if (nextBindings) Dashboard.updateWidgetBinding(widget.id, nextBindings, true);
        } finally { Dashboard.commitHistoryAction(); }
        if (typeof Editor !== 'undefined' && Editor.currentId === widget.id) {
            Editor.loadWidget(widget.id);
        }
        if (typeof widget._syncEditLabelDisplay === 'function') {
            widget._syncEditLabelDisplay();
        }
        return true;
    }

    static _ensureCommunityManifestForBadges() {
        if (typeof Dashboard === 'undefined' || !Dashboard.isEditMode || typeof Editor === 'undefined') return;
        const ttlMs = 15 * 60 * 1000;
        if (SmartSvgWidget._communityManifestLoading) return;
        if (SmartSvgWidget._communityManifestById && (Date.now() - SmartSvgWidget._communityManifestFetchedAt) < ttlMs) {
            return;
        }
        SmartSvgWidget._communityManifestLoading = true;
        const refreshBadges = function () {
            if (typeof Dashboard !== 'undefined' && Dashboard.widgets) {
                const ids = Object.keys(Dashboard.widgets);
                for (let i = 0; i < ids.length; i++) {
                    const w = Dashboard.widgets[ids[i]];
                    if (w && w instanceof SmartSvgWidget && typeof w._syncEditLabelDisplay === 'function') {
                        w._syncEditLabelDisplay();
                    }
                }
            }
        };
        const finish = function () {
            SmartSvgWidget._communityManifestLoading = false;
        };
        let loadPromise;
        if (typeof window !== 'undefined' && typeof window.SvgCommunityClient !== 'undefined') {
            loadPromise = Promise.resolve();
        } else if (typeof WidgetScriptLoader !== 'undefined' && typeof WidgetScriptLoader.loadScript === 'function') {
            loadPromise = WidgetScriptLoader.loadScript('svg-community-client.js');
        } else {
            SmartSvgWidget._communityManifestFetchedAt = Date.now();
            SmartSvgWidget._communityManifestLoading = false;
            return;
        }
        loadPromise.then(function () {
            if (typeof window === 'undefined' || !window.SvgCommunityClient || typeof window.SvgCommunityClient.fetchManifest !== 'function') {
                return null;
            }
            return window.SvgCommunityClient.fetchManifest(false);
        }).then(function (manifest) {
            const byId = Object.create(null);
            if (manifest && Array.isArray(manifest.items)) {
                for (let i = 0; i < manifest.items.length; i++) {
                    const item = manifest.items[i];
                    if (item && item.id) byId[item.id] = item;
                }
            }
            SmartSvgWidget._communityManifestById = byId;
            SmartSvgWidget._communityManifestFetchedAt = Date.now();
            finish();
            refreshBadges();
        }, function () {
            SmartSvgWidget._communityManifestFetchedAt = Date.now();
            finish();
        });
    }

    getEditLabelUpdateBadge() {
        if (typeof Dashboard === 'undefined' || !Dashboard.isEditMode || typeof Editor === 'undefined') {
            return null;
        }
        const rawSvg = (this.overrides && typeof this.overrides.svgCode === 'string') ? this.overrides.svgCode : '';
        if (!rawSvg || rawSvg.indexOf('"community"') === -1) return null;
        const parsed = SmartSvgWidget.parsedForWidget(this, rawSvg);
        const lib = (parsed && parsed.blueprint && parsed.blueprint.meta) ? parsed.blueprint.meta.library : null;
        if (!lib || lib.source !== 'community' || !lib.id) return null;

        const ttlMs = 15 * 60 * 1000;
        if (!SmartSvgWidget._communityManifestById || (Date.now() - SmartSvgWidget._communityManifestFetchedAt) >= ttlMs) {
            SmartSvgWidget._ensureCommunityManifestForBadges();
            if (!SmartSvgWidget._communityManifestById) return null;
        }
        const remote = SmartSvgWidget._communityManifestById[lib.id];
        if (!remote) return null;
        const localVer = Number(lib.version || 1);
        const remoteVer = Number(remote.version || 1);
        if (!(remoteVer > localVer)) return null;

        const self = this;
        const history = Array.isArray(remote.changeHistory) ? remote.changeHistory : [];
        const preInfo = {
            hasUpdate: true,
            remote: remote,
            localVersion: localVer,
            remoteVersion: remoteVer,
            locallyModified: false,
            changeNote: (history[0] && history[0].note) ? history[0].note : '',
            changeHistory: history
        };
        return {
            text: 'Update available v' + localVer + ' -> v' + remoteVer,
            title: 'Update available (v' + localVer + ' -> v' + remoteVer + '). Click to review in SmartSVG Studio.',
            onClick: function () {
                SmartSvgWidget.openStudio(self, { tab: 'library', focus: 'update', updateInfo: preInfo });
            }
        };
    }

    static applyPresetToWidget(widget, presetId) {
        if (!widget || !presetId) return Promise.resolve();
        return SmartSvgWidget.loadPresetManifest().then(function (list) {
            let entry = null;
            for (let i = 0; i < list.length; i++) {
                if (list[i] && list[i].id === presetId) {
                    entry = list[i];
                    break;
                }
            }
            if (!entry || !entry.file) return;
            return SmartSvgWidget.fetchPresetSvg(entry.file).then(function (svgText) {
                if (!svgText) return;
                return SmartSvgWidget.applySvgToWidget(widget, svgText, {
                    presetId: presetId,
                    preserveBindings: false
                });
            });
        });
    }

    static openStudio(widget, options) {
        if (!widget) return;
        const studioOptions = options || {};
        const loadJobs = [SmartSvgWidget.loadSetup()];
        if (typeof WidgetScriptLoader !== 'undefined') {
            if (typeof WidgetScriptLoader.loadStylesheet === 'function') {
                loadJobs.push(WidgetScriptLoader.loadStylesheet('svg-studio-editor.css'));
            }
            if (typeof window.SvgStudioEditor === 'undefined' && typeof WidgetScriptLoader.loadScript === 'function') {
                loadJobs.push(WidgetScriptLoader.loadScript('svg-studio-editor.js'));
            }
        }
        Promise.all(loadJobs)
            .then(function () {
                if (window.SvgStudioEditor && typeof window.SvgStudioEditor.open === 'function') {
                    window.SvgStudioEditor.open(widget, studioOptions);
                }
            })
            .catch(function (err) {
                console.error('[SmartSvgWidget] Failed to open SmartSVG Studio:', err);
                if (typeof CustomDialog !== 'undefined' && CustomDialog.alert) {
                    CustomDialog.alert('SmartSVG Studio could not open. Save your work, check the connection and reload the editor. ' + (err && err.message ? err.message : String(err)), 'SmartSVG Studio');
                }
            });
    }

    static importSvgFileForWidget(widget) {
        if (!widget) return;
        const inp = document.createElement('input');
        inp.type = 'file';
        inp.accept = '.svg,image/svg+xml';
        inp.style.display = 'none';
        inp.onchange = function () {
            const file = inp.files && inp.files[0];
            if (inp.parentNode) inp.parentNode.removeChild(inp);
            if (!file) return;
            const reader = new FileReader();
            reader.onload = function () {
                const text = typeof reader.result === 'string' ? reader.result : '';
                if (!text || text.toLowerCase().indexOf('<svg') === -1) {
                    if (typeof CustomDialog !== 'undefined' && CustomDialog.alert) {
                        CustomDialog.alert('This file has no SVG drawing. Choose a text .svg file containing <svg>…</svg> or paste the complete drawing into Studio.', 'Import Failed');
                    }
                    return;
                }
                SmartSvgWidget.applySvgToWidget(widget, text, {
                    presetId: '',
                    preserveBindings: true
                });
            };
            reader.onerror = function () {
                if (typeof CustomDialog !== 'undefined') CustomDialog.alert('The file could not be read. Choose a local copy or paste the SVG into Studio.', 'Import Failed');
            };
            reader.readAsText(file);
        };
        document.body.appendChild(inp);
        inp.click();
    }

    static _ensureGalleryLoaded() {
        const jobs = [];
        if (typeof WidgetScriptLoader !== 'undefined' && typeof WidgetScriptLoader.loadScript === 'function') {
            if (typeof window.DialogHost === 'undefined') {
                jobs.push(WidgetScriptLoader.loadScript('scripts/dialog-host.js'));
            }
            if (typeof window.SvgCommunityClient === 'undefined') {
                jobs.push(WidgetScriptLoader.loadScript('svg-community-client.js'));
            }
            if (typeof window.SvgGallery === 'undefined') {
                jobs.push(WidgetScriptLoader.loadScript('svg-gallery.js'));
            }
        }
        return Promise.all(jobs).then(function () {
            if (typeof window.SvgGallery === 'undefined') {
                throw new Error('SmartSVG Gallery script failed to load.');
            }
            return window.SvgGallery;
        });
    }

    static openGallery(widget, options) {
        const opts = options || {};
        return SmartSvgWidget._ensureGalleryLoaded()
            .then(function (gallery) {
                if (!gallery || typeof gallery.open !== 'function') return;
                const selectedId = opts.selectedId !== undefined
                    ? opts.selectedId
                    : ((widget && widget.overrides && widget.overrides.svgPreset) ? widget.overrides.svgPreset : '');
                const onSelect = typeof opts.onSelect === 'function'
                    ? opts.onSelect
                    : function (entry, svgText) {
                        if (!widget) return;
                        if (svgText) {
                            return SmartSvgWidget.applySvgToWidget(widget, svgText, {
                                presetId: (entry && entry.source === 'default') ? entry.id : '',
                                preserveBindings: false
                            });
                        }
                        if (entry && entry.id) {
                            return SmartSvgWidget.applyPresetToWidget(widget, entry.id);
                        }
                    };
                gallery.open({
                    widget: widget || null,
                    selectedId: selectedId,
                    onSelect: onSelect
                });
            })
            .catch(function (err) {
                console.error('[SmartSvgWidget] Failed to open SmartSVG Gallery:', err);
                if (typeof CustomDialog !== 'undefined' && CustomDialog.alert) {
                    CustomDialog.alert('The SmartSVG library could not open. Check the connection and reload the editor. ' + (err && err.message ? err.message : String(err)), 'SmartSVG Gallery');
                }
            });
    }

    static updateWidgetSvgMeta(widget, metaPatch) {
        if (!widget) return '';
        const patch = metaPatch || {};
        const raw = (widget.overrides && widget.overrides.svgCode) ? widget.overrides.svgCode : SmartSvgWidget.DEFAULT_SVG;
        const parsed = SmartSvgWidget.parseSvgBlueprint(raw);
        if (parsed.error || SmartSvgWidget.reviewSvgSave(parsed.cleanSvgMarkup, parsed.blueprint).issues.length) return '';
        const bp = SmartSvgWidget._cloneJson(parsed.blueprint);
        if (!bp.meta || typeof bp.meta !== 'object') bp.meta = {};
        if (typeof patch.name === 'string' && patch.name.trim()) {
            bp.meta.name = patch.name.trim();
        }
        if (typeof patch.author === 'string') {
            bp.meta.author = patch.author.trim();
        }
        if (typeof patch.description === 'string') {
            bp.meta.description = patch.description.trim();
        }
        if (patch.categories !== undefined) {
            bp.meta.categories = SmartSvgWidget.normalizeCategories(patch.categories);
        }
        if (Array.isArray(patch.tags)) {
            bp.meta.tags = patch.tags.map(function (t) { return String(t); });
        }
        if (patch.library && typeof patch.library === 'object') {
            bp.meta.library = SmartSvgWidget._cloneJson(patch.library);
        }
        const updatedSvg = SmartSvgWidget.serializeSvgWithBlueprint(parsed.cleanSvgMarkup, bp);
        if (updatedSvg && typeof Dashboard !== 'undefined' && typeof Dashboard.updateWidget === 'function') {
            Dashboard.updateWidget(widget.id, { svgCode: updatedSvg });
        }
        return updatedSvg;
    }

    static _performDirectCopy(svgOut) {
        if (!svgOut) return Promise.resolve(false);
        const notifyOk = function () {
            if (typeof CustomDialog !== 'undefined' && CustomDialog.alert) {
                CustomDialog.alert('Shareable SVG copied to clipboard (private device topic links removed).', 'SVG Copied');
            }
            return true;
        };
        const legacyCopy = function () {
            try {
                const ta = document.createElement('textarea');
                ta.value = svgOut;
                ta.setAttribute('readonly', '');
                ta.style.position = 'fixed';
                ta.style.left = '-9999px';
                ta.style.top = '0';
                document.body.appendChild(ta);
                ta.focus();
                ta.select();
                const ok = document.execCommand('copy');
                if (ta.parentNode) ta.parentNode.removeChild(ta);
                if (ok) return notifyOk();
            } catch (_e) { /* ignore */ }
            if (typeof CustomDialog !== 'undefined' && CustomDialog.alert) {
                CustomDialog.alert('Clipboard write failed. Use Export .svg instead.', 'Copy Failed');
            }
            return false;
        };
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            return navigator.clipboard.writeText(svgOut).then(notifyOk).catch(legacyCopy);
        }
        return Promise.resolve(legacyCopy());
    }

    static _performDirectDownload(svgOut, rawName) {
        if (!svgOut) return;
        const baseName = rawName ? String(rawName) : 'custom-widget';
        const slug = baseName.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'custom-widget';
        const blob = new Blob([svgOut], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = slug + '.svg';
        document.body.appendChild(a);
        a.click();
        if (a.parentNode) a.parentNode.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    }

    static copySvgForWidget(widget) {
        if (!widget) return;
        SmartSvgWidget._ensureGalleryLoaded()
            .then(function (gallery) {
                if (gallery && typeof gallery.openExportDialog === 'function') {
                    gallery.openExportDialog({ widget: widget, primaryAction: 'copy' });
                    return;
                }
                const svgOut = SmartSvgWidget.buildExportSvg(widget, { includeCurrentValues: true });
                SmartSvgWidget._performDirectCopy(svgOut);
            })
            .catch(function () {
                const svgOut = SmartSvgWidget.buildExportSvg(widget, { includeCurrentValues: true });
                SmartSvgWidget._performDirectCopy(svgOut);
            });
    }

    static exportSvgFileForWidget(widget) {
        if (!widget) return;
        SmartSvgWidget._ensureGalleryLoaded()
            .then(function (gallery) {
                if (gallery && typeof gallery.openExportDialog === 'function') {
                    gallery.openExportDialog({ widget: widget, primaryAction: 'download' });
                    return;
                }
                const svgOut = SmartSvgWidget.buildExportSvg(widget, { includeCurrentValues: true });
                const bp = SmartSvgWidget.parseSvgBlueprint(svgOut).blueprint;
                SmartSvgWidget._performDirectDownload(svgOut, (bp.meta && bp.meta.name) ? bp.meta.name : 'custom-widget');
            })
            .catch(function () {
                const svgOut = SmartSvgWidget.buildExportSvg(widget, { includeCurrentValues: true });
                const bp = SmartSvgWidget.parseSvgBlueprint(svgOut).blueprint;
                SmartSvgWidget._performDirectDownload(svgOut, (bp.meta && bp.meta.name) ? bp.meta.name : 'custom-widget');
            });
    }

    static _rgbFromCss(raw) {
        let resolved = BaseWidget.resolveCssColor(raw);
        if (typeof ColorUtils !== 'undefined' && ColorUtils.parse) {
            const hsv = ColorUtils.parse(resolved);
            if (hsv) {
                const rgb = ColorUtils.hsvToRgb(hsv.h, hsv.s, hsv.v);
                return [rgb.r, rgb.g, rgb.b];
            }
        }
        return [148, 163, 184];
    }

    static _hexFromRgb(r, g, b) {
        const toHex = function (n) {
            const s = Math.max(0, Math.min(255, Math.round(n))).toString(16);
            return s.length === 1 ? '0' + s : s;
        };
        return '#' + toHex(r) + toHex(g) + toHex(b);
    }

    static resolveColorStops(rawVal, stops, smooth) {
        if (!Array.isArray(stops) || stops.length === 0) return '';
        const num = Number(rawVal);
        if (!isFinite(num)) return BaseWidget.resolveCssColor(stops[0].color || '@accent');
        const sorted = stops.slice().sort(function (a, b) {
            return Number(a.value) - Number(b.value);
        });
        if (num <= Number(sorted[0].value)) {
            return BaseWidget.resolveCssColor(sorted[0].color);
        }
        const last = sorted[sorted.length - 1];
        if (num >= Number(last.value)) {
            return BaseWidget.resolveCssColor(last.color);
        }
        for (let i = 0; i < sorted.length - 1; i++) {
            const a = sorted[i];
            const b = sorted[i + 1];
            const vA = Number(a.value);
            const vB = Number(b.value);
            if (num >= vA && num <= vB) {
                if (!smooth || vB === vA) {
                    return BaseWidget.resolveCssColor(a.color);
                }
                const t = (num - vA) / (vB - vA);
                const cA = SmartSvgWidget._rgbFromCss(a.color);
                const cB = SmartSvgWidget._rgbFromCss(b.color);
                return SmartSvgWidget._hexFromRgb(
                    cA[0] + (cB[0] - cA[0]) * t,
                    cA[1] + (cB[1] - cA[1]) * t,
                    cA[2] + (cB[2] - cA[2]) * t
                );
            }
        }
        return BaseWidget.resolveCssColor(last.color);
    }

    static formatClockDuration(rawVal, formatMode, unit) {
        let sec = Number(rawVal);
        if (!isFinite(sec)) return String(rawVal == null ? '' : rawVal);
        if (unit === 'ms') sec /= 1000;
        const sign = sec < 0 ? '-' : '';
        const total = Math.floor(Math.abs(sec));
        const h = Math.floor(total / 3600);
        const m = Math.floor((total % 3600) / 60);
        const s = total % 60;
        const pad2 = function (n) { return n < 10 ? '0' + n : String(n); };
        if (formatMode === 'mm:ss') {
            return sign + Math.floor(total / 60) + ':' + pad2(s);
        }
        if (formatMode === 'hh:mm:ss') {
            return sign + h + ':' + pad2(m) + ':' + pad2(s);
        }
        return h > 0
            ? (sign + h + ':' + pad2(m) + ':' + pad2(s))
            : (sign + m + ':' + pad2(s));
    }

    static formatBehaviorText(rawVal, behavior) {
        const b = behavior || {};
        const prefix = b.prefix != null ? String(b.prefix) : '';
        const suffix = b.suffix != null ? String(b.suffix) : '';
        const fmt = b.format ? String(b.format).toLowerCase().trim() : '';
        let out = '';

        if (rawVal === undefined || rawVal === null) {
            out = '';
        } else if (fmt === 'mm:ss' || fmt === 'hh:mm:ss' || fmt === 'duration') {
            if (typeof rawVal === 'number' || (typeof rawVal === 'string' && rawVal.trim() !== '' && isFinite(Number(rawVal)))) {
                out = SmartSvgWidget.formatClockDuration(Number(rawVal), fmt, b.unit);
            } else {
                out = String(rawVal);
            }
        } else if (typeof rawVal === 'number' || (typeof rawVal === 'string' && rawVal.trim() !== '' && isFinite(Number(rawVal)) && (b.decimals !== undefined || b.abbreviate === true))) {
            let num = Number(rawVal);
            let abbrevSuffix = '';
            if (b.abbreviate === true) {
                const abs = Math.abs(num);
                if (abs >= 1e9) { num /= 1e9; abbrevSuffix = 'B'; }
                else if (abs >= 1e6) { num /= 1e6; abbrevSuffix = 'M'; }
                else if (abs >= 1e3) { num /= 1e3; abbrevSuffix = 'k'; }
            }
            const dec = b.decimals !== undefined && b.decimals !== null ? Math.max(0, Math.min(6, parseInt(b.decimals, 10) || 0)) : null;
            if (dec !== null) {
                out = num.toFixed(dec);
                if (!b.keepTrailingZeros && out.indexOf('.') !== -1) {
                    out = out.replace(/\.?0+$/, '');
                }
            } else {
                out = b.abbreviate === true ? String(Math.round(num * 10) / 10) : String(rawVal);
            }
            out += abbrevSuffix;
        } else {
            out = String(rawVal);
        }
        return prefix + out + suffix;
    }

    static resolveBehaviorBounds(behavior, c, blueprint, previewValues, computedValues) {
        const b = behavior || {};
        const toFiniteBound = function (val) {
            if (val === undefined || val === null) return null;
            if (typeof val === 'string' && val.trim() === '') return null;
            const n = Number(val);
            return isFinite(n) ? n : null;
        };
        const readInputBound = function (inputId) {
            if (!inputId) return null;
            if (computedValues && Object.prototype.hasOwnProperty.call(computedValues, inputId)) {
                const fnv = toFiniteBound(computedValues[inputId]);
                if (fnv !== null) return fnv;
            }
            if (previewValues && Object.prototype.hasOwnProperty.call(previewValues, inputId)) {
                const pv = toFiniteBound(previewValues[inputId]);
                if (pv !== null) return pv;
            }
            const key = 'svgIn_' + inputId;
            if (c && Object.prototype.hasOwnProperty.call(c, key)) {
                const cv = toFiniteBound(c[key]);
                if (cv !== null) return cv;
            }
            if (blueprint && Array.isArray(blueprint.inputs)) {
                for (let i = 0; i < blueprint.inputs.length; i++) {
                    const inp = blueprint.inputs[i];
                    if (inp && inp.id === inputId) {
                        return toFiniteBound(inp.default);
                    }
                }
            }
            return null;
        };
        const dynMin = b.minInput ? readInputBound(String(b.minInput)) : null;
        const dynMax = b.maxInput ? readInputBound(String(b.maxInput)) : null;
        const staticMin = toFiniteBound(b.min);
        const staticMax = toFiniteBound(b.max);
        return {
            min: dynMin !== null ? dynMin : (staticMin !== null ? staticMin : 0),
            max: dynMax !== null ? dynMax : (staticMax !== null ? staticMax : 100)
        };
    }

    static _parseCssTimeToSec(token) {
        const s = String(token || '').trim().toLowerCase();
        const m = s.match(/^([+-]?(?:\d+\.?\d*|\.\d+))(ms|s)$/);
        if (!m) return NaN;
        const v = parseFloat(m[1]);
        if (!isFinite(v)) return NaN;
        return m[2] === 'ms' ? (v / 1000) : v;
    }

    static _getAnimatedNodes(el, excludedTargets) {
        const out = [];
        if (!el || typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') return out;
        const hasAnim = function (node) {
            try {
                const animName = String(window.getComputedStyle(node).animationName || '').trim().toLowerCase();
                return !!animName && animName !== 'none';
            } catch (_e) {
                return false;
            }
        };
        if (hasAnim(el)) {
            out.push(el);
            return out;
        }
        const walk = function (parent) {
            const kids = parent && parent.children ? parent.children : null;
            if (!kids) return;
            for (let i = 0; i < kids.length; i++) {
                const ch = kids[i];
                if (excludedTargets && excludedTargets.has(ch)) continue;
                if (hasAnim(ch)) out.push(ch);
                walk(ch);
            }
        };
        walk(el);
        return out;
    }

    static _applyAnimationScrub(ctx, targetEl, pct, excludedTargets) {
        const nodes = SmartSvgWidget._getAnimatedNodes(targetEl, excludedTargets);
        if (!nodes.length) return;
        if (!ctx.animDurMap) ctx.animDurMap = new WeakMap();
        const scrubPct = Math.min(0.9999, Math.max(0, isFinite(pct) ? pct : 0));
        for (let i = 0; i < nodes.length; i++) {
            const node = nodes[i];
            let durStr = ctx.animDurMap.get(node);
            if (!durStr) {
                try {
                    durStr = window.getComputedStyle(node).animationDuration || '1s';
                } catch (_e) {
                    durStr = '1s';
                }
                ctx.animDurMap.set(node, durStr);
            }
            const parts = String(durStr).split(',');
            const delays = parts.map((p) => {
                const sec = SmartSvgWidget._parseCssTimeToSec(p);
                const d = (isFinite(sec) && sec > 0) ? sec : 1;
                return (-scrubPct * d).toFixed(4) + 's';
            });
            node.style.animationPlayState = 'paused';
            node.style.animationIterationCount = '1';
            node.style.animationFillMode = 'both';
            node.style.animationDelay = delays.join(', ');
        }
    }

    static _applyElementVisibility(el, visible) {
        if (!el) return;
        if (visible) {
            if (el.getAttribute('display') === 'none') el.removeAttribute('display');
            if (el.getAttribute('visibility') === 'hidden') el.removeAttribute('visibility');
            if (el.getAttribute('opacity') === '0') el.removeAttribute('opacity');
            el.style.display = '';
            if (el.style.visibility === 'hidden') el.style.visibility = '';
        } else {
            el.style.display = 'none';
        }
    }

    /** Caches baseline text widths and font sizes on mount before behaviors toggle visibility or rewrite strings. */
    static _ensureStaticTextCache(ctx, blueprint) {
        if (!ctx || !ctx.svgEl || ctx.staticTextCacheDone) return;
        ctx.staticTextCacheDone = true;
        ctx.origTextLenMap = new WeakMap();
        ctx.origFontSizeMap = new WeakMap();
        ctx.staticTextNodes = [];

        const textTargets = {};
        const behaviors = blueprint && Array.isArray(blueprint.behaviors) ? blueprint.behaviors : [];
        for (let bi = 0; bi < behaviors.length; bi++) {
            const b = behaviors[bi];
            if (b && b.type === 'text' && b.target) textTargets[b.target] = true;
        }

        const recordNodeMetrics = function (el) {
            try {
                if (typeof el.getComputedTextLength === 'function') {
                    const len = el.getComputedTextLength();
                    if (len > 0) ctx.origTextLenMap.set(el, len);
                }
                let fs = parseFloat(el.getAttribute('font-size'));
                if (!isFinite(fs) && typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
                    fs = parseFloat(window.getComputedStyle(el).fontSize);
                }
                if (isFinite(fs) && fs > 0) ctx.origFontSizeMap.set(el, fs);
            } catch (_e) { /* ignore detached SVG text nodes */ }
        };

        const textEls = ctx.svgEl.querySelectorAll('text');
        for (let ti = 0; ti < textEls.length; ti++) {
            const tEl = textEls[ti];
            if (tEl.closest && (tEl.closest('defs') || (!ctx.item && tEl.closest('[data-ds-item]')))) continue;
            if (tEl.getAttribute('data-ds-runtime') === '1') continue;
            const tOrigId = tEl.getAttribute('data-ds-orig-id') || '';
            const isWiredText = !!(tOrigId && textTargets[tOrigId]);
            const tspans = tEl.querySelectorAll('tspan');
            if (tspans.length > 0) {
                for (let si = 0; si < tspans.length; si++) {
                    const sp = tspans[si];
                    if (sp.querySelectorAll('tspan').length > 0) continue;
                    recordNodeMetrics(sp);
                    const spOrigId = sp.getAttribute('data-ds-orig-id') || '';
                    if (isWiredText || (spOrigId && textTargets[spOrigId])) continue;
                    const txt = String(sp.textContent || '').trim();
                    if (SmartSvgWidget._isTranslatableStaticText(txt)) {
                        ctx.staticTextNodes.push({
                            el: sp,
                            origText: txt,
                            key: SmartSvgWidget._labelKeyForText(txt)
                        });
                    }
                }
            } else {
                recordNodeMetrics(tEl);
                if (isWiredText) continue;
                const txt = String(tEl.textContent || '').trim();
                if (SmartSvgWidget._isTranslatableStaticText(txt)) {
                    ctx.staticTextNodes.push({
                        el: tEl,
                        origText: txt,
                        key: SmartSvgWidget._labelKeyForText(txt)
                    });
                }
            }
        }
    }

    /** Gently scales SVG font-size down (down to 65%) when a translated string exceeds its container budget. */
    static _applyAutoFitText(ctx, el, maxWidthOpt, enabled) {
        if (!el || !el.style) return;
        el.style.fontSize = '';
        if (!enabled || typeof el.getComputedTextLength !== 'function') return;
        let curLen = 0;
        try {
            curLen = el.getComputedTextLength();
        } catch (_e) {
            return;
        }
        if (!(curLen > 0)) return;
        const origLen = ctx.origTextLenMap ? (ctx.origTextLenMap.get(el) || 0) : 0;
        const hasExplicit = isFinite(Number(maxWidthOpt)) && Number(maxWidthOpt) > 0;
        const limit = hasExplicit ? Number(maxWidthOpt) : (origLen > 0 ? origLen * 1.15 : 0);
        if (!(limit > 0) || curLen <= limit) return;
        let origFs = ctx.origFontSizeMap ? (ctx.origFontSizeMap.get(el) || 0) : 0;
        if (!(origFs > 0)) {
            origFs = parseFloat(el.getAttribute('font-size'));
            if (!isFinite(origFs) && typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
                origFs = parseFloat(window.getComputedStyle(el).fontSize);
            }
        }
        if (!(origFs > 0)) return;
        const scale = Math.max(0.65, limit / curLen);
        el.style.fontSize = (origFs * scale).toFixed(2) + 'px';
    }

    static applyRuntimeToDom(ctx, c, blueprint, previewValues) {
        if (!ctx || !ctx.svgEl || !blueprint) return;
        const idMap = ctx.idMap || {};
        const cache = ctx.behaviorCache || (ctx.behaviorCache = {});
        const behaviors = Array.isArray(blueprint.behaviors) ? blueprint.behaviors : [];

        const inputDefMap = {};
        if (Array.isArray(blueprint.inputs)) {
            for (let ii = 0; ii < blueprint.inputs.length; ii++) {
                const inp = blueprint.inputs[ii];
                inputDefMap[inp.id] = inp;
            }
        }

        const getRawVal = function (inputId, fallback) {
            if (ctx.parentComputed && Object.prototype.hasOwnProperty.call(ctx.parentComputed, inputId)) {
                return ctx.parentComputed[inputId];
            }
            if (previewValues && Object.prototype.hasOwnProperty.call(previewValues, inputId)) {
                return previewValues[inputId];
            }
            const key = 'svgIn_' + inputId;
            if (c && Object.prototype.hasOwnProperty.call(c, key) && c[key] !== undefined && c[key] !== null) {
                return c[key];
            }
            return fallback;
        };

        // Evaluate formulas before repeater rendering so rows can read global formulas.
        const computedMap = (Array.isArray(blueprint.formulas) && blueprint.formulas.length > 0)
            ? SmartSvgWidget._evalBlueprintFormulas(blueprint.formulas, function (ref) {
                const def = inputDefMap[ref];
                return getRawVal(ref, def ? def.default : undefined);
            })
            : null;
        ctx.computedValues = computedMap;

        const rowAnimations = [];
        SvgRows.render(ctx, blueprint, c, previewValues, rowAnimations);
        SmartSvgWidget._ensureStaticTextCache(ctx, blueprint);
        const autoFitEnabled = !c || c.svgAutoFitLabels !== false;

        // Build input lookup (formulas are read-only; previewValues overrides config during Live Test)
        const getVal = function (inputId, fallback) {
            if (computedMap && Object.prototype.hasOwnProperty.call(computedMap, inputId)) {
                return computedMap[inputId];
            }
            return getRawVal(inputId, fallback);
        };

        // Track state groups per input so isDefault fallback knows if any sibling state matched.
        const stateMatchedByInput = {};
        for (let si = 0; si < behaviors.length; si++) {
            const sb = behaviors[si];
            if (sb.type !== 'state') continue;
            const sDef = inputDefMap[sb.input];
            const sVal = String(getVal(sb.input, sDef ? sDef.default : '')).trim().toLowerCase();
            const vals = Array.isArray(sb.values) ? sb.values : String(sb.values || '').split(',');
            for (let vi = 0; vi < vals.length; vi++) {
                if (String(vals[vi]).trim().toLowerCase() === sVal) {
                    stateMatchedByInput[sb.input] = true;
                    break;
                }
            }
        }

        const activeAnimTargets = [];
        let ownedAnimTargets = null;
        for (let ai = 0; ai < behaviors.length; ai++) {
            const ab = behaviors[ai];
            if (ab && ab.type === 'animation' && ab.target && idMap[ab.target]) {
                if (!ownedAnimTargets) ownedAnimTargets = new Set();
                ownedAnimTargets.add(idMap[ab.target]);
            }
        }

        for (let i = 0; i < behaviors.length; i++) {
            const b = behaviors[i];
            const targetEl = idMap[b.target];
            if (!targetEl) continue;

            if (b.type === 'action') {
                const actAttr = targetEl.getAttribute('data-ds-action-id');
                if (actAttr !== b.action) {
                    targetEl.setAttribute('data-ds-action-id', b.action || '');
                    targetEl.style.cursor = 'pointer';
                }
                continue;
            }

            const inpDef = inputDefMap[b.input];
            const rawVal = getVal(b.input, inpDef ? inpDef.default : undefined);
            const cacheKey = i + ':' + b.type + ':' + b.target;

            if (b.type === 'text') {
                let effB = b;
                let effPrefix = b.prefix != null ? String(b.prefix) : '';
                let effSuffix = b.suffix != null ? String(b.suffix) : '';
                if (b.prefixInput) {
                    const pDef = inputDefMap[b.prefixInput];
                    let pVal = getVal(b.prefixInput, pDef ? pDef.default : '');
                    pVal = pVal != null ? String(pVal) : '';
                    if (pVal && b.prefixSpace !== false && !/\s$/.test(pVal)) pVal += ' ';
                    effPrefix = pVal;
                } else if (c && effPrefix && SmartSvgWidget._isTranslatableStaticText(effPrefix)) {
                    const pk = SmartSvgWidget._labelKeyForText(effPrefix);
                    if (c[pk] !== undefined && c[pk] !== null) effPrefix = String(c[pk]);
                }
                if (b.suffixInput) {
                    const sDef = inputDefMap[b.suffixInput];
                    let sVal = getVal(b.suffixInput, sDef ? sDef.default : '');
                    sVal = sVal != null ? String(sVal) : '';
                    if (sVal && b.suffixSpace === true && !/^\s/.test(sVal)) sVal = ' ' + sVal;
                    effSuffix = sVal;
                } else if (c && effSuffix && SmartSvgWidget._isTranslatableStaticText(effSuffix)) {
                    const sk = SmartSvgWidget._labelKeyForText(effSuffix);
                    if (c[sk] !== undefined && c[sk] !== null) effSuffix = String(c[sk]);
                }
                if (effPrefix !== (b.prefix != null ? String(b.prefix) : '') || effSuffix !== (b.suffix != null ? String(b.suffix) : '')) {
                    effB = Object.assign({}, b, { prefix: effPrefix, suffix: effSuffix });
                }

                const textOut = SmartSvgWidget.formatBehaviorText(rawVal, effB);
                const maxW = isFinite(Number(b.maxWidth)) && Number(b.maxWidth) > 0 ? Number(b.maxWidth) : 0;
                const isLabelText = maxW > 0 || !!(inpDef && inpDef.section === 'labels') || !!b.prefixInput || !!b.suffixInput;
                const textSig = textOut + '|af:' + (autoFitEnabled ? '1' : '0') + '|mw:' + maxW;
                if (cache[cacheKey] !== textSig) {
                    cache[cacheKey] = textSig;
                    targetEl.textContent = textOut;
                    if (isLabelText) {
                        SmartSvgWidget._applyAutoFitText(ctx, targetEl, maxW, autoFitEnabled);
                    }
                }
                if (b.anchor && targetEl.getAttribute('text-anchor') !== b.anchor) {
                    targetEl.setAttribute('text-anchor', b.anchor);
                }
                continue;
            }

            if (b.type === 'graph') {
                const col = SmartSvgWidget._resolveGraphColor(b, targetEl);
                const sig = SmartSvgWidget._graphCacheKey(rawVal, b, col);
                if (cache[cacheKey] !== sig) {
                    cache[cacheKey] = sig;
                    SmartSvgWidget._applyGraphBehavior(ctx, i, b, targetEl, rawVal, col);
                }
                continue;
            }

            if (b.type === 'image') {
                const geomSig = SmartSvgWidget._imageGeomKey(targetEl);
                const imgSig = String(rawVal == null ? '' : rawVal) + '|' + (b.fit || 'cover') + '|' + (b.clip !== false ? '1' : '0') + '|' + String(b.fallback == null ? '' : b.fallback) + '|' + (b.hidePlaceholder !== false ? '1' : '0') + '|' + geomSig;
                if (cache[cacheKey] !== imgSig) {
                    cache[cacheKey] = imgSig;
                    SmartSvgWidget._applyImageBehavior(ctx, i, b, targetEl, rawVal);
                }
                continue;
            }

            if (b.type === 'color') {
                let colOut = '';
                if (Array.isArray(b.stops) && b.stops.length > 0) {
                    colOut = SmartSvgWidget.resolveColorStops(rawVal, b.stops, b.smooth === true);
                } else {
                    colOut = BaseWidget.resolveCssColor(rawVal != null && rawVal !== '' ? rawVal : (b.fallback || '@accent'));
                }
                if (cache[cacheKey] !== colOut) {
                    cache[cacheKey] = colOut;
                    const prop = b.property || 'fill';
                    if (prop === 'fill' || prop === 'both') targetEl.style.fill = colOut;
                    if (prop === 'stroke' || prop === 'both') targetEl.style.stroke = colOut;
                }
                continue;
            }

            if (b.type === 'visibility') {
                let isTrue = BaseWidget.coerceBindingBoolean ? BaseWidget.coerceBindingBoolean(rawVal) : Boolean(rawVal);
                if (b.equals !== undefined && b.equals !== null && b.equals !== '') {
                    isTrue = String(rawVal).trim().toLowerCase() === String(b.equals).trim().toLowerCase();
                }
                if (b.invert === true) isTrue = !isTrue;
                const disp = isTrue ? '' : 'none';
                if (cache[cacheKey] !== disp) {
                    cache[cacheKey] = disp;
                    SmartSvgWidget._applyElementVisibility(targetEl, isTrue);
                    // A control group can reserve space outside the artwork in the original viewBox.
                    if (b.hiddenViewBox && ctx.svgEl && ctx.svgEl.viewBox) {
                        if (!ctx.originalViewBox) ctx.originalViewBox = ctx.svgEl.getAttribute('viewBox');
                        ctx.svgEl.setAttribute('viewBox', isTrue ? ctx.originalViewBox : b.hiddenViewBox);
                    }
                }
                continue;
            }

            if (b.type === 'state') {
                const sVal = String(rawVal != null ? rawVal : '').trim().toLowerCase();
                const vals = Array.isArray(b.values) ? b.values : String(b.values || '').split(',');
                let matched = false;
                for (let vi = 0; vi < vals.length; vi++) {
                    if (String(vals[vi]).trim().toLowerCase() === sVal) {
                        matched = true;
                        break;
                    }
                }
                if (!matched && b.isDefault === true && !stateMatchedByInput[b.input]) {
                    matched = true;
                }
                const disp = matched ? '' : 'none';
                if (cache[cacheKey] !== disp) {
                    cache[cacheKey] = disp;
                    SmartSvgWidget._applyElementVisibility(targetEl, matched);
                }
                continue;
            }

            if (b.type === 'opacity') {
                const min = isFinite(Number(b.min)) ? Number(b.min) : 0;
                const max = isFinite(Number(b.max)) ? Number(b.max) : 100;
                const minOp = isFinite(Number(b.minOpacity)) ? Number(b.minOpacity) : 0;
                const maxOp = isFinite(Number(b.maxOpacity)) ? Number(b.maxOpacity) : 1;
                const num = Number(rawVal);
                const pct = max === min ? 1 : Math.max(0, Math.min(1, (num - min) / (max - min)));
                const op = (minOp + (maxOp - minOp) * pct).toFixed(3);
                if (cache[cacheKey] !== op) {
                    cache[cacheKey] = op;
                    targetEl.style.opacity = op;
                }
                continue;
            }

            if (b.type === 'rotate') {
                const min = isFinite(Number(b.min)) ? Number(b.min) : 0;
                const max = isFinite(Number(b.max)) ? Number(b.max) : 100;
                const from = isFinite(Number(b.from)) ? Number(b.from) : 0;
                const to = isFinite(Number(b.to)) ? Number(b.to) : 360;
                const num = isFinite(Number(rawVal)) ? Number(rawVal) : min;
                let pct = max === min ? 0 : (num - min) / (max - min);
                if (b.clamp !== false) pct = Math.max(0, Math.min(1, pct));
                const deg = from + (to - from) * pct;
                let px = Array.isArray(b.pivot) && isFinite(Number(b.pivot[0])) ? Number(b.pivot[0]) : null;
                let py = Array.isArray(b.pivot) && isFinite(Number(b.pivot[1])) ? Number(b.pivot[1]) : null;
                if (px === null || py === null) {
                    const box = SmartSvgWidget._getCachedBBox(ctx, b.target, targetEl);
                    px = box ? (box.x + box.width / 2) : 0;
                    py = box ? (box.y + box.height / 2) : 0;
                }
                const sig = deg.toFixed(2) + '@' + px + ',' + py;
                if (cache[cacheKey] !== sig) {
                    cache[cacheKey] = sig;
                    const baseTx = SmartSvgWidget._getBaseTransform(ctx, b.target, targetEl);
                    const rotTx = 'rotate(' + deg.toFixed(2) + ' ' + px + ' ' + py + ')';
                    targetEl.setAttribute('transform', baseTx ? (rotTx + ' ' + baseTx) : rotTx);
                }
                continue;
            }

            if (b.type === 'progress') {
                const bounds = SmartSvgWidget.resolveBehaviorBounds(b, c, blueprint, previewValues, computedMap);
                const min = bounds.min;
                const max = bounds.max;
                const num = isFinite(Number(rawVal)) ? Number(rawVal) : min;
                const pct = max === min ? 0 : Math.max(0, Math.min(1, (num - min) / (max - min)));
                const mode = b.mode || 'stroke';

                if (mode === 'fill') {
                    const dir = b.direction || 'up';
                    const sig = dir + ':' + pct.toFixed(4);
                    if (cache[cacheKey] !== sig) {
                        cache[cacheKey] = sig;
                        SmartSvgWidget._applyFillClipProgress(ctx, b.target, targetEl, pct, dir);
                    }
                } else {
                    const sig = (b.reverse ? 'r:' : 'f:') + pct.toFixed(4);
                    if (cache[cacheKey] !== sig) {
                        cache[cacheKey] = sig;
                        const totalLen = SmartSvgWidget._getCachedTotalLength(ctx, b.target, targetEl);
                        if (totalLen > 0) {
                            targetEl.style.strokeDasharray = totalLen.toFixed(2) + ' ' + totalLen.toFixed(2);
                            const offset = b.reverse ? -totalLen * (1 - pct) : totalLen * (1 - pct);
                            targetEl.style.strokeDashoffset = offset.toFixed(2);
                        }
                    }
                }
                continue;
            }

            if (b.type === 'slider') {
                const bounds = SmartSvgWidget.resolveBehaviorBounds(b, c, blueprint, previewValues, computedMap);
                const min = bounds.min;
                const max = bounds.max;
                const num = isFinite(Number(rawVal)) ? Number(rawVal) : min;
                const pct = max === min ? 0 : Math.max(0, Math.min(1, (num - min) / (max - min)));
                const knobEl = b.knob ? idMap[b.knob] : null;
                if (knobEl) {
                    const sig = (b.reverse ? 'r:' : 'f:') + pct.toFixed(4) + ':' + (b.knob || '');
                    if (cache[cacheKey] !== sig) {
                        cache[cacheKey] = sig;
                        SmartSvgWidget._applySliderKnobPosition(ctx, b, targetEl, knobEl, pct);
                    }
                    if (!knobEl.getAttribute('data-ds-action-id')) {
                        knobEl.setAttribute('data-ds-slider-idx', String(i));
                        if (knobEl.style) {
                            knobEl.style.cursor = 'grab';
                            knobEl.style.touchAction = 'none';
                        }
                    }
                }
                SmartSvgWidget._ensureSliderHitOverlay(ctx, i, b, targetEl, knobEl);
                continue;
            }

            if (b.type === 'spin') {
                let rpm = 0;
                if (typeof rawVal === 'boolean' || rawVal === 'true' || rawVal === 'false') {
                    const on = rawVal === true || rawVal === 'true';
                    rpm = on ? (isFinite(Number(b.rpm)) ? Number(b.rpm) : 30) : 0;
                } else {
                    const num = Number(rawVal);
                    if (isFinite(num) && num !== 0) {
                        const min = isFinite(Number(b.min)) ? Number(b.min) : 0;
                        const max = isFinite(Number(b.max)) ? Number(b.max) : 100;
                        const maxRpm = isFinite(Number(b.rpm)) ? Number(b.rpm) : 60;
                        const ratio = max === min ? 1 : Math.max(0, Math.min(1, (Math.abs(num) - min) / (max - min)));
                        rpm = maxRpm * ratio;
                        if (num < 0) rpm = -rpm;
                    }
                }
                if (b.reverse) rpm = -rpm;
                let px = Array.isArray(b.pivot) && isFinite(Number(b.pivot[0])) ? Number(b.pivot[0]) : null;
                let py = Array.isArray(b.pivot) && isFinite(Number(b.pivot[1])) ? Number(b.pivot[1]) : null;
                if (px === null || py === null) {
                    const box = SmartSvgWidget._getCachedBBox(ctx, b.target, targetEl);
                    px = box ? (box.x + box.width / 2) : 0;
                    py = box ? (box.y + box.height / 2) : 0;
                }
                if (rpm !== 0) {
                    activeAnimTargets.push({ kind: 'spin', target: b.target, el: targetEl, rpm: rpm, px: px, py: py });
                } else {
                    const baseTx = SmartSvgWidget._getBaseTransform(ctx, b.target, targetEl);
                    if (baseTx) targetEl.setAttribute('transform', baseTx);
                    else targetEl.removeAttribute('transform');
                }
                continue;
            }

            if (b.type === 'animation') {
                const min = isFinite(Number(b.min)) ? Number(b.min) : 0;
                const max = isFinite(Number(b.max)) ? Number(b.max) : 100;
                const num = isFinite(Number(rawVal)) ? Number(rawVal) : min;
                let pct = max === min ? 0 : Math.max(0, Math.min(1, (num - min) / (max - min)));
                if (b.reverse === true) pct = 1 - pct;
                const sig = pct.toFixed(4);
                if (cache[cacheKey] !== sig) {
                    cache[cacheKey] = sig;
                    SmartSvgWidget._applyAnimationScrub(ctx, targetEl, pct, ownedAnimTargets);
                }
                continue;
            }

            if (b.type === 'flow') {
                const dash = b.dash ? String(b.dash) : '8 6';
                if (targetEl.style.strokeDasharray !== dash) {
                    targetEl.style.strokeDasharray = dash;
                }
                const num = Number(rawVal);
                const deadband = isFinite(Number(b.deadband)) ? Number(b.deadband) : 0.01;
                if (isFinite(num) && Math.abs(num) > deadband) {
                    const maxVal = isFinite(Number(b.maxValue)) && Number(b.maxValue) > 0 ? Number(b.maxValue) : 1000;
                    const baseSpeed = isFinite(Number(b.speed)) ? Number(b.speed) : 2.0;
                    const ratio = Math.max(0.25, Math.min(2.5, Math.abs(num) / maxVal));
                    let pxPerSec = 42 * baseSpeed * ratio;
                    if (num < 0) pxPerSec = -pxPerSec;
                    if (b.reverse) pxPerSec = -pxPerSec;
                    activeAnimTargets.push({ kind: 'flow', target: b.target, el: targetEl, pxPerSec: pxPerSec });
                } else {
                    targetEl.style.opacity = b.idleOpacity !== undefined ? String(b.idleOpacity) : '0.3';
                }
                if (isFinite(num) && Math.abs(num) > deadband && targetEl.style.opacity !== '') {
                    targetEl.style.opacity = '';
                }
            }
        }

        if (ctx.staticTextNodes && ctx.staticTextNodes.length > 0) {
            for (let sti = 0; sti < ctx.staticTextNodes.length; sti++) {
                const item = ctx.staticTextNodes[sti];
                let desired = item.origText;
                if (c && Object.prototype.hasOwnProperty.call(c, item.key) && c[item.key] !== undefined && c[item.key] !== null) {
                    desired = String(c[item.key]);
                }
                const stKey = 'staticLbl:' + sti;
                const stSig = desired + '|af:' + (autoFitEnabled ? '1' : '0');
                if (cache[stKey] !== stSig) {
                    cache[stKey] = stSig;
                    if (item.el.textContent !== desired) {
                        item.el.textContent = desired;
                    }
                    SmartSvgWidget._applyAutoFitText(ctx, item.el, 0, autoFitEnabled);
                }
            }
        }

        const visibleAnimTargets = activeAnimTargets.filter(function (item) {
            return !SmartSvgWidget._isElementHidden(item.el, ctx.svgEl);
        });
        if (ctx.item) {
            ctx.animTargets = visibleAnimTargets.map(function (t) {
                return Object.assign({}, t, { target: ctx.instancePrefix + t.target });
            });
        } else SmartSvgWidget._syncAnimationLoop(ctx, visibleAnimTargets.concat(rowAnimations));
    }

    static _getBaseTransform(ctx, targetId, el) {
        if (!ctx.baseTransformMap) ctx.baseTransformMap = {};
        if (!Object.prototype.hasOwnProperty.call(ctx.baseTransformMap, targetId)) {
            ctx.baseTransformMap[targetId] = el.getAttribute('transform') || '';
        }
        return ctx.baseTransformMap[targetId];
    }

    static _getCachedBBox(ctx, targetId, el) {
        if (!ctx.bboxMap) ctx.bboxMap = {};
        if (Object.prototype.hasOwnProperty.call(ctx.bboxMap, targetId)) {
            return ctx.bboxMap[targetId];
        }
        try {
            if (typeof el.getBBox === 'function') {
                const box = el.getBBox();
                if (box && (box.width > 0 || box.height > 0)) {
                    ctx.bboxMap[targetId] = box;
                }
                return box;
            }
        } catch (e) { /* element may not be mounted yet */ }
        return null;
    }

    static _getCachedTotalLength(ctx, targetId, el) {
        if (!ctx.lenMap) ctx.lenMap = {};
        if (Object.prototype.hasOwnProperty.call(ctx.lenMap, targetId)) {
            return ctx.lenMap[targetId];
        }
        let len = 0;
        try {
            if (typeof el.getTotalLength === 'function') {
                len = el.getTotalLength();
            } else {
                const tag = el.nodeName.toLowerCase();
                if (tag === 'circle') {
                    const r = parseFloat(el.getAttribute('r')) || 0;
                    len = 2 * Math.PI * r;
                } else if (tag === 'rect') {
                    const w = parseFloat(el.getAttribute('width')) || 0;
                    const h = parseFloat(el.getAttribute('height')) || 0;
                    len = 2 * (w + h);
                } else if (tag === 'line') {
                    const x1 = parseFloat(el.getAttribute('x1')) || 0;
                    const y1 = parseFloat(el.getAttribute('y1')) || 0;
                    const x2 = parseFloat(el.getAttribute('x2')) || 0;
                    const y2 = parseFloat(el.getAttribute('y2')) || 0;
                    len = Math.sqrt((x2 - x1) * (x2 - x1) + (y2 - y1) * (y2 - y1));
                }
            }
        } catch (e) {
            len = 0;
        }
        if (len > 0) ctx.lenMap[targetId] = len;
        return len;
    }

    /** Snaps a numeric slider value to step bounds without floating-point drift. */
    static _snapSliderValue(rawNum, min, max, step) {
        const nMin = isFinite(Number(min)) ? Number(min) : 0;
        const nMax = isFinite(Number(max)) ? Number(max) : 100;
        const lo = Math.min(nMin, nMax);
        const hi = Math.max(nMin, nMax);
        const num = isFinite(Number(rawNum)) ? Number(rawNum) : nMin;
        let out = Math.max(lo, Math.min(hi, num));
        const st = isFinite(Number(step)) ? Math.abs(Number(step)) : 0;
        if (st > 0) {
            out = Math.round((out - nMin) / st) * st + nMin;
            out = Math.max(lo, Math.min(hi, out));
            const sStr = String(st);
            const dotIdx = sStr.indexOf('.');
            const dec = dotIdx >= 0 ? Math.min(6, sStr.length - dotIdx - 1) : 0;
            out = Number(out.toFixed(dec));
        }
        return out;
    }

    /** Caches 64 evenly spaced path sample points along an SVG geometry element. */
    static _getSliderPathSamples(ctx, pathId, pathEl) {
        if (!ctx || !pathEl) return null;
        if (typeof pathEl.getTotalLength !== 'function' || typeof pathEl.getPointAtLength !== 'function') return null;
        if (!ctx.sliderSampleMap) ctx.sliderSampleMap = {};
        if (ctx.sliderSampleMap[pathId]) return ctx.sliderSampleMap[pathId];
        const totalLen = SmartSvgWidget._getCachedTotalLength(ctx, pathId, pathEl);
        if (!(totalLen > 0)) return null;
        const segs = 64;
        const samples = [];
        for (let s = 0; s <= segs; s++) {
            const len = (totalLen * s) / segs;
            const pt = pathEl.getPointAtLength(len);
            samples.push({ x: pt.x, y: pt.y, len: len });
        }
        const info = { totalLen: totalLen, samples: samples };
        ctx.sliderSampleMap[pathId] = info;
        return info;
    }

    /** Converts viewport client coordinates into target element local SVG coordinates. */
    static _screenPointToElementLocal(svgEl, el, clientX, clientY) {
        if (!svgEl || !el || typeof svgEl.createSVGPoint !== 'function' || typeof el.getScreenCTM !== 'function') {
            return null;
        }
        try {
            const ctm = el.getScreenCTM();
            if (!ctm || typeof ctm.inverse !== 'function') return null;
            const pt = svgEl.createSVGPoint();
            pt.x = clientX;
            pt.y = clientY;
            return pt.matrixTransform(ctm.inverse());
        } catch (_e) {
            return null;
        }
    }

    /** Projects a local SVG point onto the nearest path fraction [0..1], constraining active drags to +/-28% to avoid gap jumps. */
    static _projectPointToPathPct(ctx, pathId, pathEl, localPt, lastPct) {
        const info = SmartSvgWidget._getSliderPathSamples(ctx, pathId, pathEl);
        if (!info || !localPt) return isFinite(lastPct) ? lastPct : 0;
        const samples = info.samples;
        const n = samples.length - 1;
        let minIdx = 0;
        let maxIdx = n;
        if (lastPct !== null && lastPct !== undefined && isFinite(lastPct)) {
            const clampedLast = Math.max(0, Math.min(1, lastPct));
            const centerIdx = Math.round(clampedLast * n);
            const win = Math.max(4, Math.ceil(n * 0.28));
            minIdx = Math.max(0, centerIdx - win);
            maxIdx = Math.min(n, centerIdx + win);
        }
        let bestIdx = minIdx;
        let bestDist = Infinity;
        for (let s = minIdx; s <= maxIdx; s++) {
            const dx = samples[s].x - localPt.x;
            const dy = samples[s].y - localPt.y;
            const d2 = dx * dx + dy * dy;
            if (d2 < bestDist) {
                bestDist = d2;
                bestIdx = s;
            }
        }
        let loLen = bestIdx > minIdx ? samples[bestIdx - 1].len : samples[bestIdx].len;
        let hiLen = bestIdx < maxIdx ? samples[bestIdx + 1].len : samples[bestIdx].len;
        for (let step = 0; step < 6 && hiLen > loLen; step++) {
            const m1 = loLen + (hiLen - loLen) / 3;
            const m2 = hiLen - (hiLen - loLen) / 3;
            const p1 = pathEl.getPointAtLength(m1);
            const p2 = pathEl.getPointAtLength(m2);
            const d1 = (p1.x - localPt.x) * (p1.x - localPt.x) + (p1.y - localPt.y) * (p1.y - localPt.y);
            const d2 = (p2.x - localPt.x) * (p2.x - localPt.x) + (p2.y - localPt.y) * (p2.y - localPt.y);
            if (d1 < d2) hiLen = m2;
            else loLen = m1;
        }
        const finalLen = (loLen + hiLen) * 0.5;
        return Math.max(0, Math.min(1, finalLen / info.totalLen));
    }

    /** Translates a knob element cleanly so its center tracks the path at percentage pct. */
    static _applySliderKnobPosition(ctx, behavior, pathEl, knobEl, pct) {
        if (!ctx || !pathEl || !knobEl || typeof pathEl.getPointAtLength !== 'function') return;
        const totalLen = SmartSvgWidget._getCachedTotalLength(ctx, behavior.target, pathEl);
        if (!(totalLen > 0)) return;
        const clampedPct = Math.max(0, Math.min(1, isFinite(pct) ? pct : 0));
        const effPct = behavior.reverse ? (1 - clampedPct) : clampedPct;
        let targetX = 0;
        let targetY = 0;
        try {
            const pt = pathEl.getPointAtLength(effPct * totalLen);
            targetX = pt.x;
            targetY = pt.y;
            if (ctx.svgEl && typeof (ctx.rootSvg || ctx.svgEl).createSVGPoint === 'function' && pathEl.parentNode && knobEl.parentNode && pathEl.parentNode !== knobEl.parentNode) {
                const pathCtm = typeof pathEl.getCTM === 'function' ? pathEl.getCTM() : null;
                const knobParentCtm = typeof knobEl.parentNode.getCTM === 'function' ? knobEl.parentNode.getCTM() : null;
                if (pathCtm && knobParentCtm) {
                    const svgPt = (ctx.rootSvg || ctx.svgEl).createSVGPoint();
                    svgPt.x = pt.x;
                    svgPt.y = pt.y;
                    const mapped = svgPt.matrixTransform(knobParentCtm.inverse().multiply(pathCtm));
                    targetX = mapped.x;
                    targetY = mapped.y;
                }
            }
        } catch (_e) {
            return;
        }
        const box = SmartSvgWidget._getCachedBBox(ctx, behavior.knob, knobEl);
        let restCx = box ? (box.x + box.width * 0.5) : 0;
        let restCy = box ? (box.y + box.height * 0.5) : 0;
        const baseTx = SmartSvgWidget._getBaseTransform(ctx, behavior.knob, knobEl);
        if (baseTx && ctx.svgEl && typeof (ctx.rootSvg || ctx.svgEl).createSVGPoint === 'function') {
            if (!ctx.knobRestCenterMap) ctx.knobRestCenterMap = {};
            if (!ctx.knobRestCenterMap[behavior.knob]) {
                let ctmCenter = { x: restCx, y: restCy };
                try {
                    if (knobEl.transform && knobEl.transform.baseVal && knobEl.transform.baseVal.numberOfItems > 0) {
                        const cons = knobEl.transform.baseVal.consolidate();
                        if (cons && cons.matrix) {
                            const tp = (ctx.rootSvg || ctx.svgEl).createSVGPoint();
                            tp.x = restCx;
                            tp.y = restCy;
                            const outPt = tp.matrixTransform(cons.matrix);
                            ctmCenter = { x: outPt.x, y: outPt.y };
                        }
                    }
                } catch (_err) { /* ignore */ }
                ctx.knobRestCenterMap[behavior.knob] = ctmCenter;
            }
            restCx = ctx.knobRestCenterMap[behavior.knob].x;
            restCy = ctx.knobRestCenterMap[behavior.knob].y;
        }
        const dx = targetX - restCx;
        const dy = targetY - restCy;
        const tr = 'translate(' + dx.toFixed(2) + ' ' + dy.toFixed(2) + ')';
        knobEl.setAttribute('transform', baseTx ? (tr + ' ' + baseTx) : tr);
    }

    /** Creates or syncs an invisible wide hit-stroke clone after the path, progress bar, and knob in the same parent. */
    static _ensureSliderHitOverlay(ctx, behaviorIdx, behavior, targetEl, knobEl) {
        if (!ctx || !targetEl || !targetEl.parentNode) return null;
        if (!ctx.sliderHitMap) ctx.sliderHitMap = {};
        let hitEl = ctx.sliderHitMap[behaviorIdx];
        const tag = String(targetEl.tagName || '').toLowerCase();
        const parent = targetEl.parentNode;
        const children = parent.children || parent.childNodes;
        let anchorEl = targetEl;
        let maxIdx = children ? Array.prototype.indexOf.call(children, targetEl) : -1;
        if (knobEl && knobEl.parentNode === parent && children) {
            const kIdx = Array.prototype.indexOf.call(children, knobEl);
            if (kIdx > maxIdx) {
                maxIdx = kIdx;
                anchorEl = knobEl;
            }
        }
        const bpBehaviors = ctx.blueprint && Array.isArray(ctx.blueprint.behaviors) ? ctx.blueprint.behaviors : [];
        const idMap = ctx.idMap || {};
        for (let bi = 0; bi < bpBehaviors.length; bi++) {
            const pb = bpBehaviors[bi];
            if (!pb || pb.type !== 'progress' || !pb.target) continue;
            const pEl = idMap[pb.target];
            if (pEl && pEl.parentNode === parent && children) {
                const pIdx = Array.prototype.indexOf.call(children, pEl);
                if (pIdx > maxIdx) {
                    maxIdx = pIdx;
                    anchorEl = pEl;
                }
            }
        }
        const needCreate = !hitEl || hitEl.parentNode !== parent || String(hitEl.tagName || '').toLowerCase() !== tag;
        if (needCreate) {
            if (hitEl && hitEl.parentNode) hitEl.parentNode.removeChild(hitEl);
            hitEl = document.createElementNS('http://www.w3.org/2000/svg', tag || 'path');
            hitEl.setAttribute('data-ds-runtime', '1');
            hitEl.setAttribute('fill', 'none');
            hitEl.setAttribute('stroke', 'rgba(0,0,0,0)');
            hitEl.setAttribute('stroke-linecap', 'round');
            hitEl.setAttribute('stroke-linejoin', 'round');
            hitEl.setAttribute('pointer-events', 'stroke');
            hitEl.style.cursor = 'grab';
            hitEl.style.touchAction = 'none';
            ctx.sliderHitMap[behaviorIdx] = hitEl;
        }
        if (needCreate || hitEl.previousSibling !== anchorEl) {
            if (anchorEl.nextSibling) parent.insertBefore(hitEl, anchorEl.nextSibling);
            else parent.appendChild(hitEl);
        }
        hitEl.setAttribute('data-ds-slider-idx', String(behaviorIdx));
        const hitW = isFinite(Number(behavior.hitWidth)) && Number(behavior.hitWidth) >= 12 ? Number(behavior.hitWidth) : 28;
        hitEl.setAttribute('stroke-width', String(hitW));
        const geomAttrs = ['d', 'x1', 'y1', 'x2', 'y2', 'points', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'width', 'height', 'transform'];
        for (let g = 0; g < geomAttrs.length; g++) {
            const attr = geomAttrs[g];
            const val = targetEl.getAttribute(attr);
            if (val !== null) {
                if (hitEl.getAttribute(attr) !== val) hitEl.setAttribute(attr, val);
            } else if (hitEl.hasAttribute(attr)) {
                hitEl.removeAttribute(attr);
            }
        }
        return hitEl;
    }

    static _applyFillClipProgress(ctx, targetId, el, pct, direction) {
        if (!ctx.svgEl) return;
        const box = SmartSvgWidget._getCachedBBox(ctx, targetId, el);
        if (!box || box.width <= 0 || box.height <= 0) return;

        if (!ctx.clipRectMap) ctx.clipRectMap = {};
        let rect = ctx.clipRectMap[targetId];
        if (!rect) {
            const ns = 'http://www.w3.org/2000/svg';
            let defs = ctx.svgEl.querySelector('defs');
            if (!defs) {
                defs = document.createElementNS(ns, 'defs');
                defs.setAttribute('data-ds-runtime', '1');
                ctx.svgEl.insertBefore(defs, ctx.svgEl.firstChild);
            }
            const clipId = (ctx.instancePrefix || 'ds-svg-') + 'clip-' + targetId;
            const clip = document.createElementNS(ns, 'clipPath');
            clip.setAttribute('id', clipId);
            clip.setAttribute('data-ds-runtime', '1');
            const attrClip = String(el.getAttribute('clip-path') || '').trim();
            const styleClip = (el.style && el.style.clipPath) ? String(el.style.clipPath).trim() : '';
            const existingClip = (styleClip && styleClip !== 'none') ? styleClip : ((attrClip && attrClip !== 'none') ? attrClip : '');
            if (existingClip && existingClip.indexOf('#' + clipId) === -1) {
                clip.setAttribute('clip-path', existingClip);
            }
            if (styleClip && styleClip !== 'none') {
                el.style.clipPath = '';
            }
            rect = document.createElementNS(ns, 'rect');
            clip.appendChild(rect);
            defs.appendChild(clip);
            el.setAttribute('clip-path', 'url(#' + clipId + ')');
            ctx.clipRectMap[targetId] = rect;
        }

        const p = Math.max(0, Math.min(1, pct));
        if (direction === 'down') {
            rect.setAttribute('x', box.x);
            rect.setAttribute('y', box.y);
            rect.setAttribute('width', box.width);
            rect.setAttribute('height', box.height * p);
        } else if (direction === 'left') {
            const w = box.width * p;
            rect.setAttribute('x', box.x + (box.width - w));
            rect.setAttribute('y', box.y);
            rect.setAttribute('width', w);
            rect.setAttribute('height', box.height);
        } else if (direction === 'right') {
            rect.setAttribute('x', box.x);
            rect.setAttribute('y', box.y);
            rect.setAttribute('width', box.width * p);
            rect.setAttribute('height', box.height);
        } else {
            const h = box.height * p;
            rect.setAttribute('x', box.x);
            rect.setAttribute('y', box.y + (box.height - h));
            rect.setAttribute('width', box.width);
            rect.setAttribute('height', h);
        }
    }

    /** Parses CSV, JSON number arrays, {t,v} snapshots, key-value maps, or multi-series payloads into finite numbers. */
    static _parseGraphSeries(rawVal, seriesIndex) {
        if (rawVal === undefined || rawVal === null || rawVal === '') return [];
        let data = rawVal;
        if (typeof data === 'string') {
            const s = data.trim();
            if (!s) return [];
            if (s.charAt(0) === '[' || s.charAt(0) === '{') {
                try {
                    data = JSON.parse(s);
                } catch (_e) {
                    const stripped = s.replace(/^[\{\[]|[\]\}]$/g, '');
                    data = stripped.split(/[,;\n]+/);
                }
            } else {
                data = s.split(/[,;\n]+/);
            }
        }

        const extractArray = function (arr) {
            if (!Array.isArray(arr) || arr.length === 0) return [];
            const first = arr[0];
            if (typeof first === 'object' && first !== null && !Array.isArray(first) && !('v' in first) && !('value' in first) && (Array.isArray(first.data) || Array.isArray(first.values))) {
                const idx = Math.max(0, parseInt(seriesIndex, 10) || 0);
                const picked = arr[idx] || first;
                return extractArray(picked.data || picked.values || []);
            }
            if (typeof first === 'object' && first !== null && !Array.isArray(first) && ('v' in first || 'value' in first)) {
                const items = [];
                let allTimed = true;
                for (let i = 0; i < arr.length; i++) {
                    const it = arr[i];
                    if (!it || typeof it !== 'object') continue;
                    const vNum = Number('v' in it ? it.v : it.value);
                    if (!isFinite(vNum)) continue;
                    const tRaw = it.t !== undefined ? it.t : (it.timestamp !== undefined ? it.timestamp : it.x);
                    let tKey = NaN;
                    if (typeof tRaw === 'number' && isFinite(tRaw)) {
                        tKey = tRaw;
                    } else if (typeof tRaw === 'string' && tRaw.trim() !== '') {
                        const tTrim = tRaw.trim();
                        if (/^[+-]?\d+(\.\d+)?$/.test(tTrim)) {
                            tKey = parseFloat(tTrim);
                        } else {
                            const parsedMs = Date.parse(tTrim);
                            if (isFinite(parsedMs)) tKey = parsedMs;
                        }
                    }
                    if (!isFinite(tKey)) allTimed = false;
                    items.push({ v: vNum, t: tKey, i: i });
                }
                if (allTimed && items.length > 1) {
                    items.sort(function (a, b) {
                        return a.t !== b.t ? (a.t - b.t) : (a.i - b.i);
                    });
                }
                const outSnap = [];
                for (let j = 0; j < items.length; j++) outSnap.push(items[j].v);
                return outSnap;
            }
            const out = [];
            for (let k = 0; k < arr.length; k++) {
                const item = arr[k];
                if (Array.isArray(item) && item.length >= 2) {
                    const yNum = Number(item[1]);
                    if (isFinite(yNum)) out.push(yNum);
                } else if (typeof item === 'number') {
                    if (isFinite(item)) out.push(item);
                } else if (typeof item === 'string') {
                    const trimmed = item.trim();
                    if (trimmed !== '') {
                        const n = Number(trimmed);
                        if (isFinite(n)) out.push(n);
                    }
                }
            }
            return out;
        };

        if (Array.isArray(data)) return extractArray(data);
        if (typeof data === 'object' && data !== null) {
            if (Array.isArray(data.series)) {
                const sIdx = Math.max(0, parseInt(seriesIndex, 10) || 0);
                const ser = data.series[sIdx] || data.series[0];
                return extractArray(ser && (ser.data || ser.values) ? (ser.data || ser.values) : (Array.isArray(ser) ? ser : []));
            }
            if (Array.isArray(data.data)) return extractArray(data.data);
            if (Array.isArray(data.values)) return extractArray(data.values);
            const keys = Object.keys(data);
            if (keys.length === 0) return [];
            const allNumKeys = keys.every(function (k) {
                return k.trim() !== '' && isFinite(Number(k));
            });
            const orderedKeys = allNumKeys ? keys.slice().sort(function (a, b) { return Number(a) - Number(b); }) : keys;
            const mapOut = [];
            for (let m = 0; m < orderedKeys.length; m++) {
                const valNum = Number(data[orderedKeys[m]]);
                if (isFinite(valNum)) mapOut.push(valNum);
            }
            return mapOut;
        }
        return [];
    }

    /** Resolves series stroke/fill color from behavior override or target SVG element styling. */
    static _resolveGraphColor(b, targetEl) {
        if (b && b.color) return BaseWidget.resolveCssColor(b.color);
        if (targetEl) {
            const candidates = [
                targetEl.style ? targetEl.style.stroke : '',
                targetEl.getAttribute ? targetEl.getAttribute('stroke') : '',
                targetEl.style ? targetEl.style.fill : '',
                targetEl.getAttribute ? targetEl.getAttribute('fill') : ''
            ];
            for (let i = 0; i < candidates.length; i++) {
                const raw = String(candidates[i] || '').trim();
                const low = raw.toLowerCase();
                if (!raw || low === 'none' || low === 'transparent') continue;
                return raw.charAt(0) === '@' ? BaseWidget.resolveCssColor(raw) : raw;
            }
        }
        return 'var(--ds-accent, #67e8f9)';
    }

    static _graphCacheKey(rawVal, b, col) {
        let valStr = '';
        if (typeof rawVal === 'string') valStr = rawVal;
        else {
            try { valStr = JSON.stringify(rawVal); } catch (_e) { valStr = String(rawVal); }
        }
        return valStr + '|' + col + '|' + [
            b.style || 'area',
            b.smooth === false ? '0' : '1',
            b.min != null ? b.min : '',
            b.max != null ? b.max : '',
            b.strokeWidth != null ? b.strokeWidth : '',
            b.fillOpacity != null ? b.fillOpacity : '',
            b.barRadius != null ? b.barRadius : '',
            b.barGap != null ? b.barGap : '',
            b.showEndDot === true ? '1' : '0',
            b.zeroLine === true ? '1' : '0',
            b.negativeColor || '',
            b.seriesIndex != null ? b.seriesIndex : 0
        ].join(':');
    }

    /** Builds a Fritsch-Carlson monotone cubic Bezier SVG path through pts without overshooting extrema. */
    static _buildMonotonePath(pts) {
        const n = pts.length;
        if (n < 2) return '';
        if (n === 2) {
            return 'M ' + pts[0].x.toFixed(2) + ' ' + pts[0].y.toFixed(2) +
                ' L ' + pts[1].x.toFixed(2) + ' ' + pts[1].y.toFixed(2);
        }
        const dx = [];
        const slopes = [];
        for (let i = 0; i < n - 1; i++) {
            const d = pts[i + 1].x - pts[i].x;
            dx.push(d);
            slopes.push(d > 0 ? (pts[i + 1].y - pts[i].y) / d : 0);
        }
        const m = new Array(n);
        m[0] = slopes[0];
        m[n - 1] = slopes[n - 2];
        for (let k = 1; k < n - 1; k++) {
            if (slopes[k - 1] * slopes[k] <= 0) m[k] = 0;
            else m[k] = (slopes[k - 1] + slopes[k]) * 0.5;
        }
        for (let j = 0; j < n - 1; j++) {
            if (Math.abs(slopes[j]) < 1e-6) {
                m[j] = 0;
                m[j + 1] = 0;
            } else {
                const a = m[j] / slopes[j];
                const b = m[j + 1] / slopes[j];
                const h = Math.hypot(a, b);
                if (h > 3) {
                    const t = 3 / h;
                    m[j] = t * a * slopes[j];
                    m[j + 1] = t * b * slopes[j];
                }
            }
        }
        let dStr = 'M ' + pts[0].x.toFixed(2) + ' ' + pts[0].y.toFixed(2);
        for (let s = 0; s < n - 1; s++) {
            const stepX = dx[s] / 3;
            const c1x = pts[s].x + stepX;
            const c1y = pts[s].y + m[s] * stepX;
            const c2x = pts[s + 1].x - stepX;
            const c2y = pts[s + 1].y - m[s + 1] * stepX;
            dStr += ' C ' + c1x.toFixed(2) + ' ' + c1y.toFixed(2) + ', ' +
                c2x.toFixed(2) + ' ' + c2y.toFixed(2) + ', ' +
                pts[s + 1].x.toFixed(2) + ' ' + pts[s + 1].y.toFixed(2);
        }
        return dStr;
    }

    /** Renders a live SVG line, area, or bar chart inside targetEl's bounding box cleanly as runtime overlay nodes. */
    static _applyGraphBehavior(ctx, behaviorIdx, b, targetEl, rawVal, resolvedColor) {
        if (!ctx || !ctx.svgEl || !targetEl || !targetEl.parentNode) return;
        if (!ctx.graphBaseOpacity) ctx.graphBaseOpacity = new WeakMap();
        if (!ctx.graphBaseOpacity.has(targetEl)) {
            ctx.graphBaseOpacity.set(targetEl, targetEl.style ? targetEl.style.opacity : '');
        }
        if (!ctx.graphGroupMap) ctx.graphGroupMap = {};

        const vals = SmartSvgWidget._parseGraphSeries(rawVal, b.seriesIndex);
        const chartStyle = b.style || 'area';
        const minReq = chartStyle === 'bar' ? 1 : 2;
        if (vals.length < minReq) {
            const oldG = ctx.graphGroupMap[behaviorIdx];
            if (oldG && oldG.parentNode) oldG.parentNode.removeChild(oldG);
            delete ctx.graphGroupMap[behaviorIdx];
            if (targetEl.style) targetEl.style.opacity = ctx.graphBaseOpacity.get(targetEl) || '';
            return;
        }

        const box = SmartSvgWidget._getCachedBBox(ctx, b.target, targetEl);
        if (!box || box.width <= 1 || box.height <= 1) return;

        if (targetEl.style) targetEl.style.opacity = '0';

        const ns = 'http://www.w3.org/2000/svg';
        let g = ctx.graphGroupMap[behaviorIdx];
        if (!g || g.parentNode !== targetEl.parentNode) {
            if (g && g.parentNode) g.parentNode.removeChild(g);
            g = document.createElementNS(ns, 'g');
            g.setAttribute('data-ds-runtime', '1');
            g.setAttribute('data-ds-graph-idx', String(behaviorIdx));
            g.setAttribute('pointer-events', 'none');
            if (targetEl.nextSibling) targetEl.parentNode.insertBefore(g, targetEl.nextSibling);
            else targetEl.parentNode.appendChild(g);
            ctx.graphGroupMap[behaviorIdx] = g;
        }
        const txAttr = targetEl.getAttribute('transform');
        if (txAttr) g.setAttribute('transform', txAttr);
        else g.removeAttribute('transform');
        const clipAttr = targetEl.getAttribute('clip-path');
        if (clipAttr) g.setAttribute('clip-path', clipAttr);
        else g.removeAttribute('clip-path');
        g.textContent = '';

        let dataMin = Infinity;
        let dataMax = -Infinity;
        for (let i = 0; i < vals.length; i++) {
            if (vals[i] < dataMin) dataMin = vals[i];
            if (vals[i] > dataMax) dataMax = vals[i];
        }
        const hasMin = b.min !== undefined && b.min !== null && b.min !== '' && isFinite(Number(b.min));
        const hasMax = b.max !== undefined && b.max !== null && b.max !== '' && isFinite(Number(b.max));
        let yMin = hasMin ? Number(b.min) : (chartStyle === 'bar' ? Math.min(0, dataMin) : dataMin);
        let yMax = hasMax ? Number(b.max) : (chartStyle === 'bar' ? Math.max(0, dataMax) : dataMax);
        if (yMax <= yMin) {
            yMin -= 1;
            yMax += 1;
        } else if (chartStyle !== 'bar' && !hasMin && !hasMax) {
            const padRange = (yMax - yMin) * 0.06;
            yMin -= padRange;
            yMax += padRange;
        }

        const color = resolvedColor || SmartSvgWidget._resolveGraphColor(b, targetEl);
        const strokeW = isFinite(Number(b.strokeWidth)) && Number(b.strokeWidth) > 0 ? Number(b.strokeWidth) : 2.2;
        const fillOp = isFinite(Number(b.fillOpacity)) ? Math.max(0, Math.min(1, Number(b.fillOpacity))) : 0.32;
        const showEndDot = b.showEndDot === true;
        const padX = (chartStyle !== 'bar' && showEndDot) ? Math.min(box.width * 0.08, strokeW + 2.5) : 0;
        const padY = chartStyle === 'bar' ? 0 : Math.min(box.height * 0.16, Math.max(1.5, strokeW * 1.1 + (showEndDot ? 2 : 0)));
        const plotLeft = box.x + padX;
        const plotW = Math.max(1, box.width - padX * 2);
        const plotTop = box.y + padY;
        const plotH = Math.max(1, box.height - padY * 2);
        const plotBottom = plotTop + plotH;

        const mapY = function (v) {
            const ratio = (v - yMin) / (yMax - yMin);
            return plotBottom - Math.max(0, Math.min(1, ratio)) * plotH;
        };

        if (b.zeroLine === true && yMin < 0 && yMax > 0) {
            const zy = mapY(0);
            const zLine = document.createElementNS(ns, 'line');
            zLine.setAttribute('x1', plotLeft.toFixed(2));
            zLine.setAttribute('y1', zy.toFixed(2));
            zLine.setAttribute('x2', (plotLeft + plotW).toFixed(2));
            zLine.setAttribute('y2', zy.toFixed(2));
            zLine.setAttribute('stroke', 'var(--ds-textMuted, #94a3b8)');
            zLine.setAttribute('stroke-opacity', '0.45');
            zLine.setAttribute('stroke-width', '1');
            zLine.setAttribute('stroke-dasharray', '3 3');
            g.appendChild(zLine);
        }

        if (chartStyle === 'bar') {
            const count = vals.length;
            const gap = (b.barGap !== undefined && b.barGap !== null && b.barGap !== '' && isFinite(Number(b.barGap)))
                ? Math.max(0, Number(b.barGap))
                : Math.max(1.5, Math.min(6, plotW / Math.max(1, count * 4)));
            const bw = Math.max(1.5, (plotW - gap * Math.max(0, count - 1)) / count);
            const stepX = count > 1 ? ((plotW - bw) / (count - 1)) : 0;
            const baseR = (b.barRadius !== undefined && b.barRadius !== null && b.barRadius !== '' && isFinite(Number(b.barRadius)))
                ? Math.max(0, Number(b.barRadius))
                : Math.min(3, bw * 0.35);
            const zeroY = mapY(Math.max(yMin, Math.min(yMax, 0)));
            const negColor = b.negativeColor ? BaseWidget.resolveCssColor(b.negativeColor) : color;

            for (let bi = 0; bi < count; bi++) {
                const v = vals[bi];
                const vy = mapY(v);
                const bh = Math.max(1.5, Math.abs(vy - zeroY));
                const by = v >= 0 ? Math.min(vy, zeroY - (Math.abs(vy - zeroY) < 1.5 ? 1.5 : 0)) : zeroY;
                const bx = plotLeft + bi * stepX;
                const rx = Math.min(baseR, bw * 0.5, bh * 0.5);
                const rEl = document.createElementNS(ns, 'rect');
                rEl.setAttribute('x', bx.toFixed(2));
                rEl.setAttribute('y', by.toFixed(2));
                rEl.setAttribute('width', bw.toFixed(2));
                rEl.setAttribute('height', bh.toFixed(2));
                if (rx > 0) {
                    rEl.setAttribute('rx', rx.toFixed(2));
                    rEl.setAttribute('ry', rx.toFixed(2));
                }
                rEl.setAttribute('fill', v < 0 ? negColor : color);
                g.appendChild(rEl);
            }
            return;
        }

        const pts = [];
        const denom = vals.length - 1;
        for (let pi = 0; pi < vals.length; pi++) {
            pts.push({
                x: plotLeft + (pi / denom) * plotW,
                y: mapY(vals[pi])
            });
        }
        let lineD = '';
        if (b.smooth === false) {
            lineD = 'M ' + pts[0].x.toFixed(2) + ' ' + pts[0].y.toFixed(2);
            for (let li = 1; li < pts.length; li++) {
                lineD += ' L ' + pts[li].x.toFixed(2) + ' ' + pts[li].y.toFixed(2);
            }
        } else {
            lineD = SmartSvgWidget._buildMonotonePath(pts);
        }

        if (chartStyle === 'area' && fillOp > 0) {
            let defs = ctx.svgEl.querySelector('defs');
            if (!defs) {
                defs = document.createElementNS(ns, 'defs');
                defs.setAttribute('data-ds-runtime', '1');
                ctx.svgEl.insertBefore(defs, ctx.svgEl.firstChild);
            }
            if (!ctx.graphGradMap) ctx.graphGradMap = {};
            const gradId = (ctx.instancePrefix || 'ds-svg-') + 'ggrad-' + behaviorIdx;
            let grad = ctx.graphGradMap[behaviorIdx];
            if (!grad || grad.parentNode !== defs) {
                if (grad && grad.parentNode) grad.parentNode.removeChild(grad);
                grad = document.createElementNS(ns, 'linearGradient');
                grad.setAttribute('id', gradId);
                grad.setAttribute('data-ds-runtime', '1');
                grad.setAttribute('x1', '0');
                grad.setAttribute('y1', '0');
                grad.setAttribute('x2', '0');
                grad.setAttribute('y2', '1');
                const s1 = document.createElementNS(ns, 'stop');
                s1.setAttribute('offset', '0%');
                const s2 = document.createElementNS(ns, 'stop');
                s2.setAttribute('offset', '100%');
                grad.appendChild(s1);
                grad.appendChild(s2);
                defs.appendChild(grad);
                ctx.graphGradMap[behaviorIdx] = grad;
            }
            const stops = grad.children;
            if (stops && stops.length >= 2) {
                stops[0].setAttribute('stop-color', color);
                stops[0].setAttribute('stop-opacity', fillOp.toFixed(3));
                stops[1].setAttribute('stop-color', color);
                stops[1].setAttribute('stop-opacity', (fillOp * 0.08).toFixed(3));
            }
            const areaPath = document.createElementNS(ns, 'path');
            const areaD = lineD + ' L ' + pts[pts.length - 1].x.toFixed(2) + ' ' + plotBottom.toFixed(2) +
                ' L ' + pts[0].x.toFixed(2) + ' ' + plotBottom.toFixed(2) + ' Z';
            areaPath.setAttribute('d', areaD);
            areaPath.setAttribute('fill', 'url(#' + gradId + ')');
            areaPath.setAttribute('stroke', 'none');
            g.appendChild(areaPath);
        }

        const strokePath = document.createElementNS(ns, 'path');
        strokePath.setAttribute('d', lineD);
        strokePath.setAttribute('fill', 'none');
        strokePath.setAttribute('stroke', color);
        strokePath.setAttribute('stroke-width', strokeW.toFixed(2));
        strokePath.setAttribute('stroke-linecap', 'round');
        strokePath.setAttribute('stroke-linejoin', 'round');
        g.appendChild(strokePath);

        if (showEndDot) {
            const lastPt = pts[pts.length - 1];
            const dot = document.createElementNS(ns, 'circle');
            dot.setAttribute('cx', lastPt.x.toFixed(2));
            dot.setAttribute('cy', lastPt.y.toFixed(2));
            dot.setAttribute('r', Math.max(2.4, strokeW + 1.1).toFixed(2));
            dot.setAttribute('fill', color);
            dot.setAttribute('stroke', 'var(--ds-surface, #0F2E52)');
            dot.setAttribute('stroke-width', '1.4');
            g.appendChild(dot);
        }
    }

    static _imageGeomKey(targetEl) {
        if (!targetEl) return '';
        let geom = '';
        if (typeof targetEl.getBBox === 'function') {
            try {
                const bx = targetEl.getBBox();
                if (bx) {
                    geom = Math.round(bx.x * 10) + ',' + Math.round(bx.y * 10) + ',' + Math.round(bx.width * 10) + ',' + Math.round(bx.height * 10);
                }
            } catch (_e) {}
        }
        const tx = targetEl.getAttribute ? (targetEl.getAttribute('transform') || '') : '';
        return geom + '|' + tx;
    }

    static _setSvgImageHref(imgEl, url) {
        if (!imgEl) return;
        const xlinkNs = 'http://www.w3.org/1999/xlink';
        if (!url) {
            imgEl.removeAttribute('href');
            imgEl.removeAttribute('xlink:href');
            if (typeof imgEl.removeAttributeNS === 'function') {
                imgEl.removeAttributeNS(xlinkNs, 'href');
            }
            return;
        }
        imgEl.setAttribute('href', url);
        if (typeof imgEl.setAttributeNS === 'function') {
            imgEl.setAttributeNS(xlinkNs, 'xlink:href', url);
        } else {
            imgEl.setAttribute('xlink:href', url);
        }
    }

    static _cleanupImageNodes(ctx) {
        if (!ctx || !ctx.imageNodeMap) return;
        const keys = Object.keys(ctx.imageNodeMap);
        for (let i = 0; i < keys.length; i++) {
            const node = ctx.imageNodeMap[keys[i]];
            if (node) {
                node.onload = null;
                node.onerror = null;
            }
        }
    }

    static _applyImageBehavior(ctx, behaviorIdx, b, targetEl, rawVal) {
        if (!ctx || !ctx.svgEl || !targetEl || !targetEl.parentNode) return;
        const ns = 'http://www.w3.org/2000/svg';
        const tagLower = targetEl.nodeName ? String(targetEl.nodeName).toLowerCase() : '';
        const isNativeImage = tagLower === 'image';
        const resolved = SmartSvgWidget._resolveImageUrl(rawVal, b.fallback);

        let par = 'xMidYMid slice';
        if (b.fit === 'contain') par = 'xMidYMid meet';
        else if (b.fit === 'stretch') par = 'none';

        if (!ctx.imageNodeMap) ctx.imageNodeMap = {};
        if (!ctx.imageClipMap) ctx.imageClipMap = {};
        if (!ctx.imageLoadState) ctx.imageLoadState = {};
        if (!ctx.imageBaseOpacity) ctx.imageBaseOpacity = new WeakMap();

        if (!isNativeImage && !ctx.imageBaseOpacity.has(targetEl)) {
            ctx.imageBaseOpacity.set(targetEl, (targetEl.style && targetEl.style.opacity) ? targetEl.style.opacity : '');
        }
        const restorePlaceholder = function () {
            if (!isNativeImage && targetEl.style) {
                targetEl.style.opacity = ctx.imageBaseOpacity.get(targetEl) || '';
            }
        };

        let imgEl = null;
        if (isNativeImage) {
            imgEl = targetEl;
            ctx.imageNodeMap[behaviorIdx] = imgEl;
        } else {
            let bx = null;
            try {
                if (typeof targetEl.getBBox === 'function') bx = targetEl.getBBox();
            } catch (_e) {}
            if (!bx || !(bx.width > 0) || !(bx.height > 0)) return;

            imgEl = ctx.imageNodeMap[behaviorIdx];
            if (!imgEl || imgEl.parentNode !== targetEl.parentNode) {
                if (imgEl && imgEl.parentNode) imgEl.parentNode.removeChild(imgEl);
                imgEl = document.createElementNS(ns, 'image');
                imgEl.setAttribute('data-ds-runtime', '1');
                imgEl.setAttribute('data-ds-img-idx', String(behaviorIdx));
                imgEl.setAttribute('pointer-events', 'none');
                if (targetEl.nextSibling) targetEl.parentNode.insertBefore(imgEl, targetEl.nextSibling);
                else targetEl.parentNode.appendChild(imgEl);
                ctx.imageNodeMap[behaviorIdx] = imgEl;
            }
            imgEl.setAttribute('x', bx.x.toFixed(2));
            imgEl.setAttribute('y', bx.y.toFixed(2));
            imgEl.setAttribute('width', bx.width.toFixed(2));
            imgEl.setAttribute('height', bx.height.toFixed(2));
            const txAttr = targetEl.getAttribute('transform');
            if (txAttr) imgEl.setAttribute('transform', txAttr);
            else imgEl.removeAttribute('transform');

            if (b.clip !== false && tagLower !== 'g') {
                let defs = ctx.svgEl.querySelector('defs');
                if (!defs) {
                    defs = document.createElementNS(ns, 'defs');
                    ctx.svgEl.insertBefore(defs, ctx.svgEl.firstChild);
                }
                const clipId = (ctx.instancePrefix || 'ds-svg-') + 'iclip-' + behaviorIdx;
                let clipEl = ctx.imageClipMap[behaviorIdx];
                if (!clipEl || clipEl.parentNode !== defs) {
                    if (clipEl && clipEl.parentNode) clipEl.parentNode.removeChild(clipEl);
                    clipEl = document.createElementNS(ns, 'clipPath');
                    clipEl.setAttribute('id', clipId);
                    clipEl.setAttribute('data-ds-runtime', '1');
                    defs.appendChild(clipEl);
                    ctx.imageClipMap[behaviorIdx] = clipEl;
                }
                const shapeClone = targetEl.cloneNode(false);
                shapeClone.removeAttribute('id');
                shapeClone.removeAttribute('data-ds-orig-id');
                shapeClone.removeAttribute('data-ds-src-path');
                shapeClone.removeAttribute('transform');
                shapeClone.removeAttribute('clip-path');
                shapeClone.removeAttribute('mask');
                shapeClone.removeAttribute('filter');
                shapeClone.removeAttribute('style');
                shapeClone.removeAttribute('class');
                shapeClone.removeAttribute('fill');
                shapeClone.removeAttribute('stroke');
                shapeClone.removeAttribute('stroke-width');
                shapeClone.removeAttribute('opacity');
                clipEl.textContent = '';
                clipEl.appendChild(shapeClone);
                imgEl.setAttribute('clip-path', 'url(#' + clipId + ')');
            } else {
                imgEl.removeAttribute('clip-path');
            }
        }

        imgEl.setAttribute('preserveAspectRatio', par);
        const state = ctx.imageLoadState[behaviorIdx] || (ctx.imageLoadState[behaviorIdx] = { seq: 0 });
        state.seq += 1;
        const seq = state.seq;
        const hidePlaceholder = b.hidePlaceholder !== false;

        if (!resolved.primary) {
            imgEl.onload = null;
            imgEl.onerror = null;
            imgEl.style.visibility = 'hidden';
            SmartSvgWidget._setSvgImageHref(imgEl, '');
            restorePlaceholder();
            return;
        }

        const applyShow = function () {
            if (!ctx || !ctx.svgEl || state.seq !== seq) return;
            imgEl.style.visibility = '';
            if (!isNativeImage && hidePlaceholder && targetEl.style) {
                targetEl.style.opacity = '0';
            }
        };

        const curHref = imgEl.getAttribute('href') || '';
        const sameLoaded = curHref === resolved.primary && state.lastLoadedUrl === resolved.primary;
        if (sameLoaded) {
            applyShow();
            return;
        }

        if (!isNativeImage) {
            imgEl.style.visibility = 'hidden';
            restorePlaceholder();
        }
        let triedFallback = false;
        imgEl.onload = function () {
            if (state.seq !== seq) return;
            state.lastLoadedUrl = imgEl.getAttribute('href') || resolved.primary;
            applyShow();
        };
        imgEl.onerror = function () {
            if (state.seq !== seq) return;
            if (!triedFallback && resolved.fallback && resolved.fallback !== (imgEl.getAttribute('href') || '')) {
                triedFallback = true;
                SmartSvgWidget._setSvgImageHref(imgEl, resolved.fallback);
                return;
            }
            state.lastLoadedUrl = '';
            imgEl.style.visibility = 'hidden';
            restorePlaceholder();
        };
        SmartSvgWidget._setSvgImageHref(imgEl, resolved.primary);
    }

    static _stopAnimationLoop(ctx) {
        if (!ctx) return;
        if (ctx.animRafId) {
            cancelAnimationFrame(ctx.animRafId);
            ctx.animRafId = null;
        }
        ctx.animTargets = [];
    }

    static _syncAnimationLoop(ctx, targets) {
        if (!ctx) return;
        ctx.animTargets = targets || [];
        if (ctx.animTargets.length === 0) {
            SmartSvgWidget._stopAnimationLoop(ctx);
            return;
        }
        if (!ctx.animState) ctx.animState = {};
        if (ctx.animRafId) return;

        let lastTs = 0;
        const step = function (ts) {
            if (!ctx.animTargets || ctx.animTargets.length === 0 || ctx.paused) {
                ctx.animRafId = null;
                return;
            }
            if (!lastTs) lastTs = ts;
            const dt = Math.min(0.1, (ts - lastTs) / 1000);
            lastTs = ts;

            for (let i = 0; i < ctx.animTargets.length; i++) {
                const item = ctx.animTargets[i];
                if (item.kind === 'flow') {
                    const key = 'flow:' + item.target;
                    const prev = ctx.animState[key] || 0;
                    const next = (prev - item.pxPerSec * dt) % 10000;
                    ctx.animState[key] = next;
                    item.el.style.strokeDashoffset = next.toFixed(1);
                } else if (item.kind === 'spin') {
                    const key = 'spin:' + item.target;
                    const prevDeg = ctx.animState[key] || 0;
                    const nextDeg = (prevDeg + (item.rpm * 6) * dt) % 360;
                    ctx.animState[key] = nextDeg;
                    const baseTx = SmartSvgWidget._getBaseTransform(ctx, item.target, item.el);
                    const rotTx = 'rotate(' + nextDeg.toFixed(1) + ' ' + item.px + ' ' + item.py + ')';
                    item.el.setAttribute('transform', baseTx ? (rotTx + ' ' + baseTx) : rotTx);
                }
            }
            ctx.animRafId = requestAnimationFrame(step);
        };
        ctx.animRafId = requestAnimationFrame(step);
    }

    static syncThemeVarsOnHost(hostEl, c, blueprint, cacheState) {
        if (!hostEl) return;
        const themeSig = (typeof BaseWidget.getThemeColorsSignature === 'function')
            ? BaseWidget.getThemeColorsSignature()
            : '';
        const deactFlag = c && c.deactivated === true ? '1' : '0';
        const fullThemeSig = themeSig + '|' + deactFlag;

        if (cacheState.themeSig !== fullThemeSig) {
            cacheState.themeSig = fullThemeSig;
            const tc = (typeof MASTER_SETTINGS !== 'undefined' && MASTER_SETTINGS.themeColors) ? MASTER_SETTINGS.themeColors : {};
            const defs = (typeof MasterLayout !== 'undefined' && Array.isArray(MasterLayout.THEME_TOKEN_DEFS))
                ? MasterLayout.THEME_TOKEN_DEFS
                : [];
            for (let i = 0; i < defs.length; i++) {
                const k = defs[i].key;
                if (tc[k] !== undefined && tc[k] !== null) {
                    hostEl.style.setProperty('--ds-' + k, String(tc[k]));
                }
            }
            if (deactFlag === '1') {
                const deact = BaseWidget.getDeactivatedColor(c);
                const deactAcc = BaseWidget.getDeactivatedColorAccent(c);
                hostEl.style.setProperty('--ds-accent', deact);
                hostEl.style.setProperty('--ds-accentSoft', deact);
                hostEl.style.setProperty('--ds-accentSecondary', deactAcc);
                hostEl.style.setProperty('--ds-success', deact);
                hostEl.style.setProperty('--ds-warning', deact);
                hostEl.style.setProperty('--ds-danger', deact);
                hostEl.style.setProperty('--ds-icon', deactAcc);
            }
        }

        const svgFont = (c && c.svgTextFont)
            ? String(c.svgTextFont)
            : ((typeof MASTER_SETTINGS !== 'undefined' && MASTER_SETTINGS.fontFamily) ? String(MASTER_SETTINGS.fontFamily) : "'Inter', sans-serif");
        if (cacheState.svgFont !== svgFont) {
            cacheState.svgFont = svgFont;
            hostEl.style.setProperty('--ds-font', svgFont);
            hostEl.style.fontFamily = svgFont;
        }

        SvgDesign.sync(hostEl, c, cacheState, fullThemeSig);
        const colors = blueprint && Array.isArray(blueprint.colors) ? blueprint.colors : [];
        if (!cacheState.colorMap) cacheState.colorMap = {};
        for (let ci = 0; ci < colors.length; ci++) {
            const col = colors[ci];
            const key = 'svgCol_' + col.id;
            const rawVal = (c && c[key] !== undefined && c[key] !== null && c[key] !== '') ? c[key] : col.default;
            let resolved = deactFlag === '1'
                ? BaseWidget.getDeactivatedColor(c)
                : BaseWidget.resolveCssColor(rawVal);
            if (resolved === undefined || resolved === null) resolved = '#38bdf8';
            if (cacheState.colorMap[col.id] !== resolved) {
                cacheState.colorMap[col.id] = resolved;
                hostEl.style.setProperty('--svg-' + col.id, String(resolved));
            }
        }
    }

    getDefaultOverrides() {
        return {
            svgCode: '',
            svgPreset: SmartSvgWidget.DEFAULT_PRESET_ID,
            svgFitMode: 'contain',
            svgPadding: 0,
            svgAutoFitLabels: true,
            label: '',
            typography: { widgetLabel: {} },
            audio: (typeof DashboardAudio !== 'undefined' && DashboardAudio.defaultAudio)
                ? DashboardAudio.defaultAudio(SmartSvgWidget.AUDIO_TRIGGERS)
                : {}
        };
    }

    _feedFor(bp) {
        const ov = this.overrides || {};
        const state = ov.svgSetup;
        if (!state || !Array.isArray(state.automatic) || !state.automatic.length) return (this._autoFeed = null);
        const root = typeof HomeyTopicAlias !== 'undefined' ? HomeyTopicAlias.eventRoot() : null;
        const prev = this._autoFeed;
        if (prev && prev.source === ov.svgCode && prev.state === state && prev.root === root) return prev;
        bp = bp || SmartSvgWidget.parseSvgBlueprint(SmartSvgWidget.resolveRawSvgForConfig(ov)).blueprint;
        if (!bp.setup || !bp.setup.topics || SmartSvgWidget.reviewSetup(bp, state.instance).issues.length) return (this._autoFeed = null);
        const prefix = SmartSvgWidget.setupPrefix(bp.setup, state.instance);
        const live = typeof Dashboard !== 'undefined' && Dashboard.liveData || {};
        const feed = new TopicRepeaters(bp.setup.topics, prefix, state.automatic, path => live[path], SmartSvgWidget.resolveSetupText);
        if (!feed.lists.size) return (this._autoFeed = null);
        feed.source = ov.svgCode;
        feed.state = state;
        feed.root = root;
        feed.seed(live);
        return (this._autoFeed = feed);
    }

    getTopicPrefixes(addExact) {
        this._queueTimers();
        const feed = this._feedFor();
        if (!feed) return [];
        if (feed.marker) addExact(feed.marker);
        feed.shared.forEach((input, path) => addExact(path));
        feed.deps.forEach(addExact);
        return Array.from(feed.lists.values(), list => list.head);
    }

    wantsDuplicateTopicPayloads() {
        return !!this._feedFor() || super.wantsDuplicateTopicPayloads();
    }

    receiveRepeaterTopic(path, value, batch) {
        this._queueTimers();
        const feed = this._feedFor();
        if (!feed) return false;
        if (!feed.match(path)) {
            const ordinary = this.getStaticTopicInterests();
            if (ordinary.has(path) || (typeof HomeyTopicAlias !== 'undefined' && ordinary.has(HomeyTopicAlias.aliasOf(path)))) return false;
            return path.startsWith(feed.head);
        }
        if (batch) {
            // Initial construction already seeded this feed. A page resume must
            // not resurrect removed positions from the general dashboard cache.
            if (!batch.replay) {
                if (!batch.jobs.has(feed)) batch.jobs.set(feed, { widget: this, data: new Map() });
                batch.jobs.get(feed).data.set(path, value);
            }
            return true;
        }
        return feed.receive(path, value) === false;
    }

    _overlayLists(c, bp, raw) {
        const feed = this._feedFor(bp);
        if (!feed) return;
        const manual = c.svgRepeaters || {};
        const base = SvgRows.extent(bp, c);
        let budget = 12000, slots = 200;
        bp.repeaters.forEach(r => {
            if (!feed.lists.has(r.id)) budget -= (r._elementCount || 1) * SvgRows.rows(r, c, false).length;
        });
        if (feed.manual !== manual || feed.layout !== c.svgDesign || feed.lastShape !== feed.structural) {
            feed.order = Object.assign({}, manual);
            feed.manual = manual;
            feed.layout = c.svgDesign;
            feed.lastShape = feed.structural;
            bp.repeaters.forEach(r => {
                const list = feed.lists.get(r.id);
                if (!list) return;
                const cost = r._elementCount || 1;
                const max = SvgRows.sizing(r, c) === 'fixed' ? r.max : 100;
                const count = Math.max(0, Math.min(slots, Math.floor(budget / cost), max, list.length));
                slots -= count;
                budget -= cost * count;
                list.limited = count < list.length;
                feed.order[r.id] = Array.from({ length: count }, (_, i) => ({ id: list.key + (i + 1) }));
            });
        }
        c.svgRepeaters = feed.order;
        // A shared binding such as currency must switch with its completed batch.
        if (feed.marker) feed.shared.forEach((input, path) => {
            const key = 'svgIn_' + input;
            const source = this.bindings && this.bindings[key];
            if (source && TopicRepeaters.resolve(source) === path && feed.values.has(path)) {
                const value = feed.values.get(path);
                const expr = this.overrides[key + '_bind_formula'];
                c[key] = expr ? FormulaEngine.evaluate(FormulaEngine.normalize(expr), value,
                    topic => FormulaEngine.coerceValue(feed.values.get(TopicRepeaters.resolve(topic)))).value : value;
            }
        });
        bp.repeaters.forEach(r => {
            const list = feed.lists.get(r.id);
            if (!list) return;
            const shared = SvgRows.prefix(list.key + 'shared');
            if (!list.styleScope) {
                list.styleScope = SvgRows.scope(r, list.key + 'shared');
                list.styleScope.inputs = [];
            }
            this._resolveSvgFields(c, list.styleScope, [], !!(bp.meta.library && bp.meta.library.source === 'community'));
            const common = Object.keys(c).filter(k => /^(svgCol_|svgSl_|svgAct_)/.test(k) && k.indexOf('_' + shared) >= 0);
            feed.order[r.id].forEach((row, i) => {
                const prefix = SvgRows.prefix(row.id);
                common.forEach(k => { c[k.replace(shared, prefix)] = c[k]; });
                row.ready = false;
                list.fields.forEach((f, suffix) => {
                    const field = feed.field(list, i + 1, suffix);
                    c['svgIn_' + prefix + f.input] = field.raw === undefined ? '' : field.value;
                    if ((!r.titleField || r.titleField === f.input) && field.raw != null && field.raw !== '') row.ready = true;
                });
            });
        });
        if (!feed.box) {
            const box = /\bviewBox\s*=\s*["']([^"']+)/i.exec(raw);
            feed.box = box ? box[1].trim().split(/[\s,]+/).map(Number) : [];
        }
        const ext = SvgRows.extent(bp, c);
        // Saved dimensions already include any manual expansion. Apply only
        // the delta to this transient render config, never to the overrides.
        ['width','height'].forEach((axis, i) => {
            const key = i ? 'growHeight' : 'growWidth';
            const size = feed.box[i + 2], pad = 2 * (Number(c.svgPadding) || 0);
            if (size > 0 && ext[key] !== base[key] && c[axis] > pad) {
                c[axis] = pad + (c[axis] - pad) * (size + ext[key]) / (size + base[key]);
            }
        });
    }

    get config() {
        const c = super.config;
        SmartSvgWidget.applyTypographyNestedToConfig(c);
        const M = typeof MASTER_SETTINGS !== 'undefined' ? MASTER_SETTINGS : {};
        SmartSvgWidget.fillTypographyResolved(c, M);
        BaseWidget.applyNestedBindingOverlay(this, c, SmartSvgWidget.getNestedBindingOverlaySpec());

        const rawSvg = SmartSvgWidget.resolveRawSvgForConfig(c);
        const parsed = SmartSvgWidget.parseSvgBlueprint(rawSvg);
        const bp = parsed.blueprint;
        const autoLabels = Array.isArray(parsed.autoLabels) ? parsed.autoLabels : [];
        const isCommunitySvg = !!(bp.meta && bp.meta.library && bp.meta.library.source === 'community');

        SvgTimers.defaults(c, bp);
        this._resolveSvgFields(c, bp, autoLabels, isCommunitySvg);
        this._overlayLists(c, bp, rawSvg);
        if (bp.repeaters.length) {
            if (this._scopeOrder !== c.svgRepeaters || this._scopeBp !== bp) {
                this._scopeOrder = c.svgRepeaters;
                this._scopeBp = bp;
                this._rowScopes = [];
                bp.repeaters.forEach((r) => {
                    SvgRows.rows(r, c, false).forEach((row) => this._rowScopes.push(SvgRows.scope(r, row.id)));
                });
            }
            this._rowScopes.forEach((scope) => this._resolveSvgFields(c, scope, [], isCommunitySvg));
        }
        c.svgCode = rawSvg;
        c.svgPreset = (c.svgPreset !== undefined && c.svgPreset !== null) ? String(c.svgPreset) : ((this.overrides && !this.overrides.svgCode) ? SmartSvgWidget.DEFAULT_PRESET_ID : '');
        c.svgFitMode = c.svgFitMode || 'contain';
        c.svgPadding = isFinite(Number(c.svgPadding)) ? Math.max(0, Number(c.svgPadding)) : 0;
        c.svgAutoFitLabels = c.svgAutoFitLabels !== false;
        c.label = c.label || '';
        c.labelFs = (c.labelFs !== null && c.labelFs !== undefined && c.labelFs !== '') ? c.labelFs : (M.defaultFsLabel != null ? M.defaultFsLabel : 12);
        c.labelOffX = isFinite(Number(c.labelOffX)) ? Number(c.labelOffX) : 0;
        c.labelOffY = isFinite(Number(c.labelOffY)) ? Number(c.labelOffY) : 0;

        delete c.typography;
        return c;
    }

    _resolveSvgFields(c, bp, autoLabels, isCommunitySvg) {
        for (let i = 0; i < bp.colors.length; i++) {
            const col = bp.colors[i];
            const k = 'svgCol_' + col.id;
            c[k] = this.resolveValuePreservingThemeRef(k, c[k] !== undefined ? c[k] : col.default);
        }
        for (let j = 0; j < bp.inputs.length; j++) {
            const inp = bp.inputs[j];
            const k = 'svgIn_' + inp.id;
            c[k] = this.resolveValue(k, c[k] !== undefined ? c[k] : inp.default);
        }
        for (let li = 0; li < autoLabels.length; li++) {
            const al = autoLabels[li];
            c[al.key] = this.resolveValue(al.key, c[al.key] !== undefined ? c[al.key] : al.default);
        }
        for (let a = 0; a < bp.actions.length; a++) {
            const act = bp.actions[a];
            const p = 'svgAct_' + act.id + '_';
            if (c[p + 'actionType'] === undefined) {
                const defType = act.actionType || 'topic';
                c[p + 'actionType'] = (isCommunitySvg && defType === 'url') ? 'topic' : defType;
            }
            SmartSvgWidget._sharedDefaults(c, p, act, false);
            if (c[p + 'topic'] === undefined) c[p + 'topic'] = isCommunitySvg ? '' : (act.defaultTopic || '');
            if (c[p + 'payload'] === undefined) c[p + 'payload'] = act.defaultPayloadOn !== undefined ? act.defaultPayloadOn : 'true';
            if (c[p + 'payloadOn'] === undefined) c[p + 'payloadOn'] = act.defaultPayloadOn !== undefined ? act.defaultPayloadOn : 'true';
            if (c[p + 'payloadOff'] === undefined) c[p + 'payloadOff'] = act.defaultPayloadOff !== undefined ? act.defaultPayloadOff : 'false';
            if (c[p + 'stateTopic'] === undefined) c[p + 'stateTopic'] = '';
            if (c[p + 'stepDelta'] === undefined) c[p + 'stepDelta'] = act.stepDelta !== undefined ? act.stepDelta : 1;
            if (c[p + 'stepMin'] === undefined) c[p + 'stepMin'] = act.stepMin !== undefined ? act.stepMin : 0;
            if (c[p + 'stepMax'] === undefined) c[p + 'stepMax'] = act.stepMax !== undefined ? act.stepMax : 100;
            if (c[p + 'pageTo'] === undefined) c[p + 'pageTo'] = 1;
            if (c[p + 'urlTo'] === undefined) c[p + 'urlTo'] = '';
            if (c[p + 'urlNewTab'] === undefined) c[p + 'urlNewTab'] = true;
            if (c[p + 'confirm'] === undefined) c[p + 'confirm'] = act.defaultConfirm === true;
        }
        for (let bsi = 0; bsi < bp.behaviors.length; bsi++) {
            const sb = bp.behaviors[bsi];
            if (sb.type !== 'slider' || !sb.input) continue;
            const sk = 'svgSl_' + sb.input + '_';
            SmartSvgWidget._sharedDefaults(c, sk, sb, true);
            if (c[sk + 'topic'] === undefined) c[sk + 'topic'] = isCommunitySvg ? '' : (sb.defaultTopic || '');
            if (c[sk + 'sendMode'] === undefined) c[sk + 'sendMode'] = sb.sendMode || 'release';
        }

    }

    getBasicSettingKeys() {
        const rawSvg = SmartSvgWidget.resolveRawSvgForConfig(this.overrides);
        const parsed = SmartSvgWidget.parseSvgBlueprint(rawSvg);
        const bp = parsed.blueprint;
        const autoLabels = Array.isArray(parsed.autoLabels) ? parsed.autoLabels : [];
        const keys = ['svgSharedTopic', 'svgSharedPrefix', 'svgTimerCount', 'svgDescription', 'svgInstructions', 'svgConnectTopics', 'svgPreset', 'openSvgStudio'];
        SvgTimers.slots(bp, this.overrides).forEach(function ({ p }) {
            ['enabled', 'source', 'binding', 'shared', 'topic', 'command'].forEach(k => keys.push(p + k));
        });
        for (let i = 0; i < bp.colors.length; i++) {
            if (bp.colors[i].basic) keys.push('svgCol_' + bp.colors[i].id);
        }
        let hasLabelField = false;
        for (let j = 0; j < bp.inputs.length; j++) {
            if (bp.inputs[j].section === 'labels') hasLabelField = true;
            if (bp.inputs[j].basic) keys.push('svgIn_' + bp.inputs[j].id);
        }
        for (let li = 0; li < autoLabels.length; li++) {
            hasLabelField = true;
            if (li < 4) keys.push(autoLabels[li].key);
        }
        if (hasLabelField) keys.push('svgAutoFitLabels');
        for (let a = 0; a < bp.actions.length; a++) {
            if (bp.actions[a].basic) keys.push('svgAct_' + bp.actions[a].id + '_topic');
        }
        return keys;
    }

    _packDynamicFields(fields) {
        // Group consecutive compact fields (number/checkbox/color) with identical visibility & tier in 6+6 pairs.
        const isCompact = function (t) {
            return t === 'number' || t === 'checkbox' || t === 'color';
        };
        const out = [];
        let i = 0;
        while (i < fields.length) {
            const cur = fields[i];
            const next = (i + 1 < fields.length) ? fields[i + 1] : null;
            const sameScope = next &&
                (cur._visibleWhenExpr || '') === (next._visibleWhenExpr || '') &&
                (cur.editorTier || 'both') === (next.editorTier || 'both');
            if (isCompact(cur.type) && next && isCompact(next.type) && sameScope) {
                cur.cols = 6;
                next.cols = 6;
                delete cur._visibleWhenExpr;
                delete next._visibleWhenExpr;
                out.push(cur, next);
                i += 2;
            } else {
                cur.cols = 12;
                delete cur._visibleWhenExpr;
                out.push(cur);
                i += 1;
            }
        }
        return out;
    }

    getSchema() {
        const rawSvg = SmartSvgWidget.resolveRawSvgForConfig(this.overrides);
        const parsed = SmartSvgWidget.parseSvgBlueprint(rawSvg);
        const bp = parsed.blueprint;
        const autoLabels = Array.isArray(parsed.autoLabels) ? parsed.autoLabels : [];

        if (!SmartSvgWidget._presetManifest) {
            SmartSvgWidget.loadPresetManifest();
        }
        const presetOptions = [{ value: '', text: 'Custom / Current SVG' }];
        if (Array.isArray(SmartSvgWidget._presetManifest)) {
            for (let pi = 0; pi < SmartSvgWidget._presetManifest.length; pi++) {
                const p = SmartSvgWidget._presetManifest[pi];
                const cats = Array.isArray(p.categories) ? p.categories : (p.category ? [p.category] : []);
                presetOptions.push({ value: p.id, text: p.name + (cats.length ? ' (' + cats.join(', ') + ')' : '') });
            }
        }

        const setupFields = [];
        if (bp.meta.description) setupFields.push({ key: 'svgDescription', type: 'heading', cols: 12,
            headingClass: 'svg-description', label: bp.meta.name + '\n' + bp.meta.description });
        const setup = bp.setup || {};
        const hasCode = !!(setup.instructions || setup.code);
        const hasTopics = !!(setup.topics && TopicRepeaters.fields(setup.topics).some(c => !c.repeater || setup.topics.repeaters[c.repeater].autoFill));
        if (hasCode) setupFields.push({
            key: 'svgInstructions', type: 'action_button', label: 'Instructions', icon: 'ph-info', cols: hasTopics ? 6 : 12,
            onClick: widget => SmartSvgWidget.loadSetup().then(ui => ui.open(bp, widget))
        });
        if (hasTopics) setupFields.push({
            key: 'svgConnectTopics', type: 'action_button', label: 'Connect Topics', icon: 'ph-link', cols: hasCode ? 6 : 12,
            onClick: widget => SmartSvgWidget.loadSetup().then(ui => ui.connect(bp, widget))
        });
        const sections = [
            {
                id: 'svg_source',
                editorTier: 'both',
                title: 'Data & Source',
                icon: 'ph-image',
                fields: [
                    ...setupFields,
                    {
                        key: 'svgPreset',
                        type: 'select',
                        label: 'SmartSVG Library',
                        cols: 12,
                        options: presetOptions,
                        trailingButton: {
                            icon: 'ph-squares-four',
                            title: 'Browse SmartSVG Gallery',
                            tooltipKey: 'smartsvg.svgGallery',
                            onClick: function (widget) { SmartSvgWidget.openStudio(widget, { tab: 'library' }); }
                        },
                        onChange: function (val, widget) {
                            if (val && widget) SmartSvgWidget.applyPresetToWidget(widget, val);
                        }
                    },
                    {
                        key: 'svgCode',
                        editorTier: 'advanced',
                        type: 'textarea',
                        label: 'Raw SVG Code',
                        cols: 12,
                        deferDependencyUntilBlur: true,
                        commitSource: function (val, widget) {
                            if (!widget || widget.overrides.svgCode === val) return;
                            return SmartSvgWidget.applySvgToWidget(widget, val, { preserveBindings: true });
                        },
                        onBlur: function (val, widget) {
                            if (widget && typeof Editor !== 'undefined' && Editor.currentId === widget.id) {
                                Editor.loadWidget(widget.id);
                            }
                        }
                    },
                    {
                        key: 'openSvgStudio',
                        type: 'action_button',
                        label: 'Open SmartSVG Studio',
                        icon: 'ph-magic-wand',
                        primary: true,
                        cols: 12,
                        onClick: function (widget) { SmartSvgWidget.openStudio(widget); }
                    },
                    {
                        key: 'svgFitMode',
                        type: 'select',
                        label: 'Fit Mode',
                        cols: 6,
                        options: [
                            { value: 'contain', text: 'Contain' },
                            { value: 'cover', text: 'Fill (Cover)' },
                            { value: 'stretch', text: 'Stretch' }
                        ]
                    },
                    { key: 'svgPadding', type: 'number', label: 'Inner Padding', min: 0, max: 64, cols: 6 },
                    {
                        key: 'svgImportFile',
                        editorTier: 'advanced',
                        type: 'action_button',
                        label: 'Import .svg',
                        icon: 'ph-upload-simple',
                        cols: 4,
                        onClick: function (widget) { SmartSvgWidget.openStudio(widget, { tab: 'library', focus: 'import' }); }
                    },
                    {
                        key: 'svgCopyCode',
                        editorTier: 'advanced',
                        type: 'action_button',
                        label: 'Copy SVG',
                        icon: 'ph-copy',
                        cols: 4,
                        onClick: function (widget) { SmartSvgWidget.openStudio(widget, { tab: 'export' }); }
                    },
                    {
                        key: 'svgExportFile',
                        editorTier: 'advanced',
                        type: 'action_button',
                        label: 'Export .svg',
                        icon: 'ph-download-simple',
                        cols: 4,
                        onClick: function (widget) { SmartSvgWidget.openStudio(widget, { tab: 'export' }); }
                    }
                ]
            }
        ];

        // Design controls belong to the widget, even for an empty or
        // hand-authored SVG. Only the list selectors depend on its blueprint.
        const designFields = bp.repeaters.map(function (r) {
            return {
                key: 'svgDesignListSizing_' + r.id, label: bp.repeaters.length === 1 ? 'List Sizing' : r.section + ' Sizing',
                type: 'select', cols: 12, noBind: true, options: SvgRows.sizeOptions, svgSizing: r,
                objectNested: { root: 'svgDesign', prop: 'listSizing_' + r.id }
            };
        });
        sections.push({
            id: 'svg_design', title: 'SVG Design System', icon: 'ph-paint-brush', editorTier: 'both',
            fields: designFields.concat(SvgDesign.fields(true))
        });
        sections.push(SvgTimers.schema(bp));
        this._appendSvgFields(sections, bp, autoLabels);
        const appearance = sections.find(s => s.id === 'svg_colors');
        if (appearance) sections.splice(sections.indexOf(appearance), 1);
        bp.repeaters.forEach((r) => {
            const sizing = SvgRows.sizing(r, this.overrides);
            const feed = this._feedFor(bp);
            const auto = feed && feed.lists.get(r.id);
            const definition = bp.setup && bp.setup.topics && bp.setup.topics.repeaters && bp.setup.topics.repeaters[r.id];
            const rows = auto ? [{ id: auto.key + 'shared' }] : SvgRows.rows(r, this.overrides, false);
            const fields = [];
            rows.forEach((row) => {
                const groups = [];
                const scope = SvgRows.scope(r, row.id);
                if (auto) scope.inputs = [];
                this._appendSvgFields(groups, scope, []);
                groups.forEach(function (g) {
                    g.fields.forEach(function (f) { f.itemId = row.id; fields.push(f); });
                });
            });
            sections.push({
                id: 'svg_repeat_' + r.id, title: SvgRows.title(r, auto ? auto.length : rows.length, sizing),
                icon: 'ph-list-bullets', fields: fields, editorTier: 'both',
                svgRepeater: Object.assign({}, r, { sizing: sizing }), rows: rows,
                autoFill: !!(definition && definition.autoFill), automatic: !!auto
            });
        });

        if (appearance) sections.push(appearance);

        sections.push({
            id: 'svg_label',
            title: 'Text & Typography',
            icon: 'ph-text-t',
            fields: [
                { key: 'label', type: 'text', label: 'Widget Label', cols: 12 },
                BaseWidget.getWidgetLabelTypographySchema('label', 'widgetLabel'),
                BaseWidget.getTypographySchema('svgText', 'SVG Typography', {
                    nestedTypography: { root: 'typography', role: 'svgText' },
                    fontDefaultKey: 'fontFamily',
                    exclude: ['size', 'align', 'case', 'bold', 'italic', 'color', 'opacity', 'offset']
                })
            ]
        });

        if (typeof DashboardAudio !== 'undefined' && DashboardAudio.schemaGroup) {
            sections.push(DashboardAudio.schemaGroup('smartsvg_audio', SmartSvgWidget.AUDIO_TRIGGERS));
        }

        return sections;
    }

    _appendSvgFields(sections, bp, autoLabels) {
        const attachVis = function (target, expr) {
            if (!expr || typeof expr !== 'string' || !expr.trim()) return target;
            const deps = SmartSvgWidget._extractVisibleWhenDeps(expr, 'svgIn_');
            const prevFn = typeof target.visibleWhen === 'function' ? target.visibleWhen : null;
            const prevDeps = Array.isArray(target.dependsOn) ? target.dependsOn : [];
            const mergedDeps = prevDeps.slice();
            for (let di = 0; di < deps.length; di++) {
                if (mergedDeps.indexOf(deps[di]) === -1) mergedDeps.push(deps[di]);
            }
            target.dependsOn = mergedDeps;
            target.visibleWhen = function (v, isGlobal) {
                const ok = SmartSvgWidget.evalBlueprintVisibleWhen(expr, bp, v, 'svgIn_');
                return prevFn ? (ok && !!prevFn(v, isGlobal)) : ok;
            };
            target._visibleWhenExpr = expr;
            return target;
        };

        if (bp.colors.length > 0) {
            const colorFields = [];
            for (let ci = 0; ci < bp.colors.length; ci++) {
                const col = bp.colors[ci];
                const cf = {
                    key: 'svgCol_' + col.id,
                    type: 'color',
                    label: col.label,
                    default: col.default,
                    editorTier: col.basic ? 'both' : 'advanced'
                };
                if (col.visibleWhen) attachVis(cf, col.visibleWhen);
                if (col.tooltip) cf.tooltip = col.tooltip;
                colorFields.push(cf);
            }
            sections.push({
                id: 'svg_colors',
                title: 'Appearance',
                icon: 'ph-palette',
                fields: this._packDynamicFields(colorFields)
            });
        }

        // Organize inputs and actions into blueprint sections.
        const secMap = {};
        const secOrder = [];
        for (let si = 0; si < bp.sections.length; si++) {
            const s = bp.sections[si];
            const secEntry = { id: 'svg_sec_' + s.id, title: s.title, icon: s.icon || 'ph-sliders', rawFields: [], rawActions: [] };
            if (s.visibleWhen) secEntry.visibleWhenExpr = s.visibleWhen;
            if (s.tooltip) secEntry.tooltip = s.tooltip;
            secMap[s.id] = secEntry;
            secOrder.push(secEntry);
        }
        const getSec = function (secId) {
            if (secMap[secId]) return secMap[secId];
            if (!secMap['default']) {
                secMap['default'] = { id: 'svg_sec_default', title: 'SVG Controls', icon: 'ph-sliders', rawFields: [], rawActions: [] };
                secOrder.push(secMap['default']);
            }
            return secMap['default'];
        };

        for (let ii = 0; ii < bp.inputs.length; ii++) {
            const inp = bp.inputs[ii];
            const targetSec = getSec(inp.section);
            let fType = 'text';
            if (inp.type === 'number') fType = 'number';
            else if (inp.type === 'boolean') fType = 'checkbox';
            else if (inp.type === 'select') fType = 'select';
            else if (inp.type === 'color') fType = 'color';

            const field = {
                key: 'svgIn_' + inp.id,
                type: fType,
                label: inp.label,
                default: inp.default,
                editorTier: inp.basic ? 'both' : 'advanced'
            };
            if (inp.type === 'image') {
                field.imagePicker = true;
                field.placeholder = 'Default image (paste URL or pick from gallery)';
            }
            if (fType === 'number') {
                if (inp.min !== undefined) field.min = inp.min;
                if (inp.max !== undefined) field.max = inp.max;
                if (inp.step !== undefined) field.step = inp.step;
            }
            if (fType === 'select') {
                field.options = Array.isArray(inp.options) ? inp.options : [];
            }
            if (inp.visibleWhen) attachVis(field, inp.visibleWhen);
            if (inp.tooltip) field.tooltip = inp.tooltip;
            targetSec.rawFields.push(field);
        }

        if (autoLabels.length > 0) {
            if (!secMap['labels']) {
                secMap['labels'] = { id: 'svg_sec_labels', title: 'Labels', icon: 'ph-text-aa', rawFields: [], rawActions: [] };
                secOrder.push(secMap['labels']);
            }
            for (let li = 0; li < autoLabels.length; li++) {
                const al = autoLabels[li];
                secMap['labels'].rawFields.push({
                    key: al.key,
                    type: 'text',
                    label: al.label,
                    default: al.default,
                    editorTier: li < 4 ? 'both' : 'advanced'
                });
            }
        }
        if (secMap['labels'] && (secMap['labels'].rawFields.length > 0 || secMap['labels'].rawActions.length > 0)) {
            secMap['labels'].rawFields.push({
                key: 'svgAutoFitLabels',
                type: 'checkbox',
                label: 'Auto-fit long labels',
                default: true,
                editorTier: 'both'
            });
        }

        for (let ai = 0; ai < bp.actions.length; ai++) {
            const act = bp.actions[ai];
            const targetSec = getSec(act.section);
            const p = 'svgAct_' + act.id + '_';
            const typeKey = p + 'actionType';
            const tier = act.basic ? 'both' : 'advanced';
            const actFirstIdx = targetSec.rawActions.length;
            const actHeading = { type: 'heading', label: act.label, cols: 12 };
            if (act.tooltip) actHeading.tooltip = act.tooltip;
            targetSec.rawActions.push(
                actHeading,
                {
                    key: typeKey,
                    type: 'select',
                    label: 'Tap Action Type',
                    default: act.actionType || 'topic',
                    cols: 12,
                    editorTier: tier,
                    options: [
                        { value: 'topic', text: 'Send Topic' },
                        { value: 'toggle', text: 'Toggle Topic (On / Off)' },
                        { value: 'step', text: 'Step Value (+/-)' },
                        { value: 'page', text: 'Go to Page' },
                        { value: 'url', text: 'Open URL' },
                        { value: 'none', text: 'Disabled' }
                    ]
                },
                {
                    key: p + 'topic',
                    type: 'topic',
                    label: 'Output Topic',
                    cols: 12,
                    editorTier: tier,
                    dependsOn: [typeKey],
                    visibleWhen: function (v) {
                        const t = v[typeKey] || act.actionType || 'topic';
                        return t === 'topic' || t === 'toggle' || t === 'step';
                    }
                },
                {
                    key: p + 'stepDelta',
                    type: 'number',
                    label: 'Step Amount (+/-)',
                    step: 0.1,
                    cols: 4,
                    editorTier: tier,
                    dependsOn: [typeKey],
                    visibleWhen: function (v) { return (v[typeKey] || act.actionType || 'topic') === 'step'; }
                },
                {
                    key: p + 'stepMin',
                    type: 'number',
                    label: 'Min Value',
                    cols: 4,
                    editorTier: tier,
                    dependsOn: [typeKey],
                    visibleWhen: function (v) { return (v[typeKey] || act.actionType || 'topic') === 'step'; }
                },
                {
                    key: p + 'stepMax',
                    type: 'number',
                    label: 'Max Value',
                    cols: 4,
                    editorTier: tier,
                    dependsOn: [typeKey],
                    visibleWhen: function (v) { return (v[typeKey] || act.actionType || 'topic') === 'step'; }
                },
                {
                    key: p + 'payload',
                    type: 'text',
                    label: 'Payload',
                    cols: 12,
                    editorTier: tier,
                    dependsOn: [typeKey],
                    visibleWhen: function (v) { return (v[typeKey] || act.actionType || 'topic') === 'topic'; }
                },
                {
                    key: p + 'payloadOn',
                    type: 'text',
                    label: 'Payload (On)',
                    cols: 6,
                    editorTier: tier,
                    dependsOn: [typeKey],
                    visibleWhen: function (v) { return (v[typeKey] || act.actionType || 'topic') === 'toggle'; }
                },
                {
                    key: p + 'payloadOff',
                    type: 'text',
                    label: 'Payload (Off)',
                    cols: 6,
                    editorTier: tier,
                    dependsOn: [typeKey],
                    visibleWhen: function (v) { return (v[typeKey] || act.actionType || 'topic') === 'toggle'; }
                },
                {
                    key: p + 'stateTopic',
                    type: 'topic',
                    label: 'State Feedback Topic (Optional)',
                    cols: 12,
                    editorTier: tier,
                    dependsOn: [typeKey],
                    visibleWhen: function (v) { return (v[typeKey] || act.actionType || 'topic') === 'toggle'; }
                },
                {
                    key: p + 'pageTo',
                    type: 'number',
                    label: 'Target Page',
                    min: 1,
                    cols: 12,
                    editorTier: tier,
                    dependsOn: [typeKey],
                    visibleWhen: function (v) { return (v[typeKey] || act.actionType || 'topic') === 'page'; }
                },
                {
                    key: p + 'urlTo',
                    type: 'text',
                    label: 'Target URL',
                    cols: 8,
                    editorTier: tier,
                    dependsOn: [typeKey],
                    visibleWhen: function (v) { return (v[typeKey] || act.actionType || 'topic') === 'url'; }
                },
                {
                    key: p + 'urlNewTab',
                    type: 'checkbox',
                    label: 'New Tab',
                    cols: 4,
                    editorTier: tier,
                    dependsOn: [typeKey],
                    visibleWhen: function (v) { return (v[typeKey] || act.actionType || 'topic') === 'url'; }
                },
                {
                    key: p + 'confirm',
                    type: 'checkbox',
                    label: 'Require Confirmation',
                    cols: 12,
                    editorTier: tier,
                    dependsOn: [typeKey],
                    visibleWhen: function (v) { return (v[typeKey] || act.actionType || 'topic') !== 'none'; }
                }
            );
            targetSec.rawActions.push(...SmartSvgWidget._sharedFields(p, false));
            if (act.visibleWhen) {
                for (let ai2 = actFirstIdx; ai2 < targetSec.rawActions.length; ai2++) {
                    attachVis(targetSec.rawActions[ai2], act.visibleWhen);
                }
            }
        }

        const seenSliderInputs = {};
        for (let bsi = 0; bsi < bp.behaviors.length; bsi++) {
            const sb = bp.behaviors[bsi];
            if (sb.type !== 'slider' || !sb.input || seenSliderInputs[sb.input]) continue;
            seenSliderInputs[sb.input] = true;
            let inpDef = null;
            for (let ji = 0; ji < bp.inputs.length; ji++) {
                if (bp.inputs[ji].id === sb.input) {
                    inpDef = bp.inputs[ji];
                    break;
                }
            }
            const targetSec = getSec(inpDef ? inpDef.section : '');
            const tier = (!inpDef || inpDef.basic) ? 'both' : 'advanced';
            const sk = 'svgSl_' + sb.input + '_';
            const slStartIdx = targetSec.rawActions.length;
            const slHeading = { type: 'heading', label: 'Slider: ' + (inpDef && inpDef.label ? inpDef.label : sb.input), cols: 12, editorTier: tier };
            if (inpDef && inpDef.tooltip) slHeading.tooltip = inpDef.tooltip;
            targetSec.rawActions.push(
                slHeading,
                {
                    key: sk + 'topic',
                    type: 'topic',
                    label: 'Output Topic',
                    cols: 8,
                    editorTier: tier
                },
                {
                    key: sk + 'sendMode',
                    type: 'select',
                    label: 'Send Timing',
                    cols: 4,
                    editorTier: tier,
                    options: [
                        { value: 'release', text: 'On Release' },
                        { value: 'live', text: 'While Dragging' }
                    ]
                }
            );
            targetSec.rawActions.push(...SmartSvgWidget._sharedFields(sk, true));
            if (inpDef && inpDef.visibleWhen) {
                for (let si2 = slStartIdx; si2 < targetSec.rawActions.length; si2++) {
                    attachVis(targetSec.rawActions[si2], inpDef.visibleWhen);
                }
            }
        }

        for (let oi = 0; oi < secOrder.length; oi++) {
            const sec = secOrder[oi];
            const packed = this._packDynamicFields(sec.rawFields).concat(sec.rawActions);
            if (packed.length > 0) {
                const secObj = {
                    id: sec.id,
                    title: sec.title,
                    icon: sec.icon,
                    fields: packed
                };
                if (sec.visibleWhenExpr) attachVis(secObj, sec.visibleWhenExpr);
                if (sec.tooltip) secObj.tooltip = sec.tooltip;
                sections.push(secObj);
            }
        }

    }

    _buildBaseDOM() {
        const b = super._buildBaseDOM();
        b.innerContent.style.display = 'flex';
        b.innerContent.style.flexDirection = 'column';

        const lbl = document.createElement('div');
        lbl.className = 'widget-label';
        lbl.style.width = '100%';
        lbl.style.marginBottom = '6px';
        lbl.style.letterSpacing = '1px';
        lbl.style.flexShrink = '0';
        lbl.style.position = 'relative';
        lbl.style.zIndex = '10';
        b.innerContent.appendChild(lbl);
        this.lblEl = lbl;

        const svgHost = document.createElement('div');
        svgHost.className = 'smart-svg-host';
        svgHost.style.flex = '1 1 auto';
        svgHost.style.width = '100%';
        svgHost.style.height = '100%';
        svgHost.style.minHeight = '0';
        svgHost.style.position = 'relative';
        svgHost.style.display = 'flex';
        svgHost.style.alignItems = 'center';
        svgHost.style.justifyContent = 'center';
        svgHost.style.overflow = 'hidden';

        if (!this._toggleLocalState) this._toggleLocalState = {};
        if (!this._stepLocalState) this._stepLocalState = {};
        if (!this._lastNonZeroTargetVal) this._lastNonZeroTargetVal = {};
        if (!this._sliderAntiBounce) this._sliderAntiBounce = {};
        const self = this;
        svgHost.addEventListener('click', function (e) {
            self._handleSvgClick(e);
        });
        svgHost.addEventListener('mousedown', function (e) {
            self._handleSliderDown(e, false);
        });
        svgHost.addEventListener('touchstart', function (e) {
            self._handleSliderDown(e, true);
        }, { passive: false });

        b.innerContent.appendChild(svgHost);
        this.e = { svgHost: svgHost };
        this._svgCtx = null;
        this._mountedRawSvg = null;
        this._toggleLocalState = {};
        this._stepLocalState = {};
        this._lastNonZeroTargetVal = {};
        this._sliderAntiBounce = {};
        this._activeSliderDrag = null;

        return b;
    }

    _handleSliderDown(e, isTouch) {
        if (typeof Dashboard !== 'undefined' && Dashboard.isEditMode) return;
        const c = this.config;
        if (!c || c.deactivated) return;
        if (!isTouch && e && e.button !== undefined && e.button !== 0) return;
        if (!this._svgCtx || !this._svgCtx.svgEl || !this._svgCtx.blueprint) return;
        const rawTarget = e && e.target ? e.target : null;
        const hitEl = rawTarget && rawTarget.closest ? rawTarget.closest('[data-ds-slider-idx]') : null;
        if (!hitEl) return;

        const interaction = SvgRows.context(hitEl, this._svgCtx);
        const idx = parseInt(hitEl.getAttribute('data-ds-slider-idx'), 10);
        const behaviors = Array.isArray(interaction.blueprint.behaviors) ? interaction.blueprint.behaviors : [];
        const b = behaviors[idx];
        if (!b || b.type !== 'slider' || !b.input) return;
        const pathEl = interaction.idMap ? interaction.idMap[b.target] : null;
        if (!pathEl) return;

        if (e.preventDefault) e.preventDefault();
        if (e.stopPropagation) e.stopPropagation();

        if (typeof this._sliderCleanup === 'function') {
            this._sliderCleanup();
        }

        const pt0 = isTouch ? (e.touches && e.touches[0]) : e;
        if (!pt0) return;

        const bounds = SmartSvgWidget.resolveBehaviorBounds(b, c, interaction.blueprint, null);
        const min = bounds.min;
        const max = bounds.max;
        const step = isFinite(Number(b.step)) ? Math.abs(Number(b.step)) : 1;
        const curRaw = c['svgIn_' + b.input];
        const curNum = isFinite(Number(curRaw)) ? Number(curRaw) : min;
        let lastPct = max === min ? 0 : Math.max(0, Math.min(1, (curNum - min) / (max - min)));
        if (b.reverse) lastPct = 1 - lastPct;

        const sk = 'svgSl_' + b.input + '_';
        const topic = String(c[sk + 'topic'] || '').trim();
        const canSend = topic || (c.svgSharedTopic && c[sk + 'shared'] !== false);
        const sendSlider = value => SmartSvgWidget._sendControl(c, sk, topic, b.input, value, interaction);
        const sendMode = c[sk + 'sendMode'] || b.sendMode || 'release';
        const self = this;

        if (!this._sliderAntiBounce) this._sliderAntiBounce = {};
        if (hitEl.style) hitEl.style.cursor = 'grabbing';
        const prevBodyCursor = document.body ? document.body.style.cursor : '';
        if (document.body) document.body.style.cursor = 'grabbing';

        let lastVal = curNum;
        let lastLiveSentAt = 0;
        let lastLiveSentVal = null;
        let liveTimer = null;

        this._activeSliderDrag = { inputId: b.input, value: curNum };

        const applyAtClient = function (clientX, clientY, isInitial) {
            if (!self._svgCtx || !self._svgCtx.svgEl) return;
            const localPt = SmartSvgWidget._screenPointToElementLocal(self._svgCtx.svgEl, pathEl, clientX, clientY);
            if (!localPt) return;
            const projPct = SmartSvgWidget._projectPointToPathPct(
                interaction,
                b.target,
                pathEl,
                localPt,
                isInitial ? null : lastPct
            );
            lastPct = projPct;
            const effPct = b.reverse ? (1 - projPct) : projPct;
            const rawNum = min + (max - min) * effPct;
            const snapped = SmartSvgWidget._snapSliderValue(rawNum, min, max, step);
            lastVal = snapped;
            self._activeSliderDrag = { inputId: b.input, value: snapped };
            self._sliderAntiBounce[b.input] = { value: snapped, until: Date.now() + 1000 };

            const preview = {};
            preview[b.input] = snapped;
            SmartSvgWidget.applyRuntimeToDom(self._svgCtx, self.config, self._svgCtx.blueprint, preview);

            if (sendMode === 'live' && canSend && typeof Dashboard !== 'undefined' && typeof Dashboard.send === 'function' && snapped !== lastLiveSentVal) {
                const now = Date.now();
                const elapsed = now - lastLiveSentAt;
                if (elapsed >= 150) {
                    lastLiveSentAt = now;
                    lastLiveSentVal = snapped;
                    sendSlider(snapped);
                } else if (!liveTimer) {
                    liveTimer = setTimeout(function () {
                        liveTimer = null;
                        if (self._activeSliderDrag && canSend && lastVal !== lastLiveSentVal && typeof Dashboard !== 'undefined' && typeof Dashboard.send === 'function') {
                            lastLiveSentAt = Date.now();
                            lastLiveSentVal = lastVal;
                            sendSlider(lastVal);
                        }
                    }, 150 - elapsed);
                }
            }
        };

        applyAtClient(pt0.clientX, pt0.clientY, true);

        const moveEvt = isTouch ? 'touchmove' : 'mousemove';
        const endEvt = isTouch ? 'touchend' : 'mouseup';
        const cancelEvt = isTouch ? 'touchcancel' : 'blur';

        const onMove = function (ev) {
            const pt = isTouch ? (ev.touches && ev.touches[0]) : ev;
            if (!pt) return;
            if (ev.preventDefault) ev.preventDefault();
            applyAtClient(pt.clientX, pt.clientY, false);
        };

        const finish = function () {
            cleanup();
            self._activeSliderDrag = null;
            self._sliderAntiBounce[b.input] = { value: lastVal, until: Date.now() + 1000 };

            const patch = {};
            patch['svgIn_' + b.input] = lastVal;
            self.update(patch);
            if (typeof Editor !== 'undefined' && Editor.currentId === self.id && typeof Editor._refreshReactiveInspector === 'function') {
                Editor._refreshReactiveInspector('svgIn_' + b.input);
            }
            if (canSend && typeof Dashboard !== 'undefined' && typeof Dashboard.send === 'function') {
                if (sendMode !== 'live' || lastVal !== lastLiveSentVal) {
                    sendSlider(lastVal);
                }
            }
        };

        const cleanup = function () {
            if (liveTimer) {
                clearTimeout(liveTimer);
                liveTimer = null;
            }
            window.removeEventListener(moveEvt, onMove, { passive: false });
            window.removeEventListener(endEvt, finish);
            window.removeEventListener(cancelEvt, finish);
            if (hitEl && hitEl.style) hitEl.style.cursor = 'grab';
            if (document.body) document.body.style.cursor = prevBodyCursor;
            self._sliderCleanup = null;
        };

        this._sliderCleanup = cleanup;
        window.addEventListener(moveEvt, onMove, { passive: false });
        window.addEventListener(endEvt, finish);
        window.addEventListener(cancelEvt, finish);
    }

    _handleSvgClick(e) {
        if (typeof Dashboard !== 'undefined' && Dashboard.isEditMode) return;
        const c = this.config;
        if (!c || c.deactivated) return;
        const target = e && e.target && e.target.closest ? e.target.closest('[data-ds-action-id]') : null;
        if (!target) return;
        const actionId = target.getAttribute('data-ds-action-id');
        if (!actionId) return;

        e.stopPropagation();
        this._executeSvgAction(actionId, target, c);
    }

    static _sharedDefaults(c, p, def, slider) {
        const id = String(slider ? def.input : def.id).replace(/^dsr[a-z0-9]+_/, '');
        if (c[p + 'shared'] === undefined) c[p + 'shared'] = def.shared !== false;
        const defaults = {
            sharedCommand: slider || c[p + 'actionType'] === 'step' ? id + '_{value}' : id,
            sharedCommandOn: id + '_true', sharedCommandOff: id + '_false'
        };
        Object.keys(defaults).forEach(function (key) {
            if (c[p + key] === undefined) c[p + key] = typeof def[key] === 'string' ? def[key] : defaults[key];
        });
    }

    static _sharedFields(p, slider) {
        const type = p + 'actionType';
        const enabled = p + 'shared';
        const fields = [];
        function field(key, label, toggle) {
            fields.push({
                key: p + key, type: key === 'shared' ? 'checkbox' : 'text', label, cols: 12,
                dependsOn: key === 'shared' ? ['svgSharedTopic', type] : ['svgSharedTopic', type, enabled], noBind: true, editorTier: 'advanced',
                visibleWhen: function (v) {
                    const action = slider ? 'slider' : v[type];
                    return !!v.svgSharedTopic && ['topic', 'toggle', 'step', 'slider'].indexOf(action) >= 0 &&
                        (key === 'shared' || (v[enabled] !== false && (action === 'toggle') === toggle));
                }
            });
        }
        field('shared', 'Send to Shared Output');
        field('sharedCommand', 'Shared Command', false);
        if (!slider) {
            field('sharedCommandOn', 'Shared Command (On)', true);
            field('sharedCommandOff', 'Shared Command (Off)', true);
        }
        return fields;
    }

    static _sendControl(c, p, topic, id, value, interaction, state) {
        if (typeof Dashboard === 'undefined' || Dashboard.isEditMode || typeof Dashboard.send !== 'function') return;
        if (topic) Dashboard.send(topic, value);
        const shared = String(c.svgSharedTopic || '').trim();
        if (!shared || c[p + 'shared'] === false) return;
        const key = state === undefined ? 'sharedCommand' : state ? 'sharedCommandOn' : 'sharedCommandOff';
        const template = c[p + key];
        if (!template) return;
        const tokens = { value, state: state === undefined ? '' : state,
            id: id.replace(/^dsr[a-z0-9]+_/, ''), index: interaction && interaction.number || '' };
        const command = String(c.svgSharedPrefix || '') +
            String(template).replace(/\{(id|index|state|value)\}/g, function (_, token) { return String(tokens[token]); });
        if (shared !== topic || command !== String(value)) Dashboard.send(shared, command);
    }

    _parsePayload(raw) {
        const s = String(raw == null ? '' : raw).trim();
        if (s === 'true') return true;
        if (s === 'false') return false;
        if (s !== '' && !isNaN(Number(s))) return Number(s);
        return s;
    }

    _executeSvgAction(actionId, targetEl, c) {
        const p = 'svgAct_' + actionId + '_';
        const actionType = c[p + 'actionType'] || 'topic';
        if (actionType === 'none') return;

        const interaction = SvgRows.context(targetEl, this._svgCtx);
        let actDef = null;
        if (interaction && interaction.blueprint && Array.isArray(interaction.blueprint.actions)) {
            for (let i = 0; i < interaction.blueprint.actions.length; i++) {
                if (interaction.blueprint.actions[i].id === actionId) {
                    actDef = interaction.blueprint.actions[i];
                    break;
                }
            }
        }

        if (!this._toggleLocalState) this._toggleLocalState = {};
        if (!this._stepLocalState) this._stepLocalState = {};
        if (!this._lastNonZeroTargetVal) this._lastNonZeroTargetVal = {};
        const self = this;
        const run = function () {
            // Subtle tap feedback pulse
            try {
                targetEl.style.transition = 'opacity 120ms ease';
                targetEl.style.opacity = '0.65';
                setTimeout(function () { targetEl.style.opacity = ''; }, 140);
            } catch (err) { /* ignore */ }

            if (typeof DashboardAudio !== 'undefined' && c.audio) {
                DashboardAudio.playFrom(c.audio, 'tap');
            }

            if (actionType === 'page') {
                const pageNum = parseInt(c[p + 'pageTo'] || 1, 10);
                if (isFinite(pageNum) && pageNum >= 1 && typeof Dashboard !== 'undefined') {
                    Dashboard.updateGlobal({ currentPage: pageNum });
                }
                return;
            }

            if (actionType === 'url') {
                const url = String(c[p + 'urlTo'] || '').trim();
                if (!url) return;
                if (typeof UrlNavigation !== 'undefined' && typeof UrlNavigation.openUrl === 'function') {
                    UrlNavigation.openUrl(url, c[p + 'urlNewTab'] === true);
                } else {
                    window.open(url, c[p + 'urlNewTab'] === true ? '_blank' : '_self');
                }
                return;
            }

            const topic = String(c[p + 'topic'] || '').trim();
            const targetInpId = actDef && actDef.targetInput ? actDef.targetInput : '';

            if (actionType === 'step') {
                const delta = isFinite(Number(c[p + 'stepDelta'])) ? Number(c[p + 'stepDelta']) : 1;
                const minV = isFinite(Number(c[p + 'stepMin'])) ? Number(c[p + 'stepMin']) : 0;
                const maxV = isFinite(Number(c[p + 'stepMax'])) ? Number(c[p + 'stepMax']) : 100;
                let cur = 0;
                if (targetInpId && c['svgIn_' + targetInpId] !== undefined) {
                    cur = Number(c['svgIn_' + targetInpId]) || 0;
                } else if (self._stepLocalState[actionId] !== undefined) {
                    cur = Number(self._stepLocalState[actionId]) || 0;
                }
                const next = Math.max(minV, Math.min(maxV, Math.round((cur + delta) * 1000) / 1000));
                self._stepLocalState[actionId] = next;

                if (targetInpId) {
                    const patch = {};
                    patch['svgIn_' + targetInpId] = next;
                    self.update(patch);
                    if (typeof Editor !== 'undefined' && Editor.currentId === self.id && typeof Editor._refreshReactiveInspector === 'function') {
                        Editor._refreshReactiveInspector('svgIn_' + targetInpId);
                    }
                }
                SmartSvgWidget._sendControl(c, p, topic, actionId, next, interaction);
                return;
            }

            if (actionType === 'toggle') {
                const stateTopic = String(c[p + 'stateTopic'] || '').trim();
                let curState = !!self._toggleLocalState[actionId];
                if (stateTopic && typeof Dashboard !== 'undefined' && Dashboard.liveData && Dashboard.liveData[stateTopic] !== undefined) {
                    curState = BaseWidget.coerceBindingBoolean
                        ? BaseWidget.coerceBindingBoolean(Dashboard.liveData[stateTopic])
                        : Boolean(Dashboard.liveData[stateTopic]);
                } else if (targetInpId && c['svgIn_' + targetInpId] !== undefined) {
                    const curInp = c['svgIn_' + targetInpId];
                    curState = typeof curInp === 'number' ? curInp > 0 : BaseWidget.coerceBindingBoolean(curInp);
                }
                const nextState = !curState;
                self._toggleLocalState[actionId] = nextState;

                if (targetInpId) {
                    let nextInpVal = nextState;
                    let inpDef = null;
                    if (interaction && interaction.blueprint && Array.isArray(interaction.blueprint.inputs)) {
                        for (let ii = 0; ii < interaction.blueprint.inputs.length; ii++) {
                            if (interaction.blueprint.inputs[ii].id === targetInpId) {
                                inpDef = interaction.blueprint.inputs[ii];
                                break;
                            }
                        }
                    }
                    if (inpDef && inpDef.type === 'number') {
                        const prevNum = Number(c['svgIn_' + targetInpId]);
                        if (prevNum > 0) self._lastNonZeroTargetVal[targetInpId] = prevNum;
                        nextInpVal = nextState ? (self._lastNonZeroTargetVal[targetInpId] || Number(inpDef.default) || 100) : 0;
                    }
                    const patch = {};
                    patch['svgIn_' + targetInpId] = nextInpVal;
                    self.update(patch);
                    if (typeof Editor !== 'undefined' && Editor.currentId === self.id && typeof Editor._refreshReactiveInspector === 'function') {
                        Editor._refreshReactiveInspector('svgIn_' + targetInpId);
                    }
                }
                const rawPayload = nextState ? c[p + 'payloadOn'] : c[p + 'payloadOff'];
                SmartSvgWidget._sendControl(c, p, topic, actionId, self._parsePayload(rawPayload), interaction, nextState);
                return;
            }

            SmartSvgWidget._sendControl(c, p, topic, actionId, self._parsePayload(c[p + 'payload']), interaction);
        };

        if (c[p + 'confirm'] === true && typeof CustomDialog !== 'undefined' && typeof CustomDialog.confirmWithLabels === 'function') {
            CustomDialog.confirmWithLabels('Are you sure you want to run this action?', 'Confirm Action', 'Yes', 'Cancel')
                .then(function (ok) {
                    if (ok) run();
                });
            return;
        }
        run();
    }

    static createRuntimeContext(opts) {
        const o = opts || {};
        return {
            instancePrefix: String(o.instancePrefix || 'ds-svg-'),
            svgEl: o.svgEl || null,
            idMap: o.idMap || {},
            blueprint: o.blueprint || SmartSvgWidget._emptyBlueprint(),
            mode: o.mode ? String(o.mode) : 'live',
            behaviorCache: {},
            themeCache: { gallery: o.mode === 'gallery' },
            disposables: [],
            paused: false
        };
    }

    static registerContextDisposable(ctx, fn) {
        if (!ctx || typeof fn !== 'function') return;
        if (!Array.isArray(ctx.disposables)) ctx.disposables = [];
        ctx.disposables.push(fn);
    }

    static disposeContext(ctx) {
        if (!ctx) return;
        ctx.paused = true;
        if (ctx.items) {
            ctx.items.forEach(function (item) { SmartSvgWidget.disposeContext(item); });
            ctx.items.clear();
        }
        if (ctx.themeCache && ctx.themeCache.observer) ctx.themeCache.observer.disconnect();
        SmartSvgWidget._stopAnimationLoop(ctx);
        SmartSvgWidget._cleanupImageNodes(ctx);
        if (Array.isArray(ctx.disposables) && ctx.disposables.length > 0) {
            for (let i = 0; i < ctx.disposables.length; i++) {
                try {
                    if (typeof ctx.disposables[i] === 'function') ctx.disposables[i]();
                } catch (_e) { /* ignore disposable teardown errors */ }
            }
            ctx.disposables = [];
        }
    }

    static parsedForWidget(widget, raw) {
        const parsed = SmartSvgWidget.parseSvgBlueprint(raw);
        const linked = widget._presetDesign;
        return linked && linked.raw === raw && linked.id === widget.overrides.svgPreset
            ? Object.assign({}, parsed, { cleanSvgMarkup: linked.markup }) : parsed;
    }

    _linkSavedPreset(raw, parsed) {
        const id = this.overrides.svgPreset;
        const meta = parsed.blueprint.meta;
        if (!id || parsed.error || !meta || meta.author !== 'Dashboard Studio' || meta.library ||
            /--ds-(panel|inset|divider|button|icon)-/.test(parsed.cleanSvgMarkup)) return;

        const self = this;
        SmartSvgWidget.loadPresetManifest().then(function (entries) {
            const entry = entries.find(function (item) {
                return (item.id === id || item.file === id) && item.name === meta.name;
            });
            return entry ? SmartSvgWidget.fetchPresetSvg(entry.file) : null;
        }).then(function (text) {
            if (!text || text === raw || self._mountedRawSvg !== raw ||
                self.overrides.svgCode !== raw || self.overrides.svgPreset !== id) return;
            const current = SmartSvgWidget.parseSvgBlueprint(text);
            if (current.error) return;
            const markup = SvgDesign.linkSavedLayers(parsed.cleanSvgMarkup, current.cleanSvgMarkup);
            if (!markup) return;
            self._presetDesign = { raw: raw, id: id, markup: markup };
            self._mountedRawSvg = null;
            self.render();
        }).catch(function () { /* Keep the embedded drawing available offline. */ });
    }

    _mountSvgIfChanged(rawSvg) {
        if (this._mountedRawSvg === rawSvg && this._svgCtx && this._svgCtx.svgEl) {
            return;
        }
        if (this._svgCtx) {
            SmartSvgWidget.disposeContext(this._svgCtx);
        }
        this._mountedRawSvg = rawSvg;
        if (this._presetDesign && (this._presetDesign.raw !== rawSvg || this._presetDesign.id !== this.overrides.svgPreset)) {
            this._presetDesign = null;
        }
        const parsed = SmartSvgWidget.parsedForWidget(this, rawSvg);
        if (!this._presetDesign) this._linkSavedPreset(rawSvg, parsed);
        const prefix = 'ds-svg-' + this.id + '-';
        const mounted = SmartSvgWidget.sanitizeAndNamespaceSvg(parsed.cleanSvgMarkup, prefix);

        const host = this.e.svgHost;
        host.textContent = '';

        if (!mounted.svgEl) {
            const emptyMsg = document.createElement('div');
            emptyMsg.style.fontSize = '12px';
            emptyMsg.style.opacity = '0.6';
            emptyMsg.textContent = 'Empty or invalid SVG';
            host.appendChild(emptyMsg);
            this._svgCtx = null;
            return;
        }

        mounted.svgEl.style.display = 'block';
        mounted.svgEl.style.width = '100%';
        mounted.svgEl.style.height = '100%';
        mounted.svgEl.style.maxWidth = '100%';
        mounted.svgEl.style.maxHeight = '100%';
        host.appendChild(mounted.svgEl);

        const unsupported = SmartSvgWidget.getUnsupportedCapabilities(parsed.blueprint);
        if (parsed.error) unsupported.push(parsed.error);
        if (unsupported.length > 0) {
            const notice = document.createElement('div');
            notice.setAttribute('data-ds-runtime', '1');
            notice.style.position = 'absolute';
            notice.style.left = '6px';
            notice.style.right = '6px';
            notice.style.bottom = '6px';
            notice.style.padding = '4px 8px';
            notice.style.borderRadius = '6px';
            notice.style.background = 'rgba(15, 23, 42, 0.85)';
            notice.style.color = '#f8fafc';
            notice.style.fontSize = '11px';
            notice.style.textAlign = 'center';
            notice.style.pointerEvents = 'none';
            notice.style.zIndex = '5';
            notice.textContent = parsed.error || 'Update Dashboard Studio for full support (' + unsupported.join(', ') + ')';
            host.appendChild(notice);
        }

        const mode = (typeof Dashboard !== 'undefined' && Dashboard.isEditMode) ? 'editor' : 'live';
        this._svgCtx = SmartSvgWidget.createRuntimeContext({
            instancePrefix: prefix,
            svgEl: mounted.svgEl,
            idMap: mounted.idMap,
            blueprint: parsed.blueprint,
            mode: mode
        });
    }

    _onGeometryUpdate() {
        // The SVG fills its host. ResizeObserver adjusts pixel-based design
        // values when its size changes, so moving it needs no runtime update.
        const cache = this._svgCtx && this._svgCtx.themeCache;
        if (cache && cache.designSvg && !cache.observer) SvgDesign.paint(this.e.svgHost, cache);
    }

    _renderSpecific(resolvedConfig) {
        if (!this.e || !this.e.svgHost) return;

        const c = resolvedConfig || this.config;
        this.lblEl.textContent = c.label;
        this.lblEl.style.display = c.label ? 'block' : 'none';
        this.applyTypographyToElement(this.lblEl, 'label', c);
        this.lblEl.style.transform = 'translate(' + c.labelOffX + 'px, ' + c.labelOffY + 'px)';

        const host = this.e.svgHost;
        host.style.padding = c.svgPadding + 'px';

        if ((!this.overrides || !this.overrides.svgCode) && c.svgPreset && !this._defaultPresetLoading) {
            const self = this;
            const targetPresetId = String(c.svgPreset);
            const targetFile = targetPresetId.indexOf('.svg') !== -1 ? targetPresetId : (targetPresetId + '.svg');
            this._defaultPresetLoading = true;
            SmartSvgWidget.fetchPresetSvg(targetFile).then(function (svgText) {
                self._defaultPresetLoading = false;
                if (!svgText || !self.overrides || self.overrides.svgCode) return;
                const blueprint = SmartSvgWidget.parseSvgBlueprint(svgText).blueprint;
                if (blueprint.repeaters.length) SvgRows.syncModel(blueprint, self.overrides, self.bindings, true);
                self.overrides.svgCode = svgText;
                self.notifyOverridesMutated();
                if (typeof self.render === 'function') self.render();
                if (typeof Editor !== 'undefined' && Editor.currentId === self.id) {
                    Editor.loadWidget(self.id);
                }
            }).catch(function () {
                self._defaultPresetLoading = false;
            });
        }

        this._mountSvgIfChanged(c.svgCode);
        if (this._itemTitles && typeof Editor !== 'undefined' && Editor.currentId === this.id) {
            this._itemTitles.forEach(function (sync) { sync(c); });
        }
        if (!this._svgCtx || !this._svgCtx.svgEl) return;

        this._svgCtx.paused = false;
        this._svgCtx.mode = (typeof Dashboard !== 'undefined' && Dashboard.isEditMode) ? 'editor' : 'live';

        const extent = SvgRows.updateView(this._svgCtx, c);
        let par = 'xMidYMid meet';
        if (c.svgFitMode === 'cover') par = 'xMidYMid slice';
        else if (c.svgFitMode === 'stretch') par = 'none';
        if (extent && extent.fit) par = 'xMidYMid meet';
        if (this._svgCtx.svgEl.getAttribute('preserveAspectRatio') !== par) {
            this._svgCtx.svgEl.setAttribute('preserveAspectRatio', par);
        }

        const behaviors = Array.isArray(this._svgCtx.blueprint.behaviors) ? this._svgCtx.blueprint.behaviors : [];
        let hasSliders = false;
        for (let bi = 0; bi < behaviors.length; bi++) {
            if (behaviors[bi].type === 'slider') {
                hasSliders = true;
                break;
            }
        }
        const hasActions = this._svgCtx.blueprint.repeaters.some(function (r) {
            return r.actions.length || r.behaviors.some(function (b) { return b.type === 'slider'; });
        }) || (this._svgCtx.blueprint.actions && this._svgCtx.blueprint.actions.length > 0) || hasSliders;
        if (this.elements && this.elements.container) {
            this.elements.container.classList.toggle('interactive', hasActions && !c.deactivated);
        }

        let sliderOverrides = null;
        if (this._activeSliderDrag && this._activeSliderDrag.inputId) {
            sliderOverrides = {};
            sliderOverrides[this._activeSliderDrag.inputId] = this._activeSliderDrag.value;
        } else if (this._sliderAntiBounce) {
            const now = Date.now();
            const keys = Object.keys(this._sliderAntiBounce);
            for (let ki = 0; ki < keys.length; ki++) {
                const inpId = keys[ki];
                const entry = this._sliderAntiBounce[inpId];
                if (!entry || now >= entry.until) {
                    delete this._sliderAntiBounce[inpId];
                    continue;
                }
                if (c['svgIn_' + inpId] !== undefined && Number(c['svgIn_' + inpId]) === Number(entry.value)) {
                    delete this._sliderAntiBounce[inpId];
                    continue;
                }
                if (!sliderOverrides) sliderOverrides = {};
                sliderOverrides[inpId] = entry.value;
            }
        }

        SmartSvgWidget.syncThemeVarsOnHost(host, c, this._svgCtx.blueprint, this._svgCtx.themeCache);
        SmartSvgWidget.applyRuntimeToDom(this._svgCtx, c, this._svgCtx.blueprint, sliderOverrides);
    }

    pauseForBackground() {
        if (this._svgCtx) {
            this._svgCtx.paused = true;
            SmartSvgWidget._stopAnimationLoop(this._svgCtx);
        }
    }

    resumeFromBackground() {
        if (this._svgCtx && this.elements && this.elements.wrapper && this.elements.wrapper.style.display !== 'none') {
            this._svgCtx.paused = false;
            this.render();
        }
    }

    onRemove() {
        if (this._timers) this._timers.stop();
        this._timers = null;
        if (typeof this._sliderCleanup === 'function') {
            this._sliderCleanup();
        }
        this._activeSliderDrag = null;
        this._sliderAntiBounce = {};
        if (this._svgCtx) {
            SmartSvgWidget.disposeContext(this._svgCtx);
        }
        this._svgCtx = null;
        this._mountedRawSvg = null;
        super.onRemove();
    }
}

if (typeof WidgetRegistry !== 'undefined') {
    WidgetRegistry.register('smartsvg', SmartSvgWidget);
    SmartSvgWidget.fetchDefaultSvg().catch(function () {});
}
