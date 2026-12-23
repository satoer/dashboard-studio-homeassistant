/* Portable event templates and runtime-only lists. No editor or SVG dependency. */
class TopicRepeaters {
    static path(prefix, suffix) {
        return '/event/' + prefix + (suffix ? '-' + suffix : '');
    }

    static resolve(path) {
        return (typeof HomeyTopicAlias !== 'undefined' && HomeyTopicAlias.resolveEvent(path)) || path;
    }

    static suffix(list, number, field) {
        return list.prefix + '-' + number + '-' + field.suffix;
    }

    static fields(topics) {
        const rows = [];
        function collect(map, repeater) {
            Object.keys(map || {}).forEach(input => {
                const f = map[input];
                rows.push({ input, repeater, suffix: f.suffix, formula: f.formula || '' });
            });
        }
        collect(topics.connections, '');
        Object.keys(topics.repeaters || {}).forEach(id => collect(topics.repeaters[id].connections, id));
        return rows;
    }

    // Only public, typed connection data survives export. Validate before copying
    // so an invalid mapping cannot silently become a different working connection.
    static normalize(raw) {
        const plain = o => o && typeof o === 'object' && !Array.isArray(o);
        const valid = id => /^[A-Za-z][\w.-]*$/.test(id) && !(id in Object.prototype);
        const out = { prefix: typeof raw.prefix === 'string' ? raw.prefix : '' };
        function map(fields) {
            if (!plain(fields)) throw Error('Use an object for connections. Each key must be an input ID, for example {"title":{"suffix":"title"}}.');
            const result = {};
            Object.keys(fields).forEach(id => {
                const f = fields[id];
                if (!valid(id) || !plain(f) || typeof f.suffix !== 'string' ||
                    (f.formula !== undefined && typeof f.formula !== 'string')) throw Error('Check the connection for "' + id + '". Use an input ID starting with a letter, a text suffix and an optional text formula.');
                result[id] = { suffix: f.suffix };
                if (f.formula && f.formula.trim()) result[id].formula = f.formula;
            });
            return result;
        }
        if (raw.batch !== undefined && typeof raw.batch !== 'boolean') throw Error('Set setup.topics.batch to true or false without quotes, or omit it for independent updates.');
        if (raw.batch) out.batch = true;
        if (raw.connections !== undefined) {
            const fields = map(raw.connections);
            if (Object.keys(fields).length) out.connections = fields;
        }
        if (raw.repeaters !== undefined) {
            if (!plain(raw.repeaters)) throw Error('Use an object for setup.topics.repeaters with one key per repeater ID.');
            Object.keys(raw.repeaters).forEach(id => {
                const r = raw.repeaters[id];
                if (!valid(id) || !plain(r) || typeof r.prefix !== 'string' || typeof r.autoFill !== 'boolean' ||
                    typeof r.count !== 'boolean') throw Error('Check setup.topics.repeaters.' + id + '. Use a valid list ID, a text prefix, true or false for autoFill and count, and a connections object.');
                if (!out.repeaters) out.repeaters = {};
                out.repeaters[id] = { prefix: r.prefix, autoFill: r.autoFill, count: r.count, connections: map(r.connections) };
            });
        }
        return out;
    }

