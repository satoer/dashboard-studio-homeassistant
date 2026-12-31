/**
 * SVG Gallery (Default / Community / My SVGs) & Share / Upload Dialog
 * Editor-only, lazy-loaded on demand.
 * Depends: SmartSvgWidget, SvgCommunityClient, DialogHost, BaseWidget, WidgetScriptLoader, Dashboard, CustomDialog.
 */
(function () {
    const GALLERY_HOST_ID = 'svg-gallery';
    const EXPORT_HOST_ID = 'svg-export';

    let _instanceCounter = 0;
    const _publishedSnapshots = Object.create(null);

    function cloneJson(obj) {
        if (obj === undefined) return undefined;
        try {
            return JSON.parse(JSON.stringify(obj));
        } catch (_e) {
            return obj;
        }
    }

    function buildPublishSnapshot(cleanMarkup, blueprint, metaOverride) {
        const baseBp = (typeof SmartSvgWidget !== 'undefined' && typeof SmartSvgWidget.normalizeBlueprint === 'function')
            ? SmartSvgWidget.normalizeBlueprint(cloneJson(blueprint) || {})
            : (cloneJson(blueprint) || {});
        if (!baseBp.meta || typeof baseBp.meta !== 'object') baseBp.meta = {};
        if (metaOverride) {
            baseBp.meta.name = String(metaOverride.name || '').trim();
            baseBp.meta.description = String(metaOverride.description || '').trim();
            baseBp.meta.categories = Array.isArray(metaOverride.categories) ? metaOverride.categories.slice() : [];
            baseBp.meta.tags = Array.isArray(metaOverride.tags) ? metaOverride.tags.slice() : [];
        } else {
            baseBp.meta.name = String(baseBp.meta.name || '').trim();
            baseBp.meta.description = String(baseBp.meta.description || '').trim();
            baseBp.meta.categories = Array.isArray(baseBp.meta.categories) ? baseBp.meta.categories.slice() : [];
            baseBp.meta.tags = Array.isArray(baseBp.meta.tags) ? baseBp.meta.tags.slice() : [];
        }
        delete baseBp.meta.library;
        const normMarkup = String(cleanMarkup || '').replace(/\r\n|\r/g, '\n').replace(/>\s+</g, '><').trim();
        return JSON.stringify([normMarkup, baseBp]);
    }

    function getMasterSettings() {
        return (typeof MASTER_SETTINGS !== 'undefined' && MASTER_SETTINGS) ? MASTER_SETTINGS : {};
    }

    function resolveThemeColor(val, fallback) {
        if (typeof BaseWidget !== 'undefined' && typeof BaseWidget.resolveCssColor === 'function') {
            const resolved = BaseWidget.resolveCssColor(val);
            if (resolved) return resolved;
        }
        return val || fallback || '#0f172a';
    }

    function resolveCanvasBackdropStyle() {
        const M = getMasterSettings();
        const tc = (M && M.themeColors) ? M.themeColors : {};
        const bgStart = resolveThemeColor(M.canvasBg || tc.background || '@background', '#102447');
        const bgEnd = resolveThemeColor(M.canvasBgEnd || tc.backgroundAccent || bgStart, bgStart);
        if (M.canvasBgType === 'gradient' || (M.canvasBgEnd && bgEnd !== bgStart)) {
            const angle = isFinite(Number(M.canvasBgAngle)) ? Number(M.canvasBgAngle) : 135;
            return 'linear-gradient(' + angle + 'deg, ' + bgStart + ', ' + bgEnd + ')';
        }
        return bgStart;
    }

    function applyPreviewContainerChrome(boxEl) {
        if (!boxEl) return;
        const M = getMasterSettings();
        if (typeof BaseWidget !== 'undefined' && typeof BaseWidget.applyContainerChromeToElement === 'function' && typeof Dashboard !== 'undefined' && typeof Dashboard.hexToRgba === 'function') {
            const chromeCfg = {
                bgVisible: M.bgVisible !== undefined ? M.bgVisible : true,
                bgColStart: M.bgColStart || '@surface',
                bgOpacityStart: M.bgOpacityStart !== undefined ? M.bgOpacityStart : 100,
                bgColEnd: M.bgColEnd || M.bgColStart || '@surface',
                bgOpacityEnd: M.bgOpacityEnd !== undefined ? M.bgOpacityEnd : 100,
                bgAngle: isFinite(Number(M.bgAngle)) ? Number(M.bgAngle) : 180,
                bgBlur: 0,
                borderColor: M.borderColor || '@border',
                borderOpacity: M.borderOpacity !== undefined ? M.borderOpacity : 100,
                borderWidth: isFinite(Number(M.borderWidth)) ? Math.min(2, Number(M.borderWidth)) : 1,
                cornerRadius: isFinite(Number(M.cornerRadius)) ? Math.min(16, Number(M.cornerRadius)) : 12,
                glowEnabled: false,
                innerGlowEnabled: false
            };
            BaseWidget.applyContainerChromeToElement(boxEl, chromeCfg);
            return;
        }
        const tc = (M && M.themeColors) ? M.themeColors : {};
        boxEl.style.background = resolveThemeColor(tc.surface || '@surface', '#0f2e52');
        boxEl.style.border = '1px solid ' + resolveThemeColor(tc.border || '@border', '#1e3a5f');
        boxEl.style.borderRadius = '12px';
    }

    function entryCategories(entry) {
        if (!entry || typeof entry !== 'object') return [];
        if (typeof SmartSvgWidget !== 'undefined' && typeof SmartSvgWidget.normalizeCategories === 'function') {
            return SmartSvgWidget.normalizeCategories(entry.categories, entry.category);
        }
        if (Array.isArray(entry.categories)) return entry.categories.slice();
        if (entry.category) return [String(entry.category)];
        return [];
    }

    function buildPreviewConfig(blueprint) {
        const M = getMasterSettings();
        const cfg = {
            svgTextFont: M.fontFamily || "'Inter', sans-serif",
            deactivated: false
        };
        if (blueprint && Array.isArray(blueprint.colors)) {
            for (let i = 0; i < blueprint.colors.length; i++) {
                const col = blueprint.colors[i];
                if (col && col.id) cfg['svgCol_' + col.id] = col.default;
            }
        }
        if (blueprint && Array.isArray(blueprint.inputs)) {
            for (let j = 0; j < blueprint.inputs.length; j++) {
                const inp = blueprint.inputs[j];
                if (inp && inp.id) cfg['svgIn_' + inp.id] = inp.default;
            }
        }
        return cfg;
    }

    function getAllKnownCategories(seedCategories) {
        const defaults = (typeof SmartSvgWidget !== 'undefined' && Array.isArray(SmartSvgWidget.DEFAULT_CATEGORIES))
            ? SmartSvgWidget.DEFAULT_CATEGORIES
            : [];
        if (typeof SmartSvgWidget !== 'undefined' && typeof SmartSvgWidget.normalizeCategories === 'function') {
            return SmartSvgWidget.normalizeCategories(defaults.concat(Array.isArray(seedCategories) ? seedCategories : []));
        }
        return defaults.slice();
    }

    function teardownSessionPreviews(session) {
        if (!session || !Array.isArray(session.previewContexts)) return;
        for (let i = 0; i < session.previewContexts.length; i++) {
            const ctx = session.previewContexts[i];
            if (!ctx || typeof SmartSvgWidget === 'undefined') continue;
            if (typeof SmartSvgWidget.disposeContext === 'function') {
                SmartSvgWidget.disposeContext(ctx);
            } else if (typeof SmartSvgWidget._stopAnimationLoop === 'function') {
                ctx.paused = true;
                SmartSvgWidget._stopAnimationLoop(ctx);
            }
        }
        session.previewContexts = [];
    }

    function mountSvgIntoHost(hostEl, svgText, session) {
        if (!hostEl || !svgText || typeof SmartSvgWidget === 'undefined') return null;
        _instanceCounter += 1;
        const prefix = 'ds-svggal-' + _instanceCounter + '-';
        const parsed = SmartSvgWidget.parseSvgBlueprint(svgText);
        const mounted = SmartSvgWidget.sanitizeAndNamespaceSvg(parsed.cleanSvgMarkup, prefix);
        hostEl.textContent = '';

        if (!mounted || !mounted.svgEl) {
            const empty = document.createElement('div');
            empty.className = 'svg-gallery-stage-empty';
            empty.textContent = 'Preview unavailable. Check the drawing in Raw SVG.';
            hostEl.appendChild(empty);
            return null;
        }

        mounted.svgEl.setAttribute('preserveAspectRatio', 'xMidYMid meet');
        mounted.svgEl.style.display = 'block';
        mounted.svgEl.style.width = '100%';
        mounted.svgEl.style.height = '100%';
        mounted.svgEl.style.maxWidth = '100%';
        mounted.svgEl.style.maxHeight = '100%';
        hostEl.appendChild(mounted.svgEl);

        const ctx = typeof SmartSvgWidget.createRuntimeContext === 'function'
            ? SmartSvgWidget.createRuntimeContext({
                instancePrefix: prefix,
                svgEl: mounted.svgEl,
                idMap: mounted.idMap,
                blueprint: parsed.blueprint,
                mode: 'gallery'
            })
            : {
                instancePrefix: prefix,
                svgEl: mounted.svgEl,
                idMap: mounted.idMap,
                blueprint: parsed.blueprint,
                mode: 'gallery',
                behaviorCache: {},
                themeCache: {},
                disposables: [],
                paused: false
            };
        const previewCfg = buildPreviewConfig(parsed.blueprint);
        SmartSvgWidget.syncThemeVarsOnHost(hostEl, previewCfg, parsed.blueprint, ctx.themeCache);
        SmartSvgWidget.applyRuntimeToDom(ctx, previewCfg, parsed.blueprint);

        if (Array.isArray(ctx.animTargets) && ctx.animTargets.length > 0) {
            ctx._hoverAnimTargets = ctx.animTargets.slice();
            SmartSvgWidget._stopAnimationLoop(ctx);
        } else {
            ctx._hoverAnimTargets = [];
        }

        if (session && Array.isArray(session.previewContexts)) {
            session.previewContexts.push(ctx);
        }
        return { ctx: ctx, blueprint: parsed.blueprint };
    }

    function downloadTextFile(filename, content, mime) {
        const blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        if (a.parentNode) a.parentNode.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function parseTagsInput(raw) {
        return String(raw || '')
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean)
            .slice(0, 15);
    }

    const SvgGallery = {
        _gallerySession: null,

        addSetupAction: function (session, actions) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'btn-tool ds-dialog-button';
            btn.textContent = 'Instructions';
            btn.dataset.editorTooltip = 'svgInstructions';
            btn.hidden = true;
            actions.appendChild(btn);
            session.refs.setupBtn = btn;
        },

        showSetupAction: function (session, svg) {
            const btn = session.refs.setupBtn;
            if (!btn) return;
            const bp = svg && SmartSvgWidget.parseSvgBlueprint(svg).blueprint;
            btn.hidden = !(bp && bp.setup && (bp.setup.code || bp.setup.instructions));
            btn.style.display = btn.hidden ? 'none' : '';
            btn.onclick = btn.hidden ? null : () => SmartSvgWidget.loadSetup().then(ui => ui.open(bp));
        },

        createCategoryPicker: function (selectedCategories, onChange) {
            const initial = (typeof SmartSvgWidget !== 'undefined' && typeof SmartSvgWidget.normalizeCategories === 'function')
                ? SmartSvgWidget.normalizeCategories(selectedCategories)
                : (Array.isArray(selectedCategories) ? selectedCategories.slice() : []);

            const selectedSet = new Set(initial.map((c) => c.toLowerCase()));
            const allCats = getAllKnownCategories(initial);

            const wrap = document.createElement('div');
            wrap.className = 'svg-cat-picker';

            const currentList = () => allCats.filter((cat) => selectedSet.has(cat.toLowerCase()));
            const updateLimit = () => {
                for (const chip of wrap.children) chip.disabled = selectedSet.size >= 3 && !chip.classList.contains('is-selected');
            };

            allCats.forEach((cat) => {
                const chip = document.createElement('button');
                chip.type = 'button';
                chip.className = 'svg-cat-chip';
                const active = selectedSet.has(cat.toLowerCase());
                if (active) chip.classList.add('is-selected');
                chip.setAttribute('aria-pressed', active ? 'true' : 'false');

                const ico = document.createElement('i');
                ico.className = 'ph-bold ph-check svg-cat-chip-check';
                ico.setAttribute('aria-hidden', 'true');

                const lbl = document.createElement('span');
                lbl.textContent = cat;

                chip.appendChild(ico);
                chip.appendChild(lbl);

                chip.addEventListener('click', () => {
                    const key = cat.toLowerCase();
                    const nextActive = !selectedSet.has(key);
                    if (nextActive) selectedSet.add(key);
                    else selectedSet.delete(key);
                    chip.classList.toggle('is-selected', nextActive);
                    chip.setAttribute('aria-pressed', nextActive ? 'true' : 'false');
                    updateLimit();
                    if (typeof onChange === 'function') onChange(currentList());
                });

                wrap.appendChild(chip);
            });
            updateLimit();

            return {
                el: wrap,
                getSelected: currentList
            };
        },

        mount: function (host, options) {
            const opts = Object.assign({}, options || {}, { embedHost: host });
            return this.open(opts);
        },

        open: async function (options) {
            options = options || {};
            const embedded = !!(options.embedHost);
            if (!embedded && (typeof DialogHost === 'undefined' || typeof DialogHost.openFloating !== 'function')) {
                if (typeof CustomDialog !== 'undefined' && CustomDialog.alert) {
                    await CustomDialog.alert('The gallery dialog did not load. Save your work and reload Dashboard Studio to load the editor tools.', 'SmartSVG Gallery');
                }
                return;
            }

            if (typeof WidgetScriptLoader !== 'undefined' && typeof WidgetScriptLoader.ensurePurify === 'function') {
                try {
                    await WidgetScriptLoader.ensurePurify();
                } catch (_e) { /* fallback sanitizer remains active */ }
            }

            if (this._gallerySession) {
                teardownSessionPreviews(this._gallerySession);
            }

            const session = {
                options: options,
                activeSource: options.initialTab || 'default',
                sourceData: {
                    default: [],
                    community: [],
                    mine: []
                },
                communityCapabilities: { uploadsEnabled: true, moderationRequired: false, creatorDelete: false },
                communityOffline: false,
                communityError: '',
                onlineStatusById: Object.create(null),
                entries: [],
                svgById: Object.create(null),
                activeCategory: 'All',
                searchQuery: '',
                sortMode: 'updated',
                selectedId: options.selectedId ? String(options.selectedId) : '',
                previewContexts: [],
                renderToken: 0,
                closed: false,
                refs: {}
            };
            this._gallerySession = session;

            const self = this;
            session.embedded = !!(options.embedHost);
            if (options.embedHost) {
                const body = document.createElement('div');
                const footer = document.createElement('div');
                options.embedHost.replaceChildren(body, footer);
                this._buildGalleryBody(body, session);
                this._buildGalleryFooter(footer, session);
                session.destroy = function () {
                    session.closed = true;
                    teardownSessionPreviews(session);
                    if (self._gallerySession === session) self._gallerySession = null;
                    options.embedHost.replaceChildren();
                };
                await this._loadAllGalleries(session);
                return session;
            }
            DialogHost.openFloating({
                id: GALLERY_HOST_ID,
                title: 'SmartSVG Gallery',
                icon: 'ph-squares-four',
                className: 'svg-gallery-dialog',
                defaultSize: {
                    w: Math.min(1360, window.innerWidth * 0.94),
                    h: Math.min(760, window.innerHeight * 0.86)
                },
                minSize: { w: 620, h: 440 },
                buildBody: function (body) {
                    self._buildGalleryBody(body, session);
                },
                buildFooter: function (footer) {
                    self._buildGalleryFooter(footer, session);
                },
                onClose: function () {
                    session.closed = true;
                    teardownSessionPreviews(session);
                    if (self._gallerySession === session) {
                        self._gallerySession = null;
                    }
                    return true;
                }
            });

            await this._loadAllGalleries(session);
        },

        _buildGalleryBody: function (body, session) {
            const root = document.createElement('div');
            root.className = 'svg-gallery-root';

            // 3-Tier Gallery Switcher
            const sourceBar = document.createElement('div');
            sourceBar.className = 'svg-gallery-source-bar';

            const sourceTabs = document.createElement('div');
            sourceTabs.className = 'svg-gallery-source-tabs';
            sourceTabs.setAttribute('role', 'tablist');

            const tabDefs = [
                { key: 'default', label: 'Default', icon: 'ph-squares-four' },
                { key: 'community', label: 'Community', icon: 'ph-globe-hemisphere-west' },
                { key: 'mine', label: 'My SmartSVGs', icon: 'ph-folder-user' }
            ];
            session.refs.sourceBtns = {};
            session.refs.sourceCounts = {};

            tabDefs.forEach((td) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'svg-gallery-source-tab';
                btn.setAttribute('role', 'tab');
                btn.setAttribute('data-source', td.key);

                const ico = document.createElement('i');
                ico.className = 'ph-bold ' + td.icon;
                const lbl = document.createElement('span');
                lbl.textContent = td.label;
                const cnt = document.createElement('span');
                cnt.className = 'svg-gallery-source-count';
                cnt.textContent = '0';

                btn.appendChild(ico);
                btn.appendChild(lbl);
                btn.appendChild(cnt);
                btn.addEventListener('click', () => {
                    if (session.activeSource === td.key) return;
                    session.activeSource = td.key;
                    session.activeCategory = 'All';
                    session.selectedId = '';
                    void this._activateSourceTab(session);
                });

                sourceTabs.appendChild(btn);
                session.refs.sourceBtns[td.key] = btn;
                session.refs.sourceCounts[td.key] = cnt;
            });

            const sourceActions = document.createElement('div');
            sourceActions.className = 'svg-gallery-source-actions';

            const sortSelect = document.createElement('select');
            sortSelect.className = 'control-input svg-gallery-sort';
            sortSelect.setAttribute('aria-label', 'Sort community SmartSVGs');
            [
                { value: 'updated', label: 'Recently Updated' },
                { value: 'newest', label: 'Newest' },
                { value: 'popular', label: 'Most Used' },
                { value: 'name', label: 'Name (A-Z)' }
            ].forEach((opt) => {
                const o = document.createElement('option');
                o.value = opt.value;
                o.textContent = opt.label;
                sortSelect.appendChild(o);
            });
            if (window.SvgCommunityClient) {
                window.SvgCommunityClient.bindCommunitySort(sortSelect, session, () => this._renderGalleryGrid(session));
            } else {
                sortSelect.addEventListener('change', () => {
                    session.sortMode = sortSelect.value || 'updated';
                    this._renderGalleryGrid(session);
                });
            }

            const refreshBtn = document.createElement('button');
            refreshBtn.type = 'button';
            refreshBtn.className = 'btn-tool svg-gallery-action-btn';
            refreshBtn.title = 'Refresh SmartSVG Community';
            refreshBtn.innerHTML = '<i class="ph-bold ph-arrows-clockwise"></i>';
            refreshBtn.addEventListener('click', () => {
                void this._refreshCommunity(session, true);
            });

            const restoreBtn = document.createElement('button');
            restoreBtn.type = 'button';
            restoreBtn.className = 'btn-tool svg-gallery-action-btn';
            restoreBtn.setAttribute('data-editor-tooltip', 'smartsvg.restoreCreations');
            restoreBtn.innerHTML = '<i class="ph-bold ph-cloud-arrow-down"></i><span>Restore Online</span>';
            restoreBtn.addEventListener('click', () => {
                void this._restoreMyCreationsFromGallery(session);
            });

            sourceActions.appendChild(sortSelect);
            sourceActions.appendChild(refreshBtn);
            sourceActions.appendChild(restoreBtn);
            sourceBar.appendChild(sourceTabs);
            sourceBar.appendChild(sourceActions);

            const toolbar = document.createElement('div');
            toolbar.className = 'svg-gallery-toolbar';

            const searchWrap = document.createElement('div');
            searchWrap.className = 'svg-gallery-search-wrap';

            const searchIcon = document.createElement('i');
            searchIcon.className = 'ph-bold ph-magnifying-glass svg-gallery-search-icon';
            searchIcon.setAttribute('aria-hidden', 'true');

            const searchInp = document.createElement('input');
            searchInp.type = 'search';
            searchInp.className = 'control-input svg-gallery-search';
            searchInp.placeholder = 'Search SmartSVGs by name, category, author, or tag...';
            searchInp.setAttribute('aria-label', 'Search SmartSVGs');
            searchInp.autocomplete = 'off';
            searchInp.spellcheck = false;

            const clearBtn = document.createElement('button');
            clearBtn.type = 'button';
            clearBtn.className = 'svg-gallery-search-clear';
            clearBtn.setAttribute('aria-label', 'Clear search');
            clearBtn.hidden = true;
            clearBtn.innerHTML = '<i class="ph-bold ph-x"></i>';

            searchWrap.appendChild(searchIcon);
            searchWrap.appendChild(searchInp);
            searchWrap.appendChild(clearBtn);

            const countEl = document.createElement('span');
            countEl.className = 'svg-gallery-count';
            countEl.textContent = 'Loading...';

            toolbar.appendChild(searchWrap);
            toolbar.appendChild(countEl);

            const noticeBar = document.createElement('div');
            noticeBar.className = 'svg-gallery-notice';
            noticeBar.hidden = true;

            const catBar = document.createElement('div');
            catBar.className = 'svg-gallery-categories';
            catBar.setAttribute('role', 'tablist');
            catBar.setAttribute('aria-label', 'SVG Categories');

            const scroll = document.createElement('div');
            scroll.className = 'svg-gallery-scroll';

            const status = document.createElement('div');
            status.className = 'svg-gallery-status';
            status.textContent = 'Loading SmartSVG Library...';
            scroll.appendChild(status);

            root.appendChild(sourceBar);
            root.appendChild(toolbar);
            root.appendChild(noticeBar);
            root.appendChild(catBar);
            root.appendChild(scroll);
            body.appendChild(root);

            session.refs.sortSelect = sortSelect;
            session.refs.refreshBtn = refreshBtn;
            session.refs.restoreBtn = restoreBtn;
            session.refs.searchInp = searchInp;
            session.refs.clearBtn = clearBtn;
            session.refs.countEl = countEl;
            session.refs.noticeBar = noticeBar;
            session.refs.catBar = catBar;
            session.refs.scroll = scroll;

            const syncSearch = () => {
                session.searchQuery = String(searchInp.value || '').trim().toLowerCase();
                clearBtn.hidden = session.searchQuery.length === 0;
                this._renderGalleryGrid(session);
            };
            searchInp.addEventListener('input', syncSearch);
            clearBtn.addEventListener('click', () => {
                searchInp.value = '';
                syncSearch();
                searchInp.focus();
            });
        },

        _buildGalleryFooter: function (footer, session) {
            footer.classList.add('svg-gallery-footer');

            const info = document.createElement('div');
            info.className = 'svg-gallery-footer-info';

            const infoTitle = document.createElement('div');
            infoTitle.className = 'svg-gallery-footer-title';
            infoTitle.textContent = 'Select a SmartSVG to preview details, or double-click to apply.';

            const infoDesc = document.createElement('div');
            infoDesc.className = 'svg-gallery-footer-desc';

            info.appendChild(infoTitle);
            info.appendChild(infoDesc);

            const actions = document.createElement('div');
            actions.className = 'svg-gallery-footer-actions';
            this.addSetupAction(session, actions);

            const cancelBtn = document.createElement('button');
            cancelBtn.type = 'button';
            cancelBtn.className = 'btn-tool ds-dialog-button';
            cancelBtn.textContent = 'Cancel';
            cancelBtn.hidden = !!session.embedded;
            cancelBtn.addEventListener('click', () => {
                if (!session.embedded) void DialogHost.requestClose(GALLERY_HOST_ID);
            });

            const applyBtn = document.createElement('button');
            applyBtn.type = 'button';
            applyBtn.className = 'btn-tool ds-dialog-button primary';
            applyBtn.textContent = 'Apply SmartSVG';
            applyBtn.disabled = true;
            applyBtn.addEventListener('click', () => {
                void this._applySelectedFromGallery(session);
            });

            actions.appendChild(cancelBtn);
            if (!session.options.openOnSelect) actions.appendChild(applyBtn);

            footer.appendChild(info);
            footer.appendChild(actions);

            session.refs.infoTitle = infoTitle;
            session.refs.infoDesc = infoDesc;
            session.refs.applyBtn = applyBtn;
        },

        _syncSourceTabsUi: function (session) {
            if (!session || !session.refs || !session.refs.sourceBtns) return;
            ['default', 'community', 'mine'].forEach((k) => {
                const btn = session.refs.sourceBtns[k];
                const cnt = session.refs.sourceCounts[k];
                const isActive = session.activeSource === k;
                if (btn) {
                    btn.classList.toggle('is-active', isActive);
                    btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
                }
                if (cnt) {
                    cnt.textContent = String((session.sourceData[k] || []).length);
                }
            });
            if (session.refs.sortSelect) session.refs.sortSelect.hidden = session.activeSource !== 'community';
            if (session.refs.refreshBtn) session.refs.refreshBtn.hidden = session.activeSource !== 'community';
            if (session.refs.restoreBtn) session.refs.restoreBtn.hidden = session.activeSource !== 'mine';

            if (session.refs.noticeBar) {
                if (session.activeSource === 'community' && session.communityOffline) {
                    session.refs.noticeBar.hidden = false;
                    session.refs.noticeBar.textContent = 'SmartSVG Community is currently unreachable (' + (session.communityError || 'offline') + '). Default and My SmartSVGs galleries remain available.';
                } else {
                    session.refs.noticeBar.hidden = true;
                    session.refs.noticeBar.textContent = '';
                }
            }
        },

        _loadAllGalleries: async function (session) {
            // Render Default presets immediately without blocking on remote network timeouts
            if (typeof SmartSvgWidget !== 'undefined' && typeof SmartSvgWidget.loadPresetManifest === 'function') {
                const list = await SmartSvgWidget.loadPresetManifest();
                if (session.closed) return;
                session.sourceData.default = (Array.isArray(list) ? list : []).map((it) => Object.assign({}, it, { source: 'default' }));
            }

            if (session.activeSource === 'default') {
                await this._activateSourceTab(session);
                if (session.refs.searchInp) session.refs.searchInp.focus();
            }

            if (typeof window.SvgCommunityClient !== 'undefined') {
                const commJob = window.SvgCommunityClient.fetchManifest(false).then((res) => {
                    if (session.closed) return;
                    session.sourceData.community = (res && Array.isArray(res.items)) ? res.items : [];
                    session.communityCapabilities = (res && res.capabilities) ? res.capabilities : session.communityCapabilities;
                    session.communityOffline = !!(res && res.offline);
                    session.communityError = (res && res.error) ? res.error : '';
                    this._syncSourceTabsUi(session);
                    if (session.activeSource === 'community') {
                        void this._activateSourceTab(session);
                    }
                });
                const mineJob = this._reloadMySvgsData(session).then(() => {
                    if (session.closed) return;
                    this._syncSourceTabsUi(session);
                    if (session.activeSource === 'mine') {
                        void this._activateSourceTab(session);
                    }
                });
                if (session.activeSource !== 'default') {
                    await Promise.all([commJob, mineJob]);
                }
            } else if (session.activeSource !== 'default') {
                await this._activateSourceTab(session);
            }
        },

        _reloadMySvgsData: async function (session) {
            if (typeof window.SvgCommunityClient === 'undefined') {
                session.sourceData.mine = [];
                return;
            }
            const list = await window.SvgCommunityClient.listLocalSvgs();
            session.sourceData.mine = (Array.isArray(list) ? list : []).map((it) => Object.assign({}, it, { source: 'mine' }));
            try {
                const profile = await window.SvgCommunityClient.loadProfile();
                if (profile && profile.hasCreatorKey) {
                    const online = await window.SvgCommunityClient.fetchMyOnlineWidgets(false, profile);
                    const map = Object.create(null);
                    online.forEach((o) => { if (o && o.id) map[o.id] = o; });
                    session.onlineStatusById = map;
                }
            } catch (_e) { /* offline or unconfigured */ }
        },

        _refreshCommunity: async function (session, force) {
            if (typeof window.SvgCommunityClient === 'undefined') return;
            if (session.refs.refreshBtn) session.refs.refreshBtn.disabled = true;
            try {
                const res = await window.SvgCommunityClient.fetchManifest(!!force);
                if (session.closed) return;
                session.sourceData.community = (res && Array.isArray(res.items)) ? res.items : [];
                session.communityCapabilities = (res && res.capabilities) ? res.capabilities : session.communityCapabilities;
                session.communityOffline = !!(res && res.offline);
                session.communityError = (res && res.error) ? res.error : '';
                await this._activateSourceTab(session);
            } finally {
                if (session.refs.refreshBtn) session.refs.refreshBtn.disabled = false;
            }
        },

        _restoreMyCreationsFromGallery: async function (session) {
            if (typeof window.SvgCommunityClient === 'undefined') return;
            const profile = await window.SvgCommunityClient.loadProfile();
            if (!profile || !profile.hasCreatorKey) {
                if (typeof CustomDialog !== 'undefined' && CustomDialog.alert) {
                    await CustomDialog.alert('Enter your Creator Key in About & Dashboard Statistics -> User Info first to restore your shared creations.', 'Creator Key Required');
                }
                return;
            }
            if (session.refs.restoreBtn) session.refs.restoreBtn.disabled = true;
            try {
                const summary = await window.SvgCommunityClient.restoreFromOnline(profile);
                await this._reloadMySvgsData(session);
                await this._activateSourceTab(session);
                if (typeof CustomDialog !== 'undefined' && CustomDialog.alert) {
                    await CustomDialog.alert(
                        'Found ' + summary.total + ' shared creation(s). Restored ' + summary.restored + ' new, updated ' + summary.updated + ', skipped ' + summary.skipped + ' already up to date.',
                        'Restore Complete'
                    );
                }
            } catch (err) {
                if (typeof CustomDialog !== 'undefined' && CustomDialog.alert) {
                    await CustomDialog.alert('Restore could not finish. Check your original creator profile and connection. ' + (err && err.message ? err.message : String(err)), 'Restore Failed');
                }
            } finally {
                if (session.refs.restoreBtn) session.refs.restoreBtn.disabled = false;
            }
        },

        _activateSourceTab: async function (session) {
            if (session.closed) return;
            session.entries = (session.sourceData[session.activeSource] || []).slice();
            this._syncSourceTabsUi(session);

            // Load SVG markup for entries in active tab
            const token = ++session.renderToken;
            if (session.activeSource === 'default') {
                const jobs = session.entries.map((entry) => {
                    const key = 'default:' + entry.id;
                    if (session.svgById[key]) return Promise.resolve();
                    return SmartSvgWidget.fetchPresetSvg(entry.file)
                        .then((svgText) => { session.svgById[key] = svgText || ''; })
                        .catch(() => { session.svgById[key] = ''; });
                });
                await Promise.all(jobs);
            } else if (session.activeSource === 'mine' && typeof window.SvgCommunityClient !== 'undefined') {
                const jobs = session.entries.map((entry) => {
                    const key = 'mine:' + entry.id;
                    if (session.svgById[key]) return Promise.resolve();
                    return window.SvgCommunityClient.loadLocalSvg(entry.id)
                        .then((rec) => {
                            session.svgById[key] = (rec && rec.svgCode) ? rec.svgCode : '';
                            if (rec && rec.description) entry.description = rec.description;
                            if (rec && rec.author) entry.author = rec.author;
                        })
                        .catch(() => { session.svgById[key] = ''; });
                });
                await Promise.all(jobs);
            } else if (session.activeSource === 'community' && typeof window.SvgCommunityClient !== 'undefined') {
                // Render cards immediately and hydrate community SVG previews asynchronously
                this._renderCategoryPills(session);
                this._renderGalleryGrid(session);
                this._syncGalleryFooterSelection(session);
                return;
            }

            if (session.closed || token !== session.renderToken) return;
            this._renderCategoryPills(session);
            this._renderGalleryGrid(session);
            this._syncGalleryFooterSelection(session);
        },

        _computeCategoryCounts: function (session) {
            const counts = Object.create(null);
            for (let i = 0; i < session.entries.length; i++) {
                const cats = entryCategories(session.entries[i]);
                for (let j = 0; j < cats.length; j++) {
                    const c = cats[j];
                    counts[c] = (counts[c] || 0) + 1;
                }
            }
            return counts;
        },

        _renderCategoryPills: function (session) {
            const catBar = session.refs.catBar;
            if (!catBar) return;
            catBar.innerHTML = '';

            const counts = this._computeCategoryCounts(session);
            const catNames = Object.keys(counts).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
            const pills = [{ name: 'All', count: session.entries.length }];
            catNames.forEach((c) => {
                pills.push({ name: c, count: counts[c] });
            });

            if (session.activeCategory !== 'All' && !counts[session.activeCategory]) {
                session.activeCategory = 'All';
            }

            pills.forEach((pillInfo) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'svg-gallery-cat-pill';
                btn.setAttribute('role', 'tab');
                const isActive = session.activeCategory === pillInfo.name;
                btn.classList.toggle('is-active', isActive);
                btn.setAttribute('aria-selected', isActive ? 'true' : 'false');

                const labelSpan = document.createElement('span');
                labelSpan.textContent = pillInfo.name;
                const countSpan = document.createElement('span');
                countSpan.className = 'svg-gallery-cat-count';
                countSpan.textContent = String(pillInfo.count);

                btn.appendChild(labelSpan);
                btn.appendChild(countSpan);

                btn.addEventListener('click', () => {
                    if (session.activeCategory === pillInfo.name) return;
                    session.activeCategory = pillInfo.name;
                    this._renderCategoryPills(session);
                    this._renderGalleryGrid(session);
                });

                catBar.appendChild(btn);
            });
        },

        _getFilteredEntries: function (session) {
            const q = session.searchQuery;
            const activeCat = session.activeCategory;
            const filtered = session.entries.filter((entry) => {
                const cats = entryCategories(entry);
                if (activeCat !== 'All' && cats.indexOf(activeCat) === -1) {
                    return false;
                }
                if (!q) return true;
                const haystack = [
                    entry.name || '',
                    entry.id || '',
                    entry.author || '',
                    entry.description || '',
                    cats.join(' '),
                    Array.isArray(entry.tags) ? entry.tags.join(' ') : ''
                ].join(' ').toLowerCase();
                return haystack.indexOf(q) !== -1;
            });

            if (session.activeSource === 'community') {
                const mode = session.sortMode || 'updated';
                filtered.sort((a, b) => {
                    if (mode === 'name') return String(a.name || '').localeCompare(String(b.name || ''));
                    if (mode === 'popular') return (b.downloads || 0) - (a.downloads || 0);
                    if (mode === 'newest') return String(b.createdAt || b.updatedAt || '').localeCompare(String(a.createdAt || a.updatedAt || ''));
                    return String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''));
                });
            }
            return filtered;
        },

        _renderGalleryGrid: function (session) {
            const scroll = session.refs.scroll;
            if (!scroll || session.closed) return;

            teardownSessionPreviews(session);
            session.renderToken += 1;
            const myToken = session.renderToken;
            scroll.innerHTML = '';

            const filtered = this._getFilteredEntries(session);
            if (session.refs.countEl) {
                const total = session.entries.length;
                if (filtered.length === total) {
                    session.refs.countEl.textContent = total + (total === 1 ? ' SVG' : ' SVGs');
                } else {
                    session.refs.countEl.textContent = filtered.length + ' of ' + total + ' SVGs';
                }
            }

            if (filtered.length === 0) {
                const empty = document.createElement('div');
                empty.className = 'svg-gallery-status';
                if (session.activeSource === 'mine' && session.entries.length === 0) {
                    empty.textContent = 'No personal SmartSVGs saved yet. Use Share / Export in SmartSVG Studio to save to My SmartSVGs or click Restore Online.';
                } else if (session.activeSource === 'community' && session.entries.length === 0) {
                    empty.textContent = session.communityOffline
                        ? 'SmartSVG Community is offline.'
                        : 'No community SmartSVGs published yet. Be the first to share one!';
                } else {
                    empty.textContent = session.entries.length === 0
                        ? 'No SmartSVG Library entries found.'
                        : 'No SmartSVGs match the selected category or search filter.';
                }
                scroll.appendChild(empty);
                this._syncGalleryFooterSelection(session);
                return;
            }

            const grid = document.createElement('div');
            grid.className = 'svg-gallery-grid';
            grid.setAttribute('role', 'listbox');
            grid.setAttribute('aria-label', 'SmartSVG Library Previews');
            scroll.appendChild(grid);

            const canvasBackdrop = resolveCanvasBackdropStyle();
            const self = this;

            filtered.forEach((entry) => {
                const cats = entryCategories(entry);
                const card = document.createElement('button');
                card.type = 'button';
                card.className = 'svg-gallery-card';
                card.setAttribute('data-svg-id', entry.id);
                card.setAttribute('role', 'option');
                const isSelected = session.selectedId === entry.id;
                card.classList.toggle('is-selected', isSelected);
                card.setAttribute('aria-selected', isSelected ? 'true' : 'false');
                if (entry.description) card.title = entry.description;

                const stage = document.createElement('span');
                stage.className = 'svg-gallery-stage';
                stage.style.background = canvasBackdrop;

                // Source / Version / Status badge on stage
                const badgeText = this._resolveCardBadge(session, entry);
                if (badgeText) {
                    const badge = document.createElement('span');
                    badge.className = 'svg-gallery-stage-badge ' + badgeText.cls;
                    badge.textContent = badgeText.text;
                    stage.appendChild(badge);
                }

                // Local delete button on My SVGs cards
                if (session.activeSource === 'mine') {
                    const delBtn = document.createElement('span');
                    delBtn.className = 'svg-gallery-card-del';
                    delBtn.title = 'Remove from My SmartSVGs';
                    delBtn.setAttribute('role', 'button');
                    delBtn.setAttribute('aria-label', 'Remove from My SmartSVGs');
                    delBtn.innerHTML = '<i class="ph-bold ph-trash"></i>';
                    delBtn.addEventListener('click', (ev) => {
                        ev.stopPropagation();
                        ev.preventDefault();
                        void self._deleteLocalCard(session, entry);
                    });
                    stage.appendChild(delBtn);
                }

                const widgetBox = document.createElement('span');
                widgetBox.className = 'svg-gallery-widget-box';
                applyPreviewContainerChrome(widgetBox);

                const previewHost = document.createElement('span');
                previewHost.className = 'svg-gallery-preview-host';
                widgetBox.appendChild(previewHost);
                stage.appendChild(widgetBox);

                const nameEl = document.createElement('span');
                nameEl.className = 'svg-gallery-name';
                nameEl.textContent = entry.name || entry.id;

                card.appendChild(stage);
                card.appendChild(nameEl);

                if (session.activeSource === 'community' && entry.author) {
                    const metaEl = document.createElement('span');
                    metaEl.className = 'svg-gallery-card-author';
                    metaEl.textContent = 'by ' + entry.author;
                    card.appendChild(metaEl);
                }

                if (cats.length > 0) {
                    const catLine = document.createElement('span');
                    catLine.className = 'svg-gallery-card-cats';
                    cats.forEach((cat) => {
                        const pill = document.createElement('span');
                        pill.className = 'svg-gallery-card-cat';
                        pill.textContent = cat;
                        catLine.appendChild(pill);
                    });
                    card.appendChild(catLine);
                }

                grid.appendChild(card);

                const cacheKey = session.activeSource + ':' + entry.id;
                const attachMounted = (svgText) => {
                    if (session.closed || myToken !== session.renderToken) return;
                    const mountedInfo = mountSvgIntoHost(previewHost, svgText, session);
                    if (mountedInfo && mountedInfo.ctx && mountedInfo.ctx._hoverAnimTargets.length > 0) {
                        const ctx = mountedInfo.ctx;
                        card.addEventListener('mouseenter', () => {
                            if (!session.closed && ctx._hoverAnimTargets.length > 0) {
                                ctx.paused = false;
                                SmartSvgWidget._syncAnimationLoop(ctx, ctx._hoverAnimTargets);
                            }
                        });
                        card.addEventListener('mouseleave', () => {
                            ctx.paused = true;
                            SmartSvgWidget._stopAnimationLoop(ctx);
                        });
                    }
                };

                if (session.svgById[cacheKey]) {
                    attachMounted(session.svgById[cacheKey]);
                } else if (session.activeSource === 'community' && typeof window.SvgCommunityClient !== 'undefined') {
                    previewHost.textContent = '...';
                    window.SvgCommunityClient.fetchCommunitySvg(entry.id, false)
                        .then((data) => {
                            session.svgById[cacheKey] = (data && data.svg) ? data.svg : '';
                            if (!session.closed && cacheKey === session.activeSource + ':' + session.selectedId) this._syncGalleryFooterSelection(session);
                            attachMounted(session.svgById[cacheKey]);
                        })
                        .catch(() => {
                            previewHost.textContent = '';
                        });
                }

                card.addEventListener('click', () => {
                    session.selectedId = entry.id;
                    self._paintGallerySelection(session);
                    self._syncGalleryFooterSelection(session);
                    if (session.options.openOnSelect) void self._applySelectedFromGallery(session);
                });
                card.addEventListener('dblclick', () => {
                    if (session.options.openOnSelect) return;
                    session.selectedId = entry.id;
                    self._paintGallerySelection(session);
                    self._syncGalleryFooterSelection(session);
                    void self._applySelectedFromGallery(session);
                });
            });

            this._syncGalleryFooterSelection(session);
        },

        _resolveCardBadge: function (session, entry) {
            if (session.activeSource === 'community') {
                return { text: 'v' + (entry.version || 1), cls: 'is-community' };
            }
            if (session.activeSource === 'mine') {
                const lib = entry.library;
                if (!lib || !lib.id) return { text: 'Local', cls: 'is-local' };
                const remote = session.onlineStatusById[lib.id];
                if (remote) {
                    if (remote.status === 'pending' || remote.hasPendingRevision) {
                        return { text: 'Pending', cls: 'is-pending' };
                    }
                    if (remote.status === 'rejected') {
                        return { text: 'Rejected', cls: 'is-rejected' };
                    }
                    if (remote.status === 'published') {
                        return { text: 'Published v' + (remote.version || lib.version || 1), cls: 'is-published' };
                    }
                }
                return { text: 'Shared v' + (lib.version || 1), cls: 'is-published' };
            }
            return null;
        },

        _deleteLocalCard: async function (session, entry) {
            if (!entry || typeof window.SvgCommunityClient === 'undefined') return;
            if (typeof CustomDialog !== 'undefined' && typeof CustomDialog.confirm === 'function') {
                const ok = await CustomDialog.confirm('Remove "' + (entry.name || entry.id) + '" from My SmartSVGs?', 'Remove Personal SmartSVG');
                if (!ok) return;
            }
            await window.SvgCommunityClient.deleteLocalSvg(entry.id);
            delete session.svgById['mine:' + entry.id];
            if (session.selectedId === entry.id) session.selectedId = '';
            await this._reloadMySvgsData(session);
            await this._activateSourceTab(session);
        },

        _paintGallerySelection: function (session) {
            if (!session || !session.refs.scroll) return;
            const cards = session.refs.scroll.querySelectorAll('[data-svg-id]');
            for (let i = 0; i < cards.length; i++) {
                const selected = cards[i].getAttribute('data-svg-id') === session.selectedId;
                cards[i].classList.toggle('is-selected', selected);
                cards[i].setAttribute('aria-selected', selected ? 'true' : 'false');
            }
        },

        _findEntryById: function (session, id) {
            if (!session || !id) return null;
            for (let i = 0; i < session.entries.length; i++) {
                if (session.entries[i].id === id) return session.entries[i];
            }
            return null;
        },

        _syncGalleryFooterSelection: function (session) {
            if (!session || !session.refs) return;
            const entry = this._findEntryById(session, session.selectedId);
            if (session.refs.applyBtn) {
                session.refs.applyBtn.disabled = !entry;
            }
            if (!session.refs.infoTitle || !session.refs.infoDesc) return;
            this.showSetupAction(session, entry && session.svgById[session.activeSource + ':' + entry.id]);
            if (!entry) {
                session.refs.infoTitle.textContent = session.options.openOnSelect ? '' : 'Select a SmartSVG to preview details, or double-click to apply.';
                session.refs.infoDesc.textContent = '';
                return;
            }
            const cats = entryCategories(entry);
            const authorPart = entry.author ? (' - by ' + entry.author) : '';
            const verPart = entry.version ? (' (v' + entry.version + ')') : '';
            session.refs.infoTitle.textContent = entry.name + verPart + authorPart + (cats.length ? ' [' + cats.join(', ') + ']' : '');
            session.refs.infoDesc.textContent = entry.description || '';
        },

        _applySelectedFromGallery: async function (session) {
            const entry = this._findEntryById(session, session.selectedId);
            if (!entry) return;
            const cacheKey = session.activeSource + ':' + entry.id;
            let svgText = session.svgById[cacheKey] || '';
            if (!svgText) {
                if (session.activeSource === 'default') {
                    svgText = await SmartSvgWidget.fetchPresetSvg(entry.file);
                } else if (session.activeSource === 'community' && typeof window.SvgCommunityClient !== 'undefined') {
                    const data = await window.SvgCommunityClient.fetchCommunitySvg(entry.id, true);
                    svgText = data && data.svg ? data.svg : '';
                } else if (session.activeSource === 'mine' && typeof window.SvgCommunityClient !== 'undefined') {
                    const rec = await window.SvgCommunityClient.loadLocalSvg(entry.id);
                    svgText = rec && rec.svgCode ? rec.svgCode : '';
                }
            } else if (session.activeSource === 'community' && typeof window.SvgCommunityClient !== 'undefined') {
                void window.SvgCommunityClient.fetchCommunitySvg(entry.id, true).catch(() => {});
            }

            if (session.options.openOnSelect && cacheKey !== session.activeSource + ':' + session.selectedId) return;
            if (typeof session.options.onSelect === 'function') {
                if (await session.options.onSelect(entry, svgText) === false) return;
            } else if (session.options.widget && svgText) {
                const applied = await SmartSvgWidget.applySvgToWidget(session.options.widget, svgText, {
                    presetId: session.activeSource === 'default' ? entry.id : '',
                    preserveBindings: false
                });
                if (applied === false) return;
            }
            if (!session.embedded && typeof DialogHost !== 'undefined') {
                DialogHost.close(GALLERY_HOST_ID);
            }
        },

        mountExport: function (host, options) {
            if (host && !options && host.embedHost) return this.openExportDialog(host);
            const opts = Object.assign({}, options || {}, { embedHost: host });
            return this.openExportDialog(opts);
        },

        openExportDialog: async function (options) {
            options = options || {};
            const embedded = !!options.embedHost;
            if (!embedded && (typeof DialogHost === 'undefined' || typeof DialogHost.openFloating !== 'function')) {
                return;
            }

            const widget = options.widget || null;
            const primaryAction = options.primaryAction === 'copy' ? 'copy' : 'download';

            let rawSvg = '';
            let bp = null;
            let markup = options.cleanMarkup;
            let parseError = null;
            if (widget) {
                rawSvg = (widget.overrides && widget.overrides.svgCode) ? widget.overrides.svgCode : SmartSvgWidget.DEFAULT_SVG;
                const parsed = SmartSvgWidget.parsedForWidget(widget, rawSvg);
                bp = cloneJson(parsed.blueprint);
                markup = parsed.cleanSvgMarkup;
                parseError = parsed.error;
            } else if (options.blueprint) {
                bp = cloneJson(options.blueprint);
            }
            if (!bp) return;
            const review = SmartSvgWidget.reviewSvgSave(markup, bp);
            const problem = parseError || review.issues.map(i => i.text).join('\n');
            const showError = (message, title = 'Cannot Share Widget') => {
                const content = document.createElement('div');
                content.className = 'svg-share-error';
                content.textContent = message;
                return CustomDialog.alert(content, title, { okLabel: 'Close' });
            };
            const problemMessage = problem && (problem + ' ' + (review.issues[0]?.setup
                ? 'Fix the setup in Docs before exporting.'
                : 'Correct the drawing in SmartSVG Studio before exporting.'));
            if (problem && !embedded) return showError(problemMessage, 'Cannot Export Widget');

            const meta = (bp.meta && typeof bp.meta === 'object') ? bp.meta : {};
            const currentName = meta.name ? String(meta.name) : 'SmartSVG';
            const initialCats = (typeof SmartSvgWidget !== 'undefined' && typeof SmartSvgWidget.normalizeCategories === 'function')
                ? SmartSvgWidget.normalizeCategories(meta.categories, meta.category)
                : [];
            const client = window.SvgCommunityClient || null;
            const uploadStatus = client ? client.getUploadStatus() : { allowed: false, reason: 'Community tools did not load. Save your work and reload the editor.' };
            let profile = null;
            if (client) {
                try { profile = await client.loadProfile(); }
                catch (err) {
                    uploadStatus.allowed = false;
                    uploadStatus.reason = 'Sign in to load your Creator Profile.';
                }
            }

            let libMeta = (meta.library && meta.library.source === 'community' && meta.library.id) ? meta.library : null;
            let isOwnedUpdate = !!(libMeta && profile && profile.creatorId && libMeta.creatorId === profile.creatorId);
            let isRemixOfOther = !!(libMeta && (!profile || !profile.creatorId || libMeta.creatorId !== profile.creatorId));

            let localVersion = libMeta ? Math.max(1, Number(libMeta.version) || 1) : 0;
            let onlineVersion = localVersion;
            let onlineStatus = '';
            let onlineCheckDone = !(isOwnedUpdate && client && uploadStatus.allowed);
            let onlineCheckFailed = false;
            let uploading = false;
            let destroyed = false;
            let currentMarkup = markup || '';

            const state = {
                name: currentName,
                description: meta.description ? String(meta.description) : '',
                tagsText: Array.isArray(meta.tags) ? meta.tags.join(', ') : '',
                changeNote: '',
                categories: initialCats.slice(),
                profileDisplayName: (profile && profile.displayName) || '',
                profileCreatorKey: '',
                profileNeedsSetup: !(profile && profile.displayName && client && profile.hasCreatorKey)
            };

            const currentSnapshot = () => buildPublishSnapshot(currentMarkup, bp, {
                name: String(state.name || '').trim() || currentName || 'SmartSVG',
                description: String(state.description || '').trim(),
                categories: state.categories.slice(),
                tags: parseTagsInput(state.tagsText)
            });

            const isUpToDateWithPublished = () => {
                if (!isOwnedUpdate || !libMeta || !libMeta.id) return false;
                const rec = _publishedSnapshots[libMeta.id];
                if (!rec || rec.version !== onlineVersion) return false;
                return rec.snapshots.has(currentSnapshot());
            };

            const uiRefs = {
                verInfo: null,
                noteInp: null,
                ownedUpdateWrap: null,
                remixInfo: null,
                setupBox: null,
                whoEl: null,
                shareBtn: null
            };

            const syncShareUi = () => {
                if (uiRefs.ownedUpdateWrap) uiRefs.ownedUpdateWrap.hidden = !isOwnedUpdate;
                if (uiRefs.remixInfo) uiRefs.remixInfo.hidden = !isRemixOfOther;
                const shareBtn = uiRefs.shareBtn;
                const verInfo = uiRefs.verInfo;
                if (uploading) {
                    if (shareBtn) {
                        shareBtn.disabled = true;
                        shareBtn.innerHTML = '<i class="ph-bold ph-cloud-arrow-up"></i> Uploading...';
                    }
                    return;
                }
                if (isOwnedUpdate && !onlineCheckDone) {
                    if (shareBtn) {
                        shareBtn.disabled = true;
                        shareBtn.innerHTML = '<i class="ph-bold ph-cloud-arrow-up"></i> Checking version...';
                    }
                    if (verInfo) verInfo.textContent = 'Checking online version...';
                    return;
                }
                if (isOwnedUpdate && isUpToDateWithPublished()) {
                    const rec = _publishedSnapshots[libMeta.id];
                    const isPending = (rec && rec.status === 'pending') || onlineStatus === 'pending';
                    const doneWord = isPending ? 'Submitted' : 'Published';
                    if (shareBtn) {
                        shareBtn.disabled = true;
                        shareBtn.innerHTML = '<i class="ph-bold ph-check-circle"></i> ' + doneWord + ' v' + onlineVersion;
                    }
                    if (verInfo) {
                        verInfo.textContent = doneWord + ' v' + onlineVersion + '. Edit the widget to publish v' + (onlineVersion + 1) + '.';
                    }
                    return;
                }
                if (isOwnedUpdate) {
                    const nextVer = onlineVersion + 1;
                    if (shareBtn) {
                        shareBtn.disabled = !uploadStatus.allowed;
                        shareBtn.innerHTML = '<i class="ph-bold ph-cloud-arrow-up"></i> Update v' + onlineVersion + ' -> v' + nextVer;
                    }
                    if (verInfo) {
                        let msg = 'Updating your shared widget (v' + onlineVersion + ' -> v' + nextVer + ').';
                        if (onlineVersion > localVersion && localVersion > 0) {
                            msg += ' Your local copy is based on v' + localVersion + '.';
                        } else if (onlineCheckFailed) {
                            msg += ' Could not verify latest online version.';
                        }
                        verInfo.textContent = msg;
                    }
                    return;
                }
                if (shareBtn) {
                    shareBtn.disabled = !uploadStatus.allowed;
                    shareBtn.innerHTML = '<i class="ph-bold ph-cloud-arrow-up"></i> ' + (isRemixOfOther ? 'Share Remix' : 'Share Online');
                }
            };

            let setupUi = (typeof window.SvgSetup !== 'undefined') ? window.SvgSetup : null;
            if (!setupUi && typeof SmartSvgWidget.loadSetup === 'function') {
                try { setupUi = await SmartSvgWidget.loadSetup(); }
                catch (err) { setupUi = null; }
            }

            const self = this;
            const closeExportDialog = () => {
                if (embedded) return;
                if (typeof DialogHost !== 'undefined') DialogHost.close(EXPORT_HOST_ID);
            };
            const exportSpec = {
                id: EXPORT_HOST_ID,
                title: 'Share / Export SmartSVG',
                icon: 'ph-export',
                className: 'svg-export-dialog',
                defaultSize: { w: 960, h: 650 },
                minSize: { w: 760, h: 460 },
                onClose: function () {
                    destroyed = true;
                },
                buildBody: function (body) {
                    const wrap = document.createElement('div');
                    wrap.className = 'svg-export-body';

                    const note = document.createElement('p');
                    note.className = 'svg-export-note';
                    note.textContent = 'Your SVG is self-contained. Private Homey and MQTT device topic links and your secret Creator Key are never included when sharing.';
                    wrap.appendChild(note);
                    if (!options.skipSuggestions && review.warnings.length) {
                        wrap.appendChild(SmartSvgWidget.setupWarningPanel(review.warnings));
                    }
                    if (!options.skipSuggestions && review.notes.length) {
                        const advice = document.createElement('details');
                        advice.className = 'svg-export-note';
                        const summary = document.createElement('summary');
                        summary.textContent = 'Design Suggestions (' + review.notes.length + ')';
                        advice.appendChild(summary);
                        for (const text of review.notes) {
                            const row = document.createElement('p');
                            row.textContent = text;
                            advice.appendChild(row);
                        }
                        wrap.appendChild(advice);
                    }

                    const nameField = document.createElement('div');
                    nameField.className = 'svg-export-field';
                    const nameLbl = document.createElement('label');
                    nameLbl.className = 'control-label';
                    nameLbl.textContent = 'Widget Name';
                    nameLbl.setAttribute('for', 'svg-export-name-input');
                    const nameInp = document.createElement('input');
                    nameInp.id = 'svg-export-name-input';
                    nameInp.type = 'text';
                    nameInp.className = 'control-input';
                    nameInp.value = state.name;
                    nameInp.placeholder = 'Custom Widget';
                    nameInp.addEventListener('input', () => { state.name = nameInp.value; syncShareUi(); });
                    nameField.appendChild(nameLbl);
                    nameField.appendChild(nameInp);
                    wrap.appendChild(nameField);

                    const descField = document.createElement('div');
                    descField.className = 'svg-export-field';
                    const descLbl = document.createElement('label');
                    descLbl.className = 'control-label';
                    descLbl.textContent = 'Description';
                    const descInp = document.createElement('textarea');
                    descInp.className = 'control-input svg-export-textarea';
                    descInp.rows = 2;
                    descInp.value = state.description;
                    descInp.placeholder = 'Briefly describe what this widget displays or controls...';
                    descInp.addEventListener('input', () => { state.description = descInp.value; syncShareUi(); });
                    descField.appendChild(descLbl);
                    descField.appendChild(descInp);
                    wrap.appendChild(descField);

                    const tagsField = document.createElement('div');
                    tagsField.className = 'svg-export-field';
                    const tagsLbl = document.createElement('label');
                    tagsLbl.className = 'control-label';
                    tagsLbl.textContent = 'Tags (comma-separated)';
                    const tagsInp = document.createElement('input');
                    tagsInp.type = 'text';
                    tagsInp.className = 'control-input';
                    tagsInp.value = state.tagsText;
                    tagsInp.placeholder = 'thermostat, climate, animated';
                    tagsInp.addEventListener('input', () => { state.tagsText = tagsInp.value; syncShareUi(); });
                    tagsField.appendChild(tagsLbl);
                    tagsField.appendChild(tagsInp);
                    wrap.appendChild(tagsField);

                    const catField = document.createElement('div');
                    catField.className = 'svg-export-field';
                    const catLbl = document.createElement('label');
                    catLbl.className = 'control-label';
                    catLbl.textContent = 'Gallery Categories';
                    const catHint = document.createElement('div');
                    catHint.className = 'svg-export-hint';
                    catHint.setAttribute('role', 'status');
                    const refreshCategories = () => {
                        const advice = SmartSvgWidget.categoryAdvice(state.categories, false);
                        catHint.textContent = advice || state.categories.length + ' of 3 selected';
                    };
                    refreshCategories();
                    const picker = self.createCategoryPicker(state.categories, (nextCats) => {
                        state.categories = nextCats;
                        refreshCategories();
                        syncShareUi();
                    });
                    catField.appendChild(catLbl);
                    catField.appendChild(catHint);
                    catField.appendChild(picker.el);
                    wrap.appendChild(catField);

                    const docs = document.createElement('div');
                    docs.className = 'svg-export-setup';
                    const docsHdr = document.createElement('div');
                    docsHdr.className = 'svg-export-community-hdr';
                    docsHdr.innerHTML = '<i class="ph-bold ph-book-open"></i><span>Instructions & Code</span>';
                    docs.appendChild(docsHdr);
                    const setupObj = bp.setup || null;
                    const codeList = setupObj && setupObj.code;
                    const hasDocs = !!(setupObj && (setupObj.instructions || (codeList && codeList.length)));
                    if (hasDocs && setupUi && typeof setupUi.render === 'function') {
                        const host = document.createElement('div');
                        host.className = 'ss-library';
                        setupUi.render(host, bp);
                        docs.appendChild(host);
                    } else {
                        const missing = document.createElement('div');
                        missing.className = 'svg-export-hint';
                        missing.textContent = 'Instructions and Homey or Home Assistant code are written on the Description page in SmartSVG Studio.';
                        docs.appendChild(missing);
                    }
                    if (options.readOnlyInfo) {
                        wrap.querySelectorAll('.svg-export-field').forEach((node) => node.remove());
                    }
                    wrap.appendChild(docs);

                    // Community Upload Section
                    const commBox = document.createElement('div');
                    commBox.className = 'svg-export-community-box';

                    const commHdr = document.createElement('div');
                    commHdr.className = 'svg-export-community-hdr';
                    commHdr.innerHTML = '<i class="ph-bold ph-globe-hemisphere-west"></i><span>SmartSVG Community</span>';
                    commBox.appendChild(commHdr);

                    if (!uploadStatus.allowed) {
                        const disabledMsg = document.createElement('div');
                        disabledMsg.className = 'svg-export-hint';
                        disabledMsg.textContent = uploadStatus.reason;
                        commBox.appendChild(disabledMsg);
                    } else {
                        const ownedUpdateWrap = document.createElement('div');
                        ownedUpdateWrap.hidden = !isOwnedUpdate;

                        const verInfo = document.createElement('div');
                        verInfo.className = 'svg-export-hint';
                        ownedUpdateWrap.appendChild(verInfo);

                        const noteLbl = document.createElement('label');
                        noteLbl.className = 'control-label';
                        noteLbl.textContent = 'Release Note (Optional)';
                        const noteInp = document.createElement('input');
                        noteInp.type = 'text';
                        noteInp.className = 'control-input';
                        noteInp.placeholder = 'What changed in this version?';
                        noteInp.addEventListener('input', () => { state.changeNote = noteInp.value; });
                        ownedUpdateWrap.appendChild(noteLbl);
                        ownedUpdateWrap.appendChild(noteInp);
                        commBox.appendChild(ownedUpdateWrap);

                        uiRefs.ownedUpdateWrap = ownedUpdateWrap;
                        uiRefs.verInfo = verInfo;
                        uiRefs.noteInp = noteInp;

                        const remixInfo = document.createElement('div');
                        remixInfo.className = 'svg-export-hint';
                        remixInfo.hidden = !isRemixOfOther;
                        remixInfo.textContent = 'This widget belongs to another creator (' + (meta.author || 'Original Author') + '). Sharing will publish your version as a new remix (v1).';
                        commBox.appendChild(remixInfo);
                        uiRefs.remixInfo = remixInfo;

                        if (state.profileNeedsSetup && client && uploadStatus.allowed) {
                            if (!state.profileCreatorKey) {
                                state.profileCreatorKey = client.generateCreatorKey();
                            }
                            const setupBox = document.createElement('div');
                            setupBox.className = 'svg-export-creator-setup';

                            const setupTitle = document.createElement('div');
                            setupTitle.className = 'svg-export-creator-title';
                            setupTitle.textContent = 'First-Time Creator Setup';
                            setupBox.appendChild(setupTitle);

                            const authorLbl = document.createElement('label');
                            authorLbl.className = 'control-label';
                            authorLbl.textContent = 'Your Public Display Name';
                            const authorInp = document.createElement('input');
                            authorInp.type = 'text';
                            authorInp.className = 'control-input';
                            authorInp.value = state.profileDisplayName;
                            authorInp.placeholder = 'e.g. AlexSmartHome';
                            authorInp.maxLength = 50;

                            const nameStatus = document.createElement('div');
                            nameStatus.className = 'svg-export-name-status';
                            let setupNameTimer = null;
                            let setupNameSeq = 0;
                            authorInp.addEventListener('input', () => {
                                state.profileDisplayName = authorInp.value;
                                if (setupNameTimer) clearTimeout(setupNameTimer);
                                const val = authorInp.value.trim();
                                if (!val) {
                                    nameStatus.textContent = '';
                                    nameStatus.className = 'svg-export-name-status';
                                    return;
                                }
                                setupNameTimer = setTimeout(async () => {
                                    const seq = ++setupNameSeq;
                                    const chk = await client.checkDisplayName(val, state.profileCreatorKey);
                                    if (seq !== setupNameSeq || chk.offline) return;
                                    if (chk.available) {
                                        nameStatus.textContent = 'Display Name is available.';
                                        nameStatus.className = 'svg-export-name-status is-ok';
                                    } else {
                                        nameStatus.textContent = chk.message || 'This Display Name is already taken. Choose a different name or restore your original Creator Key.';
                                        nameStatus.className = 'svg-export-name-status is-taken';
                                    }
                                }, 450);
                            });
                            setupBox.appendChild(authorLbl);
                            setupBox.appendChild(authorInp);
                            setupBox.appendChild(nameStatus);

                            const keyLbl = document.createElement('label');
                            keyLbl.className = 'control-label';
                            keyLbl.textContent = 'Generated Creator Key (Back this up!)';
                            const keyRow = document.createElement('div');
                            keyRow.className = 'svg-export-key-row';
                            const keyInp = document.createElement('input');
                            keyInp.type = 'text';
                            keyInp.readOnly = true;
                            keyInp.className = 'control-input svg-export-key-input';
                            keyInp.value = state.profileCreatorKey;

                            const copyKeyBtn = document.createElement('button');
                            copyKeyBtn.type = 'button';
                            copyKeyBtn.className = 'btn-tool';
                            copyKeyBtn.textContent = 'Copy Key';
                            copyKeyBtn.addEventListener('click', () => {
                                void navigator.clipboard.writeText(state.profileCreatorKey);
                                copyKeyBtn.textContent = 'Copied!';
                                setTimeout(() => { copyKeyBtn.textContent = 'Copy Key'; }, 1500);
                            });

                            const dlKeyBtn = document.createElement('button');
                            dlKeyBtn.type = 'button';
                            dlKeyBtn.className = 'btn-tool';
                            dlKeyBtn.textContent = 'Backup .txt';
                            dlKeyBtn.addEventListener('click', () => {
                                const text = client.formatBackupText({
                                    displayName: state.profileDisplayName.trim() || 'Creator',
                                    creatorKey: state.profileCreatorKey,
                                    creatorId: '(generated on save)'
                                });
                                downloadTextFile('dashboard-studio-creator-key.txt', text);
                            });

                            keyRow.appendChild(keyInp);
                            keyRow.appendChild(copyKeyBtn);
                            keyRow.appendChild(dlKeyBtn);
                            setupBox.appendChild(keyLbl);
                            setupBox.appendChild(keyRow);

                            const backupWarn = document.createElement('div');
                            backupWarn.className = 'svg-export-hint';
                            backupWarn.textContent = 'Keep a private backup. If you lose every copy of your Creator Key, you cannot recover it or share and update widgets under this identity.';
                            setupBox.appendChild(backupWarn);

                            commBox.appendChild(setupBox);
                            uiRefs.setupBox = setupBox;
                        }
                        const who = document.createElement('div');
                        who.className = 'svg-export-hint';
                        who.hidden = state.profileNeedsSetup || !(profile && profile.displayName);
                        if (!who.hidden) {
                            who.textContent = 'Sharing as ' + profile.displayName + '. Manage your Creator Key in About & Dashboard Statistics -> User Info.';
                        }
                        commBox.appendChild(who);
                        uiRefs.whoEl = who;
                    }

                    wrap.appendChild(commBox);
                    body.appendChild(wrap);
                },
                buildFooter: function (footer) {
                    footer.classList.add('svg-export-footer');

                    const showExportError = () => showError(problemMessage ||
                        'Could not build the SVG. Check the drawing and setup in SmartSVG Studio.', 'Cannot Export Widget');

                    const commitMetaAndBuildSvg = (libraryOverride, community = false, setupConfirmed = false) => {
                        if (problem) return null;
                        const finalName = String(state.name || '').trim() || currentName || 'SmartSVG';
                        const finalCats = state.categories.slice();
                        const finalTags = parseTagsInput(state.tagsText);
                        const finalDesc = String(state.description || '').trim();
                        const patch = {
                            name: finalName,
                            description: finalDesc,
                            categories: finalCats,
                            tags: finalTags
                        };
                        if (libraryOverride) patch.library = libraryOverride;

                        if (widget) {
                            SmartSvgWidget.updateWidgetSvgMeta(widget, patch);
                            const svgOut = SmartSvgWidget.buildExportSvg(widget, Object.assign({
                                includeCurrentValues: !community, setupConfirmed
                            }, patch));
                            return { svgOut: svgOut, name: finalName, desc: finalDesc, cats: finalCats, tags: finalTags };
                        }
                        bp.meta.name = finalName;
                        bp.meta.description = finalDesc;
                        bp.meta.categories = finalCats;
                        bp.meta.tags = finalTags;
                        if (libraryOverride) bp.meta.library = libraryOverride;
                        const svgOut = SmartSvgWidget.shareableSvg(options.cleanMarkup || '', bp, setupConfirmed);
                        if (svgOut && typeof options.onMetaChange === 'function') options.onMetaChange(patch);
                        return { svgOut: svgOut, name: finalName, desc: finalDesc, cats: finalCats, tags: finalTags };
                    };

                    const prepareLocalExport = async () => {
                        const flagged = review.warnings.some(item => !item.placeholderOnly);
                        if (!problem && flagged && !await CustomDialog.confirmWithLabels(
                            SmartSvgWidget.setupWarningPanel(review.warnings, true), 'Review Before Exporting', 'Proceed Anyway', 'Cancel'
                        )) return null;
                        const result = commitMetaAndBuildSvg(null, false, flagged);
                        if (!result?.svgOut) {
                            await showExportError();
                            return null;
                        }
                        return result;
                    };

                    const cancelBtn = document.createElement('button');
                    cancelBtn.type = 'button';
                    cancelBtn.className = 'btn-tool ds-dialog-button';
                    cancelBtn.textContent = 'Cancel';
                    cancelBtn.addEventListener('click', () => {
                        closeExportDialog();
                    });

                    const saveMineBtn = document.createElement('button');
                    saveMineBtn.type = 'button';
                    saveMineBtn.className = 'btn-tool ds-dialog-button';
                    saveMineBtn.innerHTML = '<i class="ph-bold ph-folder-plus"></i> Save to My SmartSVGs';
                    saveMineBtn.addEventListener('click', async () => {
                        if (!client) return;
                        const res = await prepareLocalExport();
                        if (!res) return;
                        saveMineBtn.disabled = true;
                        try {
                            await client.saveLocalSvg({
                                name: res.name,
                                description: res.desc,
                                categories: res.cats,
                                tags: res.tags,
                                library: bp.meta && bp.meta.library ? bp.meta.library : null,
                                svgCode: res.svgOut
                            });
                            closeExportDialog();
                            if (typeof CustomDialog !== 'undefined' && CustomDialog.alert) {
                                await CustomDialog.alert('"' + res.name + '" was saved to My SmartSVGs.', 'Saved to My SmartSVGs');
                            }
                        } catch (err) {
                            if (typeof CustomDialog !== 'undefined' && CustomDialog.alert) {
                                await CustomDialog.alert('Could not save to My SmartSVGs. Download a local copy and check available storage. ' + (err && err.message ? err.message : String(err)), 'Save Failed');
                            }
                        } finally {
                            saveMineBtn.disabled = false;
                        }
                    });

                    const copyBtn = document.createElement('button');
                    copyBtn.type = 'button';
                    copyBtn.className = primaryAction === 'copy'
                        ? 'btn-tool ds-dialog-button primary'
                        : 'btn-tool ds-dialog-button';
                    copyBtn.innerHTML = '<i class="ph-bold ph-copy"></i> Copy';
                    copyBtn.addEventListener('click', async () => {
                        const res = await prepareLocalExport();
                        if (!res) return;
                        closeExportDialog();
                        if (typeof options.onCopy === 'function') {
                            options.onCopy(res.svgOut, res.name);
                        } else {
                            void SmartSvgWidget._performDirectCopy(res.svgOut);
                        }
                    });

                    const downBtn = document.createElement('button');
                    downBtn.type = 'button';
                    downBtn.className = primaryAction === 'download'
                        ? 'btn-tool ds-dialog-button primary'
                        : 'btn-tool ds-dialog-button';
                    downBtn.innerHTML = '<i class="ph-bold ph-download-simple"></i> .svg';
                    downBtn.addEventListener('click', async () => {
                        const res = await prepareLocalExport();
                        if (!res) return;
                        closeExportDialog();
                        if (typeof options.onDownload === 'function') {
                            options.onDownload(res.svgOut, res.name);
                        } else {
                            SmartSvgWidget._performDirectDownload(res.svgOut, res.name);
                        }
                    });

                    const shareBtn = document.createElement('button');
                    shareBtn.type = 'button';
                    shareBtn.className = 'btn-tool ds-dialog-button primary';
                    if (!uploadStatus.allowed) shareBtn.title = uploadStatus.reason;
                    uiRefs.shareBtn = shareBtn;
                    shareBtn.addEventListener('click', async () => {
                        if (problem) return showError(problemMessage);
                        if (!client || !uploadStatus.allowed) return showError(uploadStatus.reason || 'Community sharing is unavailable.');
                        const disp = String(state.profileDisplayName || '').trim();
                        if (state.profileNeedsSetup && !disp) return showError('Enter your display name in SmartSVG Community before sharing.');
                        shareBtn.disabled = true;
                        let uploaded = false;
                        try {
                            const flagged = review.warnings.length > 0;
                            if (flagged || review.notes.length || bp.setup?.code) {
                                const content = document.createElement('div');
                                content.className = 'svg-share-review';
                                if (flagged) content.appendChild(SmartSvgWidget.setupWarningPanel(review.warnings));
                                else if (bp.setup?.code) content.textContent = 'Everyone on satoer.com can read the setup text and code. Check for private values before sharing.';
                                if (review.notes.length) {
                                    const heading = document.createElement('strong');
                                    heading.textContent = 'Design Suggestions';
                                    const list = document.createElement('ul');
                                    for (const note of review.notes) {
                                        const item = document.createElement('li');
                                        item.textContent = note;
                                        list.appendChild(item);
                                    }
                                    content.append(heading, list);
                                }
                                const warning = flagged || review.notes.length;
                                if (!await CustomDialog.confirmWithLabels(content, warning ? 'Review Before Sharing' : 'Share Widget Setup?',
                                    warning ? 'Proceed Anyway' : 'Share Online', 'Cancel')) return;
                            }

                            const pre = commitMetaAndBuildSvg(null, true, flagged);
                            if (!pre?.svgOut) return showExportError();
                            let activeProfile = profile;
                            if (state.profileNeedsSetup) {
                                const chk = await client.checkDisplayName(disp, state.profileCreatorKey);
                                if (!chk.offline && !chk.available) return showError(chk.message || 'This display name is already in use. Choose another name.');
                                activeProfile = await client.saveProfile({ displayName: disp, creatorKey: state.profileCreatorKey });
                            }
                            uploading = true;
                            syncShareUi();
                            const upRes = await client.uploadToCommunity({
                                setupConfirmed: flagged,
                                profile: activeProfile,
                                widgetId: isOwnedUpdate ? libMeta.id : '',
                                svg: pre.svgOut,
                                name: pre.name,
                                description: pre.desc,
                                categories: pre.cats,
                                tags: pre.tags,
                                changeNote: state.changeNote,
                                basedOn: isRemixOfOther ? {
                                    id: libMeta.id,
                                    name: currentName,
                                    author: meta.author || ''
                                } : null
                            });

                            uploaded = true;
                            const nextLib = {
                                source: 'community',
                                id: upRes.widgetId,
                                creatorId: upRes.creatorId,
                                version: upRes.version,
                                updatedAt: upRes.updatedAt,
                                contentHash: upRes.contentHash
                            };

                            if (widget && upRes.sanitizedSvg && typeof Dashboard !== 'undefined') {
                                Dashboard.updateWidget(widget.id, { svgCode: upRes.sanitizedSvg });
                            }
                            let studioResult = null;
                            if (typeof options.onUploadSuccess === 'function') {
                                studioResult = options.onUploadSuccess(upRes, nextLib) || null;
                            } else if (typeof options.onMetaChange === 'function') {
                                options.onMetaChange({
                                    name: pre.name,
                                    author: activeProfile.displayName,
                                    description: pre.desc,
                                    categories: pre.cats,
                                    tags: pre.tags,
                                    library: nextLib
                                });
                            }

                            const snapSet = new Set();
                            if (upRes.sanitizedSvg && typeof SmartSvgWidget !== 'undefined' && typeof SmartSvgWidget.parseSvgBlueprint === 'function') {
                                const upParsed = SmartSvgWidget.parseSvgBlueprint(upRes.sanitizedSvg);
                                if (!upParsed.error && upParsed.blueprint) {
                                    snapSet.add(buildPublishSnapshot(upParsed.cleanSvgMarkup || currentMarkup, upParsed.blueprint));
                                    currentMarkup = upParsed.cleanSvgMarkup || currentMarkup;
                                    bp = cloneJson(upParsed.blueprint);
                                }
                            }
                            if (studioResult && studioResult.blueprint) {
                                snapSet.add(buildPublishSnapshot(studioResult.cleanMarkup || currentMarkup, studioResult.blueprint));
                                currentMarkup = studioResult.cleanMarkup || currentMarkup;
                                bp = cloneJson(studioResult.blueprint);
                            }
                            state.name = pre.name;
                            state.description = pre.desc;
                            state.categories = pre.cats.slice();
                            state.tagsText = pre.tags.join(', ');
                            snapSet.add(currentSnapshot());

                            const nextVer = Math.max(1, Number(upRes.version) || 1);
                            const nextStatus = String(upRes.status || 'published');
                            _publishedSnapshots[upRes.widgetId] = {
                                version: nextVer,
                                status: nextStatus,
                                snapshots: snapSet
                            };

                            libMeta = nextLib;
                            isOwnedUpdate = true;
                            isRemixOfOther = false;
                            localVersion = nextVer;
                            onlineVersion = nextVer;
                            onlineStatus = nextStatus;
                            onlineCheckDone = true;
                            onlineCheckFailed = false;
                            profile = activeProfile;
                            state.profileNeedsSetup = false;
                            state.changeNote = '';
                            if (uiRefs.noteInp) uiRefs.noteInp.value = '';
                            if (uiRefs.setupBox) uiRefs.setupBox.hidden = true;
                            if (uiRefs.whoEl && activeProfile && activeProfile.displayName) {
                                uiRefs.whoEl.textContent = 'Sharing as ' + activeProfile.displayName + '. Manage your Creator Key in About & Dashboard Statistics -> User Info.';
                                uiRefs.whoEl.hidden = false;
                            }

                            await client.saveLocalSvg({
                                id: upRes.widgetId,
                                name: pre.name,
                                description: pre.desc,
                                categories: pre.cats,
                                tags: pre.tags,
                                author: activeProfile.displayName,
                                updatedAt: upRes.updatedAt,
                                library: nextLib,
                                svgCode: upRes.sanitizedSvg || pre.svgOut
                            });

                            closeExportDialog();
                            if (typeof CustomDialog !== 'undefined' && CustomDialog.alert) {
                                await CustomDialog.alert(
                                    (upRes.message || 'Uploaded successfully!') + ' (ID: ' + upRes.widgetId + ', v' + upRes.version + ')',
                                    'Shared to Community'
                                );
                            }
                        } catch (err) {
                            const reason = err && err.message ? err.message : String(err);
                            if (!uploaded && reason.includes('Remove private addresses and credentials before sharing')) {
                                return showError('The community server uses an older privacy check that rejects even example API keys. The server needs an update to accept your confirmation. Nothing was published.', 'Community Server Update Required');
                            }
                            await showError(uploaded ? 'The online upload succeeded. Refresh the library and restore the shared version before editing again. ' + reason : reason,
                                uploaded ? 'Shared Online' : 'Cannot Share Widget');
                        } finally {
                            uploading = false;
                            syncShareUi();
                        }
                    });

                    cancelBtn.hidden = embedded;
                    footer.appendChild(cancelBtn);
                    footer.appendChild(saveMineBtn);
                    footer.appendChild(copyBtn);
                    footer.appendChild(downBtn);
                    footer.appendChild(shareBtn);

                    syncShareUi();

                    if (isOwnedUpdate && client && uploadStatus.allowed && typeof client.fetchOnlineWidgetVersion === 'function') {
                        void client.fetchOnlineWidgetVersion(libMeta.id, localVersion, profile).then((verRes) => {
                            if (destroyed || !shareBtn.isConnected) return;
                            onlineCheckDone = true;
                            if (verRes && verRes.online) {
                                onlineVersion = Math.max(1, Number(verRes.version) || localVersion);
                                onlineStatus = verRes.status || 'published';
                                onlineCheckFailed = false;
                            } else {
                                onlineVersion = localVersion;
                                onlineCheckFailed = true;
                            }
                            syncShareUi();
                        }).catch(() => {
                            if (destroyed || !shareBtn.isConnected) return;
                            onlineCheckDone = true;
                            onlineVersion = localVersion;
                            onlineCheckFailed = true;
                            syncShareUi();
                        });
                    }
                }
            };
            if (embedded) {
                const body = document.createElement('div');
                const footer = document.createElement('div');
                options.embedHost.replaceChildren(body, footer);
                exportSpec.buildBody(body);
                exportSpec.buildFooter(footer);
                return {
                    destroy: () => {
                        destroyed = true;
                        options.embedHost.replaceChildren();
                    }
                };
            }
            if (typeof DialogHost !== 'undefined') DialogHost.openFloating(exportSpec);
        }
    };

    SvgGallery.resolveCanvasBackdropStyle = resolveCanvasBackdropStyle;
    SvgGallery.applyPreviewContainerChrome = applyPreviewContainerChrome;
    SvgGallery.entryCategories = entryCategories;
    SvgGallery.mountSvgIntoHost = mountSvgIntoHost;
    SvgGallery.teardownSessionPreviews = teardownSessionPreviews;

    window.SvgGallery = SvgGallery;
})();
