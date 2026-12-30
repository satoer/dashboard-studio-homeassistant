/* Shared by the editor, both galleries and the public library. Code is display-only. */
(function (global) {
    'use strict';
    const W = SmartSvgWidget;
    const token = '[[ds:prefix]]';
    const formats = W.setupFormats;
    const slug = W.setupSlug;
    const resolve = W.resolveSetupText;
    const eventPath = TopicRepeaters.path;
    const display = TopicRepeaters.resolve;
    // Only binding references are portable. Scripts keep their platform's publishing syntax.
    const bindingFormula = (formula, prefix) => resolve(formula, prefix).replace(/\{\{(?:homey|homeassistant)\/event\//g, '{{/event/');

    function el(parent, tag, text, cls) {
        const node = document.createElement(tag);
        if (cls) node.className = cls;
        if (text != null) node.textContent = text;
        if (parent) parent.appendChild(node);
        return node;
    }
    function row(parent) { return el(parent, 'div', '', 'ss-row'); }
    function button(parent, text, click, tip, primary) {
        const b = el(parent, 'button', text, primary ? 'ss-primary' : '');
        b.type = 'button';
        b.title = tip || text;
        b.setAttribute('aria-label', tip || text);
        if (parent.closest('.ss-editor-dialog')) {
            b.className = 'btn-tool' + (primary ? ' primary' : '');
            if (parent.classList.contains('ds-dialog-footer')) b.classList.add('ds-dialog-button');
        }
        b.onclick = click;
        return b;
    }
    function field(parent, tag, label, value) {
        const f = el(parent, tag);
        f.setAttribute('aria-label', label);
        f.title = label;
        f.value = value || '';
        return f;
    }
    function option(select, value, text) {
        const item = el(select, 'option', text);
        item.value = value;
        return item;
    }
    function details(parent, title, open) {
        const d = el(parent, 'details');
        el(d, 'summary', title);
        d.open = !!open;
        return d;
    }
    function formulaPreview(parent, formula, title = 'Binding Formula') {
        if (!formula) return;
        const disclosure = details(parent, title);
        disclosure.className = 'ss-formula-preview';
        const code = el(disclosure, 'div', '', 'ss-code');
        el(code, 'pre', formula);
    }

    function modal(title, icon = 'ph-bezier-curve') {
        const styled = typeof Editor !== 'undefined';
        const d = el(document.body, 'dialog', '', 'ss-setup ss-dialog' + (styled ? ' modal-content ss-editor-dialog' : ''));
        d.setAttribute('aria-label', title);
        const header = styled ? el(d, 'header', '', 'modal-header ds-dialog-header') : row(d);
        if (styled) {
            const heading = el(header, 'h2', '', 'ds-dialog-title');
            const badge = el(heading, 'span', '', 'ds-dialog-title-icon');
            el(badge, 'i', '', 'ph-bold ' + icon).setAttribute('aria-hidden', 'true');
            el(heading, 'span', title);
            const close = button(header, '', () => d.close(), 'Close');
            close.className = 'ds-dialog-close';
            el(close, 'i', '', 'ph-bold ph-x').setAttribute('aria-hidden', 'true');
        } else {
            el(header, 'strong', title);
            button(header, '×', () => d.close(), 'Close');
        }
        d.body = el(d, 'div', '', styled ? 'ss-body ds-dialog-body' : 'ss-body');
        d.footer = styled ? el(d, 'footer', '', 'ds-dialog-footer') : row(d);
        d.onkeydown = e => e.stopPropagation();
        d.onclose = () => d.remove();
        d.showModal();
        return d;
    }

    // Only the following inline tokens, headings and list elements can create DOM nodes.
    function fillInline(node, value) {
        const re = /\*\*([^*]+)\*\*|\*([^*]+)\*|\x60([^\x60]+)\x60|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/gi;
        let last = 0, m;
        while ((m = re.exec(value))) {
            node.append(value.slice(last, m.index));
            if (m[5]) {
                const a = el(node, 'a', m[4]);
                a.href = m[5];
                a.target = '_blank';
                a.rel = 'noopener noreferrer';
            } else el(node, m[1] ? 'strong' : m[2] ? 'em' : 'code', m[1] || m[2] || m[3]);
            last = re.lastIndex;
        }
        node.append(value.slice(last));
    }
    function markdown(parent, text) {
        parent.replaceChildren();
        let list;
        for (const line of String(text || '').split(/\r?\n/)) {
            const heading = /^\s{0,3}#{1,6}\s+(.*)$/.exec(line);
            if (heading) {
                list = null;
                const title = heading[1].replace(/\s+#+\s*$/, '').trim();
                if (title) fillInline(el(parent, 'h4', '', 'ss-md-h'), title);
                continue;
            }
            const match = /^\s*([-*]|\d+\.)\s+/.exec(line);
            const tag = match && (match[1].endsWith('.') ? 'ol' : 'ul');
            if (!tag) list = null;
            else if (!list || list.localName !== tag) list = el(parent, tag);
            const p = el(list || parent, list ? 'li' : 'p');
            fillInline(p, match ? line.slice(match[0].length) : line);
        }
    }

    function highlight(pre, source, format) {
        const js = format === 'homey-homeyscript';
        const re = js
            ? /(\/\/.*$)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\x60[^\x60\n]*\x60)|(\b(?:await|async|const|let|var|function|return|if|else|throw|new|for|try|catch|true|false|null)\b)|(\b\d+\b)/gm
            : /(#.*$)|("[^"\n]*"|'[^'\n]*')|([\w.-]+(?=:\s|:$))|(\b(?:true|false|\d+)\b)/gm;
        const fragment = document.createDocumentFragment();
        let last = 0, m;
        while ((m = re.exec(source))) {
            fragment.append(source.slice(last, m.index));
            el(fragment, 'span', m[0], 'ss-t' + m.findIndex((v,i) => i && v !== undefined));
            last = re.lastIndex;
        }
        fragment.append(source.slice(last));
        pre.replaceChildren(fragment);
    }

    function state(widget) { return widget && widget.overrides.svgSetup || {}; }
    function connections(setup) { return TopicRepeaters.fields(setup.topics || {}); }
    function expand(bp) {
        const out = [];
        const topics = bp.setup?.topics || {};
        for (const c of connections(bp.setup || {})) {
            const list = c.repeater && bp.repeaters.find(r => r.id === c.repeater);
            if (c.repeater && !list) continue;
            const source = list ? topics.repeaters[list.id] : null;
            if (source && !source.autoFill) continue;
            const label = (list || bp).inputs.find(i => i.id === c.input)?.label || c.input;
            out.push({ ...c, key: list ? '' : 'svgIn_' + c.input,
                label: list ? list.itemLabel + ' 1 · ' + label : label,
                suffix: list ? TopicRepeaters.suffix(source, 1, c) : c.suffix });
        }
        for (const list of bp.repeaters || []) {
            const r = topics.repeaters?.[list.id];
            if (r?.autoFill && r.count) out.push({ label: list.itemLabel + ' Count', suffix: r.prefix + '-count', repeater: list.id });
        }
        if (topics.batch && out.some(c => c.repeater)) out.push({ label: 'Update Status', suffix: 'update', marker: true });
        return out;
    }

    function plan(bp, widget, name) {
        const prefix = W.setupPrefix(bp.setup, name);
        const saved = state(widget).applied || {};
        const overrides = widget.overrides;
        const bindings = widget.bindings || {};
        const extras = new Map();
        for (const k of Object.keys(overrides)) {
            const index = k.indexOf('_bind_');
            if (index < 0 || !k.startsWith('svgIn_') || k.endsWith('_bind_formula')) continue;
            const key = k.slice(0, index);
            if (!extras.has(key)) extras.set(key, []);
            extras.get(key).push(k);
        }
        return expand(bp).map(c => {
            const key = c.key;
            const topic = eventPath(prefix, c.suffix);
            const formula = bindingFormula(c.formula, prefix);
            if (c.repeater || c.marker) return { ...c, generated: true, topic, formula };
            const current = bindings[key] || '';
            const oldFormula = overrides[key + '_bind_formula'] || '';
            const prior = saved[key];
            const modifiers = extras.get(key) || [];
            const managed = prior && prior.topic === current && prior.formula === oldFormula && !modifiers.length;
            const same = current === topic && oldFormula === formula && !modifiers.length;
            const custom = !same && !managed && !!(current || oldFormula || modifiers.length);
            return { key, topic, formula, current, same, custom, modifiers, label: c.label };
        });
    }

    // Only the confirmation dialog can opt into writes. Imports, list setup and
    // programmatic input updates never enable a new output on their own.
    function commandPlan(bp, widget, name, rows, replace) {
        const o = widget.overrides;
        const current = String(o.svgSharedTopic || '').trim();
        const base = typeof bp.commandEvent === 'string' && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(bp.commandEvent)
            ? bp.commandEvent : '';
        const suggested = base ? eventPath([base, slug(name)].filter(Boolean).join('-')) : '';
        const managed = !!current && current === state(widget).commandTopic;
        const topic = current && !managed ? current : suggested || current;
        const prefix = String(o.svgSharedPrefix ?? bp.commandPrefix ?? '');
        const timers = SvgTimers.slots(bp, o).flatMap(({ p, key, d, input }) => {
            const row = rows.find(r => r.key === key);
            if (!input || !row || (row.custom && !replace) || !FormulaEngine.hasCountdown(row.formula) ||
                o[p + 'shared'] === false || o[p + 'topic']) return [];
            const command = o[p + 'command'] ?? d.sharedCommand ?? d.id;
            if (typeof command !== 'string' || !command.trim()) return [];
            const enabled = o[p + 'enabled'];
            return [{ key: p + 'enabled', label: d.label || d.id, value: prefix + command,
                checked: enabled === true || (enabled == null && !!suggested && !o.svgSetup && !current) }];
        });
        if (!base && !timers.length && !bp.commandPrefix) return null;
        return { topic, suggested, current, prefix, timers };
    }

    function apply(bp, widget, name, replace, only, selection) {
        const problem = W.reviewSetup(bp, name).issues[0];
        if (problem) throw Error(problem.text);
        const planRows = plan(bp, widget, name);
        const automatic = new Set(only ? state(widget).automatic || [] : []);
        for (const c of planRows) if (c.repeater && (!only || only === c.repeater)) automatic.add(c.repeater);
        const rows = planRows.filter(c => !c.generated);
        const applied = {};
        const overrides = { ...widget.overrides };
        const bindings = { ...widget.bindings };
        for (const r of rows) {
            if (r.same) {
                const prior = state(widget).applied?.[r.key];
                if (prior && prior.topic === r.topic && prior.formula === r.formula) applied[r.key] = prior;
                continue;
            }
            if (r.custom && !replace) continue;
            bindings[r.key] = r.topic;
            r.modifiers.forEach(k => delete overrides[k]);
            if (r.formula) overrides[r.key + '_bind_formula'] = r.formula;
            else delete overrides[r.key + '_bind_formula'];
            applied[r.key] = { topic: r.topic, formula: r.formula };
        }
        overrides.svgSetup = { instance: name.trim(), applied };
        if (automatic.size) overrides.svgSetup.automatic = [...automatic];
        if (selection && !only) {
            if (selection.invalid) throw Error('Review the shared output topic.');
            overrides.svgSharedTopic = selection.topic;
            for (const [key, checked] of selection.timers) overrides[key] = checked;
            if (selection.managed && selection.topic) overrides.svgSetup.commandTopic = selection.topic;
        } else if (state(widget).commandTopic) {
            overrides.svgSetup.commandTopic = state(widget).commandTopic;
        }
        Dashboard.beginHistoryAction('Connect SmartSVG Topics');
        try {
            Dashboard.updateWidget(widget.id, overrides, true);
            Dashboard.updateWidgetBinding(widget.id, bindings, true);
        } finally { Dashboard.commitHistoryAction(); }
        if (typeof Editor !== 'undefined' && Editor.currentId === widget.id) Editor.loadWidget(widget.id);
    }

    function prefixControl(parent, bp, widget, initial, changed) {
        const setup = bp.setup;
        const base = setup.topics?.prefix;
        if (!base) return changed('', '', true);
        const line = row(parent);
        line.classList.add('ss-prefix-row');
        const info = el(line, 'div', '', 'ss-prefix-info');
        el(info, 'span', 'Topic Prefix', 'ss-caption');
        const result = el(info, 'code');
        const edit = button(line, 'Edit', () => {
            panel.hidden = !panel.hidden;
            edit.textContent = panel.hidden ? 'Edit' : 'Done';
        }, 'Choose a separate data source for this copy');
        const panel = el(parent, 'div', '', 'ss-panel');
        panel.hidden = true;
        const separate = el(panel, 'label', '', 'ss-check-row ds-checkbox-row');
        const check = field(separate, 'input', 'Use a separate data source');
        check.className = 'ds-checkbox';
        check.type = 'checkbox';
        check.checked = !!initial;
        separate.append(' Use a separate data source');
        const name = field(panel, 'input', 'Instance Name', initial);
        name.classList.add('control-input');
        name.placeholder = 'Instance Name, e.g. Amsterdam Central';
        const example = el(panel, 'small');
        const warning = el(parent, 'small');
        const other = new Set();
        if (widget) {
            for (const w of Object.values(Dashboard.widgets)) {
                if (w === widget || !w.overrides?.svgCode) continue;
                const s = W.parseSvgBlueprint(w.overrides.svgCode).blueprint.setup;
                if (s?.topics?.prefix) other.add(W.setupPrefix(s, state(w).instance));
            }
        }
        function change() {
            name.hidden = !check.checked;
            const instance = check.checked ? name.value.trim() : '';
            const valid = !check.checked || !!slug(instance);
            const prefix = W.setupPrefix(setup, instance);
            result.textContent = display(eventPath(prefix));
            example.textContent = valid ? display(eventPath(prefix, expand(bp)[0]?.suffix || 'status')) : 'Enter a name with letters or numbers.';
            const notes = [];
            if (other.has(prefix)) notes.push('Another widget uses this data source. Keep the same prefix to share its data, or choose an instance name for a separate source.');
            if (setup.code && prefix !== W.setupPrefix(setup, state(widget).instance)) {
                notes.push('Copy the updated code and update your external script to use this prefix.');
                if (widget && connections(setup).length) notes.push('Confirm the topic connections to save this name.');
            }
            warning.textContent = notes.join(' ');
            warning.hidden = !notes.length;
            changed(instance, prefix, valid);
        }
        name.oninput = change;
        check.onchange = () => { change(); if (check.checked) name.focus(); };
        change();
    }

    function connect(bp, widget, initial = state(widget).instance, done, only) {
        const d = modal('Connect Topics', 'ph-plugs-connected');
        d.classList.add('ss-connect-dialog');
        const host = el(d.body, 'div', '', 'ss-connect-source');
        const label = el(d.body, 'label', '', 'ss-check-row ds-checkbox-row');
        const replace = field(label, 'input', 'Replace existing custom connections');
        replace.className = 'ds-checkbox';
        replace.type = 'checkbox';
        label.append(' Replace existing custom connections');
        const list = el(d.body, 'div', '', 'ss-review');
        const issueText = el(d.body, 'small', '', 'ss-error');
        issueText.setAttribute('role', 'status');
        button(d.footer, 'Cancel', () => d.close());
        const commit = button(d.footer, 'Connect Topics', () => {
            apply(bp, widget, instance, replace.checked, only, selection);
            d.close();
            if (done) done();
        }, 'Apply the reviewed connections', true);
        let instance, valid;
        const editor = typeof Editor === 'undefined' ? null : Editor;
        d.addEventListener('close', () => editor?._cleanupSubtreeDropdowns(list));
        function section(title, icon) {
            const block = el(list, 'section', '', 'ss-review-section');
            const heading = el(block, 'div', '', 'ss-review-heading');
            el(heading, 'i', '', 'ph-bold ' + icon).setAttribute('aria-hidden', 'true');
            el(heading, 'h3', title);
            return block;
        }
        function topicReadout(parent, path) {
            if (editor) parent.appendChild(editor.createTopicReadout(path));
            else el(parent, 'code', path);
        }
        function connection(parent, r, name) {
            const line = el(parent, 'div', '', 'ss-review-row');
            const field = el(line, 'div', '', 'ss-review-field');
            el(field, 'strong', name);
            if (r.custom) el(field, 'small', replace.checked ? 'Replace custom binding' : 'Keep custom binding');
            const paths = el(line, 'div', '', 'ss-review-paths');
            const replacing = r.custom && replace.checked;
            if (r.custom && r.current) {
                el(paths, 'span', 'Current', 'ss-caption');
                topicReadout(paths, display(r.current));
                el(paths, 'span', replacing ? 'Replacement' : 'Proposed', 'ss-caption');
            }
            topicReadout(paths, display(r.topic));
            formulaPreview(paths, r.formula, r.custom && !replacing ? 'Proposed Binding Formula' : undefined);
        }
        const timerChoices = new Map();
        let selection, editedTopic;
        function reviewCommands(rows) {
            selection = null;
            if (only) return;
            const plan = commandPlan(bp, widget, instance, rows, replace.checked);
            if (!plan) return;
            const block = section(plan.timers.length ? 'Shared Output & Timers' : 'Shared Output', 'ph-lightning');
            const line = el(block, 'div', '', 'ss-review-row');
            el(line, 'span', 'Shared Output Topic', 'ss-review-field');
            const input = field(line, 'input', 'Shared Output Topic', editedTopic ?? plan.topic);
            input.className = 'control-input';
            input.placeholder = '/event/your-command';
            const hint = el(block, 'small', '', 'ss-command-hint');
            const options = plan.timers.map(timer => {
                const label = el(block, 'label', '', 'ss-review-row ss-timer-row');
                const toggle = el(label, 'span', '', 'ss-check-row ds-checkbox-row');
                const box = field(toggle, 'input', 'Enable ' + timer.label);
                box.type = 'checkbox';
                box.className = 'ds-checkbox';
                box.checked = timerChoices.get(timer.key) ?? timer.checked;
                toggle.append(' Enable ' + timer.label);
                el(label, 'code', timer.value);
                box.onchange = () => { timerChoices.set(timer.key, box.checked); update(); };
                return { box, timer };
            });
            function update() {
                const topic = input.value.trim();
                const event = topic.replace(/^(?:homey|homeassistant)?\/event\//, '');
                const root = HomeyTopicAlias.eventRoot();
                const invalid = !!topic && (/[+#\0]/.test(topic) || (root && (!event || event.startsWith('timer/') ||
                    (topic.includes('/') && topic === event))) || rows.some(r => display(r.topic) === display(root && !topic.includes('/') ? eventPath(topic) : topic)));
                const missing = !topic && options.some(({ box }) => box.checked);
                hint.classList.toggle('ss-error', !!invalid || missing);
                const flow = root === HomeyTopicAlias.EVENTS && bp.setup.code?.some(c => c.format === 'homey-homeyscript');
                hint.textContent = invalid ? 'Choose a separate command topic, such as /event/player.' :
                    missing ? 'Enter a shared output topic or uncheck the timers.' :
                    !topic ? 'Leave blank for incoming data only.' :
                    (plan.prefix ? 'Command prefix ' + plan.prefix + '. ' : '') +
                    (flow ? 'Homey Flow · Dashboard Studio event triggered → Event Name “' + event +
                        '”. Pass Value (String) to the HomeyScript Argument field.' :
                        'Shared controls send commands here. Individual outputs stay unchanged.');
                selection = { topic, managed: topic === plan.suggested && (!plan.current || plan.current === state(widget).commandTopic),
                    timers: options.map(({ timer, box }) => [timer.key, box.checked]), invalid: invalid || missing };
                commit.disabled = !valid || !!issueText.textContent || !!selection.invalid;
            }
            input.oninput = () => { editedTopic = input.value; update(); };
            update();
        }
        function refresh() {
            const rows = plan(bp, widget, instance).filter(c => !only || !c.repeater || c.repeater === only);
            const shared = rows.filter(r => !r.generated);
            const lists = new Set(rows.filter(r => r.repeater).map(r => r.repeater));
            const custom = shared.filter(r => r.custom).length;
            const count = shared.filter(r => !r.same && (!r.custom || replace.checked)).length;
            const issue = W.reviewSetup(bp, instance).issues[0];
            issueText.textContent = issue ? issue.text : '';
            issueText.hidden = !issue;
            label.hidden = !custom;
            editor?._cleanupSubtreeDropdowns(list);
            list.replaceChildren();
            reviewCommands(shared);
            if (shared.length) {
                const block = section('Shared Connections', 'ph-link');
                for (const r of shared) connection(block, r, r.label);
            }
            for (const id of lists) {
                const repeater = bp.repeaters.find(r => r.id === id);
                const block = section(repeater.section, 'ph-list-bullets');
                el(block, 'p', 'New items connect as their values arrive. These paths show the first item.', 'ss-review-note');
                for (const r of rows.filter(c => c.repeater === id)) {
                    const name = r.input ? repeater.inputs.find(i => i.id === r.input)?.label || r.input : r.label;
                    connection(block, r, name);
                }
            }
            const marker = rows.find(r => r.marker);
            if (marker) {
                const block = section('Update Status', 'ph-arrows-clockwise');
                connection(block, marker, 'Topic');
            }
            commit.textContent = selection || lists.size ? 'Connect Topics' : count ? 'Connect ' + count + (count === 1 ? ' Topic' : ' Topics') : 'Save Prefix';
            commit.disabled = !valid || !!issue || !!selection?.invalid || (!selection && !lists.size && !count && instance === (state(widget).instance || ''));
        }
        replace.onchange = refresh;
        prefixControl(host, bp, widget, initial, (name, prefix, ok) => { instance = name; valid = ok; refresh(); });
    }

    async function clipboard(source, b) {
        try {
            if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(source);
            else {
                const t = field(b.parentNode, 'textarea', 'Copy Code', source);
                try {
                    t.select();
                    if (!document.execCommand('copy')) throw Error('Clipboard unavailable');
                } finally { t.remove(); }
            }
            b.textContent = 'Copied!';
        } catch { b.textContent = 'Select and copy manually'; }
        setTimeout(() => { b.textContent = 'Copy Code'; }, 2000);
    }

    function render(parent, bp, widget, dialog) {
        parent.replaceChildren();
        parent.classList.add('ss-setup');
        const setup = bp.setup || {};
        const code = setup.code || [];
        const rows = expand(bp, widget);
        if (dialog && bp.meta.description) el(parent, 'p', bp.meta.description);
        if (setup.instructions) {
            el(parent, 'h4', 'Instructions');
            markdown(el(parent, 'div'), setup.instructions);
        }
        let block, pre, source, copy, instance, prefix, valid, applyBtn, warning;
        if (code.length) {
            el(parent, 'h4', 'Code');
            const ha = global.DataDriverRegistry?.getType?.() === 'homeassistant';
            block = code.find(c => c.format.startsWith(ha ? 'ha-' : 'homey-')) || code[0];
            if (code.length > 1) {
                const select = field(parent, 'select', 'Code Format');
                code.forEach(c => option(select, c.format, formats[c.format] || 'Unknown format'));
                select.value = block.format;
                select.onchange = () => { block = code[select.selectedIndex]; refresh(); };
            } else el(parent, 'strong', formats[block.format] || 'Code');
        }
        const prefixHost = el(parent, 'div');
        if (code.length) {
            warning = el(parent, 'small', '', 'ss-error');
            const box = el(parent, 'div', '', 'ss-code');
            const actions = row(box);
            el(actions, 'small', 'Review the code before running it.');
            const expand = button(actions, 'Expand', () => {
                const large = box.classList.toggle('ss-large');
                expand.textContent = large ? 'Collapse' : 'Expand';
            }, 'Expand or collapse the code');
            copy = button(actions, 'Copy Code', () => clipboard(source, copy), 'Copy the displayed code', true);
            pre = el(box, 'pre');
        }
        let list;
        if (!widget && rows.length) list = el(details(parent, 'Topic Connections (' + rows.length + ')'), 'div');
        if (widget && rows.length) {
            applyBtn = button(dialog.footer, 'Connect Topics', () => connect(bp, widget, instance, () => dialog.close()), 'Review topic connections', true);
        } else if (widget && setup.topics && code.length) {
            applyBtn = button(dialog.footer, 'Save Prefix', () => { apply(bp, widget, instance, false); dialog.close(); });
        }
        function refresh() {
            if (block) {
                source = resolve(block.source, prefix);
                highlight(pre, source, block.format);
                copy.disabled = !valid || /\[\[ds:/i.test(source) || (block.source.includes(token) && !prefix);
                const hardcoded = rows.length && block.format !== 'ha-rest' && !block.source.includes(token);
                warning.textContent = !valid ? 'Enter an Instance Name with letters or numbers, or turn off Use a separate data source.' :
                    copy.disabled ? 'A topic name could not be filled in. In Studio → Docs, set Default Topic Prefix and use exactly [[ds:prefix]] in the script.' :
                    hardcoded ? 'This script uses fixed names. Changing the instance will leave those names unchanged. Open Studio → Docs → Companion Scripts to fix the prefix.' : '';
                warning.hidden = !warning.textContent;
            }
            if (applyBtn) applyBtn.disabled = !valid;
            if (list) {
                list.replaceChildren();
                for (const c of rows) {
                    el(list, 'strong', c.label);
                    el(list, 'code', display(eventPath(prefix, c.suffix)));
                    formulaPreview(list, bindingFormula(c.formula, prefix));
                }
            }
        }
        prefixControl(prefixHost, bp, widget, state(widget).instance, (name, p, ok) => {
            instance = name; prefix = p; valid = ok; refresh();
        });
    }

    function open(bp, widget) {
        const d = modal(bp.meta.name || 'Instructions');
        render(d.body, bp, widget, d);
        button(d.footer, 'Close', () => d.close());
    }

    function codeEditor(parent, block, save, expand) {
        const counter = el(parent, 'small');
        const box = el(parent, 'div', '', 'ss-editor');
        const gutter = el(box, 'pre');
        const backdrop = el(box, 'pre');
        const area = field(box, 'textarea', formats[block.format], block.source);
        area.spellcheck = false;
        area.wrap = 'off';
        function scroll() {
            gutter.scrollTop = backdrop.scrollTop = area.scrollTop;
            backdrop.scrollLeft = area.scrollLeft;
        }
        function paint() {
            const lines = area.value.split('\n');
            const count = lines.length - (lines[lines.length - 1] ? 0 : 1);
            counter.textContent = count + (count === 1 ? ' line' : ' lines') + ' · ' +
                area.value.length + (area.value.length === 1 ? ' character' : ' characters');
            gutter.textContent = lines.map((_, i) => i + 1).join('\n') + '\n';
            highlight(backdrop, area.value + '\n', block.format);
            scroll();
        }
        area.oninput = () => { save(area.value); paint(); };
        area.onscroll = scroll;
        function insert(text) {
            area.setRangeText(text, area.selectionStart, area.selectionEnd, 'end');
            area.focus();
            area.oninput();
        }
        area.onkeydown = e => {
            if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); insert('  '); }
            if (e.key === 'Enter') {
                const last = area.value.slice(0, area.selectionStart).split('\n').pop();
                e.preventDefault();
                insert('\n' + last.match(/^\s*/)[0] + (/[:{\[]\s*$/.test(last) ? '  ' : ''));
            }
        };
        paint();
        const actions = row(parent);
        button(actions, 'Insert Topic Prefix', () => insert(token), 'Insert the prefix at the cursor. Put it inside quotes in JavaScript.');
        if (expand) {
            const expandBtn = button(actions, 'Expand', () => {
                const large = box.classList.toggle('ss-wide');
                expandBtn.textContent = large ? 'Collapse' : 'Expand';
            }, 'Use a taller code editor');
        }
    }

    function author(parent, studio) {
        const bp = studio._blueprint;
        parent.classList.add('ss-setup', 'ss-author');
        const setup = W.normalizeSetup(bp.setup) || {};
        const blocks = setup.code || [];
        const rows = connections(setup);
        const groups = setup.topics?.repeaters || {};
        for (const list of bp.repeaters || []) {
            groups[list.id] ||= { prefix: slug(list.itemLabel || list.id), autoFill: true, count: false };
        }
        const chapter = (title, open) => el(details(parent, title, open), 'div', '', 'ss-author-body');
        function issueSlot(host, key) {
            const message = el(host, 'div', '', 'ss-error');
            message.dataset.setupIssue = key;
            message.hidden = true;
            return message;
        }
        const info = chapter('Instructions', true);
        const editor = el(info, 'div', '', 'ss-md-studio');
        const toolbar = el(editor, 'div', '', 'text-full-editor-toolbar tfe-raw-toolbar');
        const toolRow = el(toolbar, 'div', '', 'text-full-editor-toolbar-row');
        const area = field(editor, 'textarea', 'Instructions', setup.instructions);
        area.className = 'text-full-editor-ta';
        area.placeholder = 'How do I set up this widget?';
        const preview = el(editor, 'div', '', 'ss-md-preview');
        const scripts = chapter('Companion Scripts');
        const topics = chapter('Topic Connections');
        const fields = bp.inputs.map(i => ({ id: i.id, label: i.label || i.id }));
        for (const list of bp.repeaters || []) {
            for (const i of list.inputs) fields.push({ id: i.id, label: i.label || i.id, repeater: list.id, group: list.section });
        }
        const sameField = (i, c) => i.id === c.input && (i.repeater || "") === (c.repeater || "");
        const describe = i => (i.group ? i.group + ' / ' : '') + i.label + ' (' + i.id + ')';
        el(topics, 'strong', 'Default Topic Prefix');
        const prefix = field(topics, 'input', 'Default Topic Prefix', setup.topics?.prefix);
        issueSlot(topics, 'prefix');
        prefix.placeholder = slug(bp.meta.name);
        const batchLabel = el(topics, 'label');
        const batch = field(batchLabel, 'input', 'Coordinate Updates');
        batch.dataset.editorTooltip = 'smartsvg.batch';
        batch.type = 'checkbox';
        batch.checked = !!setup.topics?.batch;
        batchLabel.append(' Coordinate Updates');
        batch.onchange = () => save();
        const table = el(topics, 'div');
        const controls = row(topics);
        const otherErrors = el(parent, 'div', '', 'ss-error');
        const status = el(parent, 'small');
        const privacy = el(parent, 'div');
        const show = button(parent, 'Preview Instructions', () => open(bp), 'See the instructions and code as your users will see them');
        show.hidden = true;
        const firstIssue = W.reviewSetup(bp).issues[0];
        const target = studio._setupIssueField || firstIssue?.field;
        const initial = target?.startsWith('code:') ? Number(target.slice(5)) : 0;
        let active = blocks[initial] ? initial : 0, lastField, repair;
        const copyIssues = button(parent, 'Copy Errors for AI', () => studio._copyIssues(W.reviewSetup(bp).issues, bp),
            'Copy the error messages and repair instructions without the drawing or scripts');
        parent.prepend(copyIssues);
        function offerRepair(review) {
            if (!repair) return;
            repair.hidden = true;
            repair.replaceChildren();
            if (!review.issues.some(i => i.field === 'code:' + active && i.kind === 'missing-prefix')) return;
            const candidate = W.homeyPrefixFix(blocks[active], '');
            if (!candidate) return;
            const { name, line, value } = candidate;
            repair.hidden = false;
            if (prefix.value && prefix.value !== value) {
                el(repair, 'div', 'Line ' + line + ' uses “' + value + '”, but Default Topic Prefix is “' + prefix.value +
                    '”. If the script is correct, set Default Topic Prefix to “' + value + '” in Topic Connections to enable the fix. Otherwise replace the value of ' + name + " with '[[ds:prefix]]' to use the widget’s name.");
                return;
            }
            el(repair, 'div', 'Line ' + line + ' · Replace the value of ' + name + ' with ' + token +
                ' and keep “' + value + '” as the default. The script copied for Homey will still use “' + value + '” unless you add an instance name.');
            button(repair, 'Fix Topic Prefix', () => {
                const fix = W.homeyPrefixFix(blocks[active], prefix.value);
                if (!fix) return;
                prefix.value = fix.value;
                blocks[active].source = fix.source;
                drawScripts();
                save();
                studio._showToast('Topic prefix updated. Use Undo to restore the previous script.');
            }, 'Fix Topic Prefix', true);
        }
        const samples = [];
        function validate() {
            const review = W.reviewSetup(bp);
            privacy.hidden = !review.warnings?.length;
            privacy.replaceChildren();
            if (!privacy.hidden) privacy.appendChild(W.setupWarningPanel(review.warnings));
            const issues = review.issues.map(i => i.text);
            copyIssues.hidden = !issues.length;
            offerRepair(review);
            const placed = new Set();
            for (const slot of parent.querySelectorAll('[data-setup-issue]')) {
                const key = slot.dataset.setupIssue;
                placed.add(key);
                const local = review.issues.filter(i => i.field === key);
                slot.hidden = !local.length;
                slot.replaceChildren();
                if (local.length) slot.appendChild(studio._issuePanel(local.map(i =>
                    i.kind === 'missing-prefix' && repair && !repair.hidden
                        ? { ...i, text: 'This script uses a fixed topic name. Two copies of the widget could overwrite each other’s readings.' }
                        : i), 'docs'));
            }
            const picker = scripts.querySelector('select');
            if (blocks.length && picker) {
                blocks.forEach((block, i) => {
                    const key = 'code:' + i;
                    const invalid = review.issues.some(issue => issue.field === key);
                    picker.options[i].textContent = (formats[block.format] || 'Unknown format') + (invalid ? ' (needs attention)' : '');
                    placed.add(key);
                });
            }
            const rest = review.issues.filter(i => !placed.has(i.field));
            otherErrors.hidden = !rest.length;
            otherErrors.replaceChildren();
            if (rest.length) otherErrors.appendChild(studio._issuePanel(rest, 'docs'));
            const text = [...review.notes];
            if (!issues.length && rows.length) text.unshift(rows.length + ' valid connection' + (rows.length === 1 ? '' : 's'));
            status.textContent = text.join('\n');
            status.hidden = !text.length;
            show.disabled = !bp.setup || !!issues.length;
            samples.forEach(({sample, c}) => {
                const group = groups[c.repeater];
                sample.textContent = display(eventPath(prefix.value, group ? TopicRepeaters.suffix(group, 1, c) : c.suffix));
            });
        }
        function save(target) {
            if (!target || lastField !== target) studio._pushUndo();
            lastField = target;
            const hasPrefix = rows.length || blocks.some(b => b.source.includes(token));
            const map = id => Object.fromEntries(rows.filter(c => (c.repeater || '') === id)
                .map(c => [c.input, { suffix: c.suffix, formula: c.formula }]));
            const repeaters = Object.fromEntries(Object.entries(groups).filter(([id]) => rows.some(c => c.repeater === id))
                .map(([id,g]) => [id, { ...g, connections: map(id) }]));
            const next = W.normalizeSetup({
                instructions: area.value, code: blocks,
                topics: hasPrefix ? { prefix: prefix.value, batch: batch.checked, connections: map(""), repeaters } : undefined
            });
            if (next) bp.setup = next;
            else delete bp.setup;
            studio._syncDirtyUi();
            validate();
        }
        parent.addEventListener('focusout', () => { lastField = null; });
        function suggestPrefix() { if (!prefix.value) prefix.value = slug(bp.meta.name); }
        prefix.oninput = () => save(prefix);
        prefix.onchange = () => { prefix.value = slug(prefix.value); save(prefix); };
        prefix.onfocus = () => { prefix.placeholder = slug(bp.meta.name); };
        function refreshInstructions() {
            preview.hidden = !area.value;
            markdown(preview, area.value);
        }
        area.oninput = () => { refreshInstructions(); save(area); };
        refreshInstructions();
        for (const spec of [
            ['Heading', 'ph-text-h', '## ', ''],
            ['Bold', 'ph-text-b', '**', '**'],
            ['Italic', 'ph-text-italic', '*', '*'],
            ['Bullet list', 'ph-list-bullets', '- ', ''],
            ['Inline code', 'ph-code', '\x60', '\x60'],
            ['Link', 'ph-link', '[', '](https://)']
        ]) {
            const b = el(toolRow, 'button', '', 'text-full-editor-tb');
            b.type = 'button';
            b.title = spec[0];
            b.setAttribute('aria-label', spec[0]);
            el(b, 'i', '', 'ph-bold ' + spec[1]).setAttribute('aria-hidden', 'true');
            b.onclick = () => {
                const selected = area.value.slice(area.selectionStart, area.selectionEnd);
                area.setRangeText(spec[2] + (selected || 'text') + spec[3], area.selectionStart, area.selectionEnd, 'select');
                area.focus();
                area.oninput();
            };
        }

        function drawScripts() {
            scripts.replaceChildren();
            repair = null;
            const available = Object.keys(formats).filter(k => !blocks.some(b => b.format === k));
            if (blocks.length) {
                const top = row(scripts);
                const picker = field(top, 'select', 'Edit Code Block');
                blocks.forEach((b, i) => option(picker, i, formats[b.format] || 'Unknown format'));
                picker.selectedIndex = active;
                picker.onchange = () => { active = picker.selectedIndex; drawScripts(); validate(); };
                button(top, '×', () => {
                    blocks.splice(active, 1);
                    active = Math.max(0, active - 1);
                    drawScripts(); save();
                }, 'Remove this code block');
                const block = blocks[active];
                codeEditor(scripts, block, value => {
                    block.source = value;
                    if (value.includes(token)) suggestPrefix();
                    save(block);
                }, true);
                const message = issueSlot(scripts, 'code:' + active);
                scripts.querySelector('.ss-editor').after(message);
                repair = el(scripts, 'div', '', 'ss-prefix-fix');
                message.after(repair);
            }
            if (available.length) {
                const bottom = row(scripts);
                const add = field(bottom, 'select', 'New Code Format');
                available.forEach(k => option(add, k, formats[k]));
                button(bottom, '+ Add', () => {
                    active = blocks.length;
                    blocks.push({ format: add.value, source: '' });
                    drawScripts(); save();
                }, 'Add a companion script for the selected format');
            }
        }

        function drawRows() {
            table.replaceChildren();
            samples.length = 0;
            const panels = new Map([['', details(table, 'Widget Connections', true)]]);
            for (const list of bp.repeaters || []) {
                const panel = details(table, list.section, true);
                panels.set(list.id, panel);
                const g = groups[list.id];
                for (const [k,text,tip] of [['autoFill','Enable Auto Fill','autoFill'],['count','Use Item Count Topic','count']]) {
                    const line = el(panel, 'label');
                    const f = field(line, 'input', text);
                    f.type = 'checkbox';
                    f.dataset.editorTooltip = 'smartsvg.' + tip;
                    f.checked = g[k];
                    line.append(' ' + text);
                    if (k === 'count') issueSlot(panel, 'count:' + list.id);
                    f.onchange = () => { g[k] = f.checked; save(); };
                }
                const line = row(panel);
                el(line, 'span', 'Repeater Topic Name');
                const name = field(line, 'input', 'Repeater Topic Name', g.prefix);
                name.dataset.editorTooltip = 'smartsvg.repeaterName';
                issueSlot(panel, 'list:' + list.id);
                name.oninput = () => { g.prefix = name.value; save(name); };
                name.onchange = () => { name.value = slug(name.value); name.oninput(); };
                if (!rows.some(c => c.repeater === list.id)) el(panel, 'small', 'Generate or add a connection to save this list.');
            }
            for (const c of rows) {
                const group = el(panels.get(c.repeater || '') || table, 'div', '', 'ss-panel');
                const top = row(group);
                const current = fields.find(i => sameField(i,c));
                el(top, 'span', current?.label || 'Missing input ' + c.input);
                const suffix = field(top, 'input', 'Topic Suffix', c.suffix);
                const fieldKey = JSON.stringify([c.repeater || '', c.input]);
                issueSlot(group, 'suffix:' + fieldKey);
                suffix.placeholder = 'Topic Suffix';
                suffix.oninput = () => { c.suffix = suffix.value; save(suffix); };
                suffix.onchange = () => { suffix.value = slug(suffix.value); suffix.oninput(); };
                const more = row(group);
                samples.push({ sample: el(more, 'small'), c });
                button(more, 'Formula', () => { formula.hidden = !formula.hidden; if (!formula.hidden) formula.focus(); }, 'Edit the binding formula. Use value for the incoming reading.');
                button(more, 'Remove', () => {
                    rows.splice(rows.indexOf(c), 1);
                    drawRows(); save();
                }, 'Remove this topic connection');
                const formula = field(group, 'textarea', 'Binding Formula', c.formula);
                issueSlot(group, 'formula:' + fieldKey);
                formula.placeholder = 'round(value, 1)';
                formula.hidden = !c.formula;
                formula.oninput = () => { c.formula = formula.value; save(formula); };
            }
            const available = fields.filter(i => !rows.some(c => sameField(i, c)));
            controls.replaceChildren();
            function addInputs(selected) {
                suggestPrefix();
                for (const i of selected) {
                    const base = slug(i.id) || slug(i.label);
                    let suffix = base;
                    let n = 2;
                    while (rows.some(c => (c.repeater || '') === (i.repeater || '') && c.suffix === suffix)) suffix = base + '-' + n++;
                    rows.push({ input: i.id, suffix, repeater: i.repeater });
                }
                drawRows(); save();
            }
            if (available.length) {
                const line = row(controls);
                const picker = field(line, 'select', 'Widget Setting');
                available.forEach((i,j) => option(picker,j,describe(i)));
                button(line, '+ Add Connection', () => addInputs([available[picker.selectedIndex]]), 'Connect another widget setting to a published value');
            }
            const generateHost = el(controls, 'div', '', 'ss-generate');
            generateHost.hidden = true;
            button(controls, 'Generate from Inputs', () => {
                generateHost.hidden = !generateHost.hidden;
                if (generateHost.hidden) return;
                generateHost.replaceChildren();
                const all = el(generateHost, 'label');
                const toggle = field(all, 'input', 'Select All');
                toggle.type = 'checkbox';
                toggle.checked = true;
                all.append(' Select All');
                const boxes = available.map(i => {
                    const label = el(generateHost, 'label');
                    const f = field(label, 'input', i.label || i.id);
                    f.type = 'checkbox';
                    f.checked = true;
                    label.append(' ' + describe(i));
                    return f;
                });
                toggle.onchange = () => boxes.forEach(f => { f.checked = toggle.checked; });
                button(generateHost, 'Generate', () => {
                    const selected = available.filter((_, i) => boxes[i].checked);
                    if (selected.length) addInputs(selected);
                }, 'Create connections for the selected settings', true);
            }, 'Choose which inputs should receive a topic').disabled = !available.length;
        }
        drawScripts();
        drawRows();
        validate();
        if (firstIssue) {
            const slot = Array.from(parent.querySelectorAll('[data-setup-issue]')).find(s => s.dataset.setupIssue === target);
            for (let node = slot; node && node !== parent; node = node.parentElement) {
                if (node.tagName === 'DETAILS') node.open = true;
            }
            if (slot) studio._focusBox = slot;
        }
    }

    function updated(previous, bp, widget) {
        const before = previous.setup || {}, after = bp.setup || {};
        const changes = [];
        if (before.instructions !== after.instructions) changes.push('instructions');
        if (JSON.stringify(before.code) !== JSON.stringify(after.code)) changes.push('companion code');
        const topics = JSON.stringify(before.topics) !== JSON.stringify(after.topics);
        if (topics) changes.push('topic connections');
        if (!changes.length) return;
        const d = modal('Widget Setup Changed');
        el(d.body, 'p', 'This update changes ' + changes.join(', ') + '. Review your setup and update any installed scripts manually.');
        if (after.code || after.instructions) button(d.footer, 'View Instructions', () => { d.close(); open(bp, widget); });
        if (topics && connections(after).length) button(d.footer, 'Connect New Topics', () => { d.close(); connect(bp, widget); });
        button(d.footer, 'Close', () => d.close());
    }

    global.SvgSetup = { open, render, connect, author, plan, commandPlan, apply, updated };
})(window);