    static validate(topics, lists, error) {
        const paths = new Set(), prefixes = new Set(), conflicts = new Set();
        const claim = (path, field) => {
            if (paths.has(path) && !conflicts.has(field)) {
                conflicts.add(field);
                error('Two connections use "' + path + '". ' + (topics.batch && path === 'update'
                    ? 'Coordinate Updates reserves update. Choose another suffix.'
                    : 'Give each field a different suffix. Check generated list names and count topics too.'), field);
            }
            paths.add(path);
        };
        if (topics.batch) claim('update');
        Object.keys(topics.connections || {}).forEach(id => claim(topics.connections[id].suffix, 'suffix:' + JSON.stringify(['', id])));
        Object.keys(topics.repeaters || {}).forEach(id => {
            const r = topics.repeaters[id];
            const list = lists.find(l => l.id === id);
            if (!list || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(r.prefix) || prefixes.has(r.prefix)) {
                error(!list ? 'List "' + id + '" no longer exists. Restore its repeater or remove its setup.topics.repeaters entry.'
                    : 'Give list "' + id + '" a unique Repeater Topic Name. Use lowercase letters or digits separated by single hyphens, such as room-sensor.', 'list:' + id);
            }
            prefixes.add(r.prefix);
            if (topics.batch && r.autoFill && !r.count) error('List "' + id + '" needs an item count to finish coordinated updates. Enable count for this list or turn off Coordinate Updates.', 'count:' + id);
            if (r.count) claim(r.prefix + '-count', 'list:' + id);
            const keys = Object.keys(r.connections);
            if (!keys.length || (list && list.titleField && r.autoFill && !keys.includes(list.titleField))) {
                error(!keys.length ? 'List "' + id + '" has no connections. Connect at least one item field or remove its topic mapping.'
                    : 'Connect the title field "' + list.titleField + '" for list "' + id + '" so automatic items have a name.', 'list:' + id);
            }
            keys.forEach(key => {
                for (let n = 1; n <= 100; n++) claim(this.suffix(r, n, r.connections[key]), 'suffix:' + JSON.stringify([id, key]));
            });
        });
    }

    constructor(topics, prefix, active, read, formula) {
        this.base = TopicRepeaters.resolve(TopicRepeaters.path(prefix));
        this.head = this.base + '-';
        this.marker = topics.batch ? this.head + 'update' : '';
        this.shared = new Map();
        this.lists = new Map();
        this.deps = new Set();
        this.read = read;
        this.values = new Map();
        this.pending = null;
        this.completed = false;
        this.incomplete = false;
        this.revision = 0;
        this.structural = 0;
        this.positions = 0;
        Object.keys(topics.connections || {}).forEach(id => {
            this.shared.set(this.head + topics.connections[id].suffix, id);
        });
        Object.keys(topics.repeaters || {}).forEach((id, i) => {
            const r = topics.repeaters[id];
            if (!r.autoFill || !active.includes(id)) return;
            const head = this.head + r.prefix + '-';
            const fields = new Map();
            Object.keys(r.connections).forEach(input => {
                const f = r.connections[input], expr = formula(f.formula || '', prefix);
                expr.replace(/\{\{([^}]+)\}\}/g, (m, path) => { this.deps.add(TopicRepeaters.resolve(path)); return m; });
                fields.set(f.suffix, { input, formula: expr });
            });
            this.lists.set(id, { id, head, fields, count: r.count ? head + 'count' : '',
                key: 'auto' + Array.from(id).map(ch => ch.charCodeAt(0).toString(16)).join('') + 'x', length: 0, explicit: false, warning: false });
        });
    }

    match(topic) {
        if (topic === this.marker || this.shared.has(topic)) return {};
        for (const list of this.lists.values()) {
            if (topic === list.count) return { list };
            if (!topic.startsWith(list.head)) continue;
            const m = /^([1-9]\d*)-(.+)$/.exec(topic.slice(list.head.length));
            if (m && list.fields.has(m[2])) return { list, n: Number(m[1]) };
        }
        return this.deps.has(topic) ? {} : null;
    }

    // Retained maps need not arrive in publication order. Read the marker first,
    // then counts, before accepting fields. Never expose a half-written batch.
    seed(live) {
        const marker = this.marker && this.read(this.marker);
        if (this.marker && marker !== 'complete') {
            if (marker === 'start') this.receive(this.marker, marker);
            return;
        }
        const data = new Map();
        Object.keys(live).forEach(path => {
            const hit = path !== this.marker && this.match(path);
            if (hit) data.set(path, live[path]);
        });
        this.commit(data);
    }

    // The dispatcher forwards only this subscription's subset of a snapshot.
    receiveBatch(data) {
        const before = this.revision;
        if (!this.marker) this.commit(data);
        else if (data.has(this.marker)) {
            const status = data.get(this.marker);
            data.delete(this.marker);
            if (status === 'complete') {
                this.pending = null;
                this.commit(data);
            } else if (status === 'start') {
                // A retained start can mix old and new records. Wait for a
                // complete snapshot or the next complete publication.
                this.receive(this.marker, status);
            }
        } else if (this.pending) {
            data.forEach((value, path) => this.receive(path, value));
        }
        return before !== this.revision;
    }

    validCount(value) {
        return (typeof value === 'string' || typeof value === 'number') && /^(0|[1-9]\d*)$/.test(String(value));
    }

    rejectBatch() {
        this.incomplete = true;
        this.revision++;
        return false;
    }

    commit(data) {
        if (this.marker) {
            let total = 0;
            for (const list of this.lists.values()) {
                const size = data.get(list.count);
                if (!list.count || !this.validCount(size)) return this.rejectBatch();
                total += Number(size);
                if (Number(size) > 100 || total > 200) {
                    list.warning = true;
                    return this.rejectBatch();
                }
                for (let n = 1; n <= Number(size); n++) {
                    for (const suffix of list.fields.keys()) if (!data.has(list.head + n + '-' + suffix)) return this.rejectBatch();
                }
            }
            for (const path of this.shared.keys()) if (!data.has(path)) return this.rejectBatch();
        }
        let changed = false;
        if (this.marker && (!this.completed || this.incomplete)) {
            this.incomplete = false;
            this.completed = true;
            this.revision++;
            changed = true;
        }
        // Release removed positions before assigning the same slots to a
        // different list, regardless of the order of the retained messages.
        const counts = Array.from(this.lists.values()).filter(l => l.count && data.has(l.count));
        counts.sort((a, b) => (Number(data.get(a.count)) - a.length) - (Number(data.get(b.count)) - b.length));
        counts.forEach(list => {
            changed = this.set(list.count, data.get(list.count), { list }) || changed;
        });
        data.forEach((value, path) => {
            const hit = this.match(path);
            if (hit && (!hit.list || hit.n)) changed = this.set(path, value, hit) || changed;
        });
        return changed;
    }

    // null means this is an unrelated ordinary binding.
    receive(path, value) {
        const hit = this.match(path);
        if (!hit) return null;
        if (path === this.marker) {
            if (value === 'start') {
                this.pending = new Map();
                this.revision++;
                return true;
            }
            if (value === 'complete' && this.pending) {
                const batch = this.pending;
                this.pending = null;
                this.commit(batch);
                this.revision++;
                return true;
            }
            return false;
        }
        if (this.marker) {
            if (this.pending && !(hit.n > 100)) this.pending.set(path, value);
            return false;
        }
        return this.set(path, value, hit);
    }

    set(path, value, hit) {
        const list = hit.list, n = hit.n;
        if (list) {
            const available = Math.min(100, 200 - this.positions + list.length);
            if (n > available) {
                if (list.warning) return false;
                list.warning = true;
                this.revision++;
                return true;
            }
            if (!n) {
                if (!this.validCount(value)) return false;
                list.explicit = true;
                const count = Math.min(available, Number(value));
                list.warning = Number(value) > available;
                for (let i = count + 1; i <= list.length; i++) {
                    list.fields.forEach((f, suffix) => this.values.delete(list.head + i + '-' + suffix));
                }
                if (list.length !== count) {
                    this.positions += count - list.length;
                    this.structural++;
                    this.revision++;
                    list.length = count;
                }
            } else if (n > list.length) {
                if (list.explicit) return false;
                this.positions += n - list.length;
                list.length = n;
                this.structural++;
            }
        }
        const prior = this.values.get(path);
        if (this.values.has(path) && (prior === value ||
            (Array.isArray(prior) && Array.isArray(value) && JSON.stringify(prior) === JSON.stringify(value)))) return false;
        this.values.set(path, value);
        this.revision++;
        return true;
    }

    field(list, n, suffix) {
        const path = list.head + n + '-' + suffix;
        const f = list.fields.get(suffix);
        const raw = this.values.get(path);
        let value = raw, failed = false;
        if (raw !== undefined && f.formula) {
            const result = FormulaEngine.evaluate(FormulaEngine.normalize(f.formula), raw, t => {
                const key = TopicRepeaters.resolve(t);
                return FormulaEngine.coerceValue(this.values.has(key) ? this.values.get(key) : this.read(key));
            }, { countdownContext: path });
            failed = result.failed;
            if (!failed) value = result.value;
        }
        return { path, raw, value, failed, input: f.input, formula: f.formula };
    }
}
