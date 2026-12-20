/**
 * Unified Widget Gallery (Default Building Blocks, My SmartSVG Widgets,
 * Built-in SmartSVG Widgets, Community SmartSVG Widgets).
 * Editor-only, lazy-loaded on demand.
 * Depends: DialogHost, SvgGallery, SvgCommunityClient, SmartSvgWidget, WidgetRegistry, BaseWidget, Dashboard, CustomDialog.
 * Adding widgets reuses AutoWidgetGallery.place. One widget is centered on the page. Batches pack into open spots.
 */
(function () {
    const GALLERY_HOST_ID = 'widget-gallery';
    const DEFAULT_CATEGORY = 'Default Building Blocks';
    const PREVIEW_W = 260;
    const PREVIEW_H = 195;

    let _previewSeq = 0;

    const WIDGET_DESCRIPTIONS = {
        arrow: 'Animated directional line or connector with customizable thickness, head, and flow.',
        battery: 'Battery level indicator with percentage readout and charging state.',
        clock: 'Analog, digital, or flip clock with optional date and timezone offset.',
        empty: 'Grouped container panel with optional custom shape and label.',
        editbox: 'Interactive text or value input box for sending commands or URLs.',
        gauge: 'Circular or arc gauge for numeric sensors with thresholds and units.',
        graph: 'Multi-series line or bar chart for live and historical values.',
        icon: 'Dynamic Phosphor or custom icon with on/off states and caption.',
        image: 'Displays static or auto-refreshing images and SVGs.',
        label: 'Lightweight auto-fitting text label for headings and annotations.',
        lightgrid: 'Multi-light control grid with brightness sliders and color panels.',
        list: 'Scrollable log or checklist with timestamps, icons, and row states.',
        menu: 'Navigation or action menu with customizable rows and icons.',
        slider: 'Interactive horizontal or vertical slider with live value readout.',
        switch: 'Toggle switch or push button with state icons, confirmation, and actions.',
        text: 'Rich Markdown card supporting tables, dynamic topic tokens, and icons.',
        smartsvg: 'Starts as Animated Fan Control. Clear Drawing in SmartSVG Studio, or delete all Raw SVG, when you want an empty canvas.',
        videostream: 'Live camera or video stream viewer with zoom and pan controls.'
    };

    function buildMenuPreviewItems() {
        const slot = (typeof MenuWidget !== 'undefined' && typeof MenuWidget.defaultIconSlot === 'function')
            ? MenuWidget.defaultIconSlot()
            : { source: 'phosphor', builtin: '', weight: 'regular', customUrl: '', tintImage: false };
        const makeRow = (label, builtin, state) => ({
            label: label,
            mode: state ? 'toggle' : 'push',
            actionType: 'topic',
            state: !!state,
            selectionGroup: '',
            sendOffOnGroupDeselect: false,
            urlNewTab: false,
            icons: {
                on: Object.assign({}, slot, { source: 'phosphor', builtin: builtin, weight: state ? 'fill' : 'regular' }),
                off: Object.assign({}, slot, { source: 'phosphor', builtin: builtin, weight: 'regular' })
            },
            iconColorOverrides: {
                on: { enabled: false, color: '@surfaceAlt' },
                off: { enabled: false, color: '@text' }
            }
        });
        return [
            makeRow('Home', 'ph-house', true),
            makeRow('Lights', 'ph-lightbulb', false),
            makeRow('Climate', 'ph-thermometer', false)
        ];
    }

    function buildListPreviewData() {
        const now = Date.now();
        return JSON.stringify([
            { icon: 'ph-lock-key', text: 'Front door locked', timestamp: now },
            { icon: 'ph-lightbulb', text: 'Living room lights on', timestamp: now - 6 * 60000 },
            { icon: 'ph-thermometer', text: 'Heating set to 21.5 °C', timestamp: now - 19 * 60000 },
            { icon: 'ph-sun', text: 'Solar peak 3.2 kW', timestamp: now - 42 * 60000 }
        ]);
    }

    function buildGraphPreviewSeries() {
        const specs = [
            { name: 'Solar', data: '12,28,54,82,96,88,72,54,32,16' },
            { name: 'Home', data: '34,38,42,46,52,64,70,58,48,40' },
            { name: 'Battery', data: '68,62,56,64,78,88,92,84,74,66' }
        ];
        if (typeof GraphWidget !== 'undefined' && typeof GraphWidget.createSeries === 'function') {
            return specs.map((spec, idx) => GraphWidget.createSeries(idx, spec));
        }
        return specs.map((spec, idx) => Object.assign({ id: 'preview_s_' + idx, visible: true }, spec));
    }

    function buildPreviewOverrides(type, currentPage) {
        const base = {
            x: 0,
            y: 0,
            width: PREVIEW_W,
            height: PREVIEW_H,
            page: currentPage
        };
        let extra = null;
        switch (type) {
            case 'arrow':
                extra = { fromX: 54, fromY: 98, toX: 206, toY: 98, thickness: 10, headSize: 26, animEnabled: true };
                break;
            case 'battery':
                extra = { value: 78, charging: true, label: 'Solar Battery' };
                break;
            case 'clock':
                extra = { displayMode: 'analog', label: 'Living Room' };
                break;
            case 'empty':
                extra = { label: 'Living Room' };
                break;
            case 'editbox':
                extra = { label: 'Scene Name', customPlaceholder: 'Movie Night...' };
                break;
            case 'gauge':
                extra = { value: 22.5, min: 0, max: 35, decimalPlaces: 1, label: 'Temperature', unit: '°C' };
                break;
            case 'graph':
                extra = {
                    label: 'Energy Overview',
                    type: 'smooth',
                    series: buildGraphPreviewSeries(),
                    showAxisX: true,
                    showAxisY: true,
                    axisXLabel: 'Time',
                    axisYLabel: 'Power',
                    axisResX: 5,
                    axisResY: 4,
                    showTickX: true,
                    showTickY: true,
                    gridHBotShow: true,
                    gridVLeftShow: true,
                    gridHInnerShow: true,
                    gridVShow: true,
                    showLegend: false
                };
                break;
            case 'icon':
                extra = {
                    active: true,
                    label: 'Hallway Light',
                    icons: {
                        off: { source: 'phosphor', builtin: 'ph-lightbulb', weight: 'fill' },
                        on: { source: 'phosphor', builtin: 'ph-lightbulb', weight: 'fill' }
                    }
                };
                break;
            case 'image':
                extra = { sourceType: 'url', url: 'images/nebula-theme.jpg', label: 'Living Room Cam' };
                break;
            case 'label':
                extra = {
                    text: 'Living Room',
                    labelWAuto: false,
                    labelHAuto: false,
                    typography: { label: { fontSize: 26, bold: true, align: 'center' } }
                };
                break;
            case 'lightgrid':
                extra = { label: 'Lights' };
                break;
            case 'list':
                extra = {
                    label: 'Activity Log',
                    showIcons: true,
                    showTimestamp: true,
                    timeFormat: 'HH:mm',
                    dateFormat: 'none',
                    iconGap: 8,
                    lineGap: 6,
                    textWrap: false,
                    icons: { row: { source: 'phosphor', weight: 'fill', size: 16 } },
                    data: buildListPreviewData()
                };
                break;
            case 'menu':
                extra = {
                    menuItems: buildMenuPreviewItems(),
                    menuWAuto: false,
                    menuHAuto: false,
                    menuLayout: 'vertical'
                };
                break;
            case 'slider':
                extra = { value: 72, min: 0, max: 100, label: 'Brightness', unit: '%', showVal: true };
                break;
            case 'switch':
                extra = {
                    state: true,
                    buttonLabel: 'Living Room',
                    icons: {
                        on: { source: 'phosphor', builtin: 'ph-lightbulb', weight: 'fill' },
                        off: { source: 'phosphor', builtin: 'ph-lightbulb', weight: 'regular' }
                    }
                };
                break;
            case 'text':
                extra = {
                    text: [
                        '### :ph-house: Home Overview',
                        '| Zone | Metric | State |',
                        '| :--- | :---: | ---: |',
                        '| :ph-sun: Solar | **3.2 kW** | [color @success]Export[/color] |',
                        '| :ph-thermometer: Living | **21.5 °C** | [color @accent]Heat[/color] |',
                        '',
                        '> *Mode:* `Eco` · All doors locked'
                    ].join('\n'),
                    mdTableStyle: 'solid_header',
                    mdTableCellPadding: 4,
                    mdAutoFitText: true
                };
                break;
            case 'videostream':
                extra = { url: '', showLiveInEditor: false, label: 'Front Door Cam' };
                break;
            default:
                extra = {};
        }
        return Object.assign(base, extra);
    }

    const SECTION_DEFS = [
        { key: 'building-blocks', title: 'Default Building Blocks', icon: 'ph-cubes' },
        { key: 'mine', title: 'My SmartSVG Widgets', icon: 'ph-folder-user' },
        { key: 'default', title: 'Built-in SmartSVG Widgets', icon: 'ph-squares-four' },
        { key: 'community', title: 'Community SmartSVG Widgets', icon: 'ph-globe-hemisphere-west' }
    ];

    function buildDefaultBuildingBlocks() {
        if (typeof WidgetRegistry === 'undefined' || !WidgetRegistry.widgets) return [];
        const visibleTypes = Object.keys(WidgetRegistry.widgets).filter((type) => {
            if (typeof Dashboard !== 'undefined' && typeof Dashboard.isWidgetHidden === 'function') {
                return !Dashboard.isWidgetHidden(type);
            }
            return true;
        });

        const byLabelAsc = (a, b) => {
            const metaA = (WidgetRegistry.widgets[a] && WidgetRegistry.widgets[a].metadata) || {};
            const metaB = (WidgetRegistry.widgets[b] && WidgetRegistry.widgets[b].metadata) || {};
            const labelA = String(metaA.label || a).toLowerCase();
            const labelB = String(metaB.label || b).toLowerCase();
            return labelA.localeCompare(labelB);
        };

        const normalTypes = visibleTypes.filter((type) => {
            const meta = WidgetRegistry.widgets[type] && WidgetRegistry.widgets[type].metadata;
            return !(meta && meta.menuPlacement === 'bottom');
        }).sort(byLabelAsc);

        const bottomTypes = visibleTypes.filter((type) => {
            const meta = WidgetRegistry.widgets[type] && WidgetRegistry.widgets[type].metadata;
            return !!(meta && meta.menuPlacement === 'bottom');
        }).sort(byLabelAsc);

        const orderedTypes = normalTypes.concat(bottomTypes);
        return orderedTypes.map((type) => {
            const wClass = WidgetRegistry.widgets[type];
            const meta = (wClass && wClass.metadata) || {};
            const displayName = meta.label || type;
            const tags = [type, meta.shortName || '', meta.category || '', 'default', 'building block'].filter(Boolean);
            return {
                _key: 'building-blocks:' + type,
                kind: 'default-widget',
                source: 'building-blocks',
                id: 'widget:' + type,
                widgetType: type,
                name: displayName,
                icon: meta.icon || 'ph-cube',
                description: WIDGET_DESCRIPTIONS[type] || ('Built-in ' + displayName + ' widget.'),
                categories: [DEFAULT_CATEGORY],
                tags: tags
            };
        });
    }

    function getEntryCategories(entry) {
        if (!entry) return [];
        if (entry.kind === 'default-widget') {
            return [DEFAULT_CATEGORY];
        }
        if (typeof SvgGallery !== 'undefined' && typeof SvgGallery.entryCategories === 'function') {
            return SvgGallery.entryCategories(entry);
        }
        return Array.isArray(entry.categories) ? entry.categories.slice() : [];
    }

    function getBackdropStyle() {
        if (typeof SvgGallery !== 'undefined' && typeof SvgGallery.resolveCanvasBackdropStyle === 'function') {
            return SvgGallery.resolveCanvasBackdropStyle();
        }
        return '#102447';
    }

    function applyChrome(el) {
        if (typeof SvgGallery !== 'undefined' && typeof SvgGallery.applyPreviewContainerChrome === 'function') {
            SvgGallery.applyPreviewContainerChrome(el);
        }
    }

    function teardownPreviews(session) {
        if (!session) return;
        if (session.resizeObserver) {
            session.resizeObserver.disconnect();
            session.resizeObserver = null;
        }
        if (session.communityObserver) {
            session.communityObserver.disconnect();
            session.communityObserver = null;
        }
        if (Array.isArray(session.widgetPreviews)) {
            for (let i = 0; i < session.widgetPreviews.length; i++) {
                const w = session.widgetPreviews[i];
                try {
                    if (w && typeof w.destroy === 'function') w.destroy();
                } catch (_e) { /* preview teardown */ }
            }
            session.widgetPreviews = [];
        }
        session.scaledHosts = [];
        if (typeof SvgGallery !== 'undefined' && typeof SvgGallery.teardownSessionPreviews === 'function') {
            SvgGallery.teardownSessionPreviews(session);
        }
    }

    function scalePreviewHosts(session) {
        if (!session || session.closed || !Array.isArray(session.scaledHosts)) return;
        for (let i = 0; i < session.scaledHosts.length; i++) {
            const item = session.scaledHosts[i];
            if (!item || !item.viewport || !item.canvas || !item.viewport.isConnected) continue;
            const w = item.viewport.clientWidth;
            const h = item.viewport.clientHeight;
            if (w <= 8 || h <= 8) continue;
            const scale = Math.max(0.15, Math.min((w - 10) / PREVIEW_W, (h - 10) / PREVIEW_H));
            item.canvas.style.transform = 'translate(-50%, -50%) scale(' + scale.toFixed(4) + ')';
        }
    }

    function schedulePreviewScale(session) {
        if (!session || session.closed || session._scaleRaf) return;
        session._scaleRaf = requestAnimationFrame(() => {
            session._scaleRaf = 0;
            scalePreviewHosts(session);
        });
    }

    function mountDefaultWidgetPreview(stage, entry, session) {
        if (entry.widgetType === 'smartsvg' && typeof SmartSvgWidget !== 'undefined') {
            const widgetBox = document.createElement('span');
            widgetBox.className = 'svg-gallery-widget-box';
            applyChrome(widgetBox);
            const previewHost = document.createElement('span');
            previewHost.className = 'svg-gallery-preview-host';
            widgetBox.appendChild(previewHost);
            stage.appendChild(widgetBox);
            if (typeof SvgGallery !== 'undefined' && typeof SvgGallery.mountSvgIntoHost === 'function') {
                const defFile = SmartSvgWidget.DEFAULT_PRESET_FILE || 'animated-fan-control.svg';
                const cached = SmartSvgWidget._presetSvgCache && SmartSvgWidget._presetSvgCache[defFile];
                const mounted = SvgGallery.mountSvgIntoHost(previewHost, cached || SmartSvgWidget.DEFAULT_SVG, session);
                if (!cached && typeof SmartSvgWidget.fetchDefaultSvg === 'function') {
                    SmartSvgWidget.fetchDefaultSvg().then((svgText) => {
                        if (!svgText || !session || session.closed || !previewHost.isConnected) return;
                        SvgGallery.mountSvgIntoHost(previewHost, svgText, session);
                    }).catch(() => {});
                }
                return mounted;
            }
            return null;
        }

        const WidgetClass = (typeof WidgetRegistry !== 'undefined' && typeof WidgetRegistry.get === 'function')
            ? WidgetRegistry.get(entry.widgetType)
            : null;
        if (!WidgetClass) return null;

        _previewSeq += 1;
        const hostId = 'wgprev-host-' + _previewSeq;
        const widgetId = 'wgprev_' + _previewSeq;

        const viewport = document.createElement('span');
        viewport.className = 'widget-gallery-preview-viewport';

        const canvas = document.createElement('span');
        canvas.className = 'widget-gallery-preview-canvas';
        canvas.id = hostId;
        viewport.appendChild(canvas);
        stage.appendChild(viewport);

        const currentPage = (typeof MASTER_SETTINGS !== 'undefined' && MASTER_SETTINGS.currentPage)
            ? MASTER_SETTINGS.currentPage
            : 1;
        const overrides = buildPreviewOverrides(entry.widgetType, currentPage);

        try {
            const instance = new WidgetClass(hostId, widgetId, overrides, {});
            if (instance && instance.elements && instance.elements.wrapper) {
                instance.elements.wrapper.style.pointerEvents = 'none';
            }
            session.widgetPreviews.push(instance);
            session.scaledHosts.push({ viewport: viewport, canvas: canvas });
        } catch (_err) {
            viewport.textContent = '';
            const fallback = document.createElement('span');
            fallback.className = 'svg-gallery-stage-empty';
            fallback.textContent = entry.name;
            viewport.appendChild(fallback);
        }
        return null;
    }

    const WidgetGallery = {
        _gallerySession: null,

        open: async function (options) {
            options = options || {};
            if (typeof DialogHost === 'undefined' || typeof DialogHost.openFloating !== 'function') {
                if (typeof CustomDialog !== 'undefined' && CustomDialog.alert) {
                    await CustomDialog.alert('Widget Gallery dialog host is unavailable.', 'Widget Gallery');
                }
                return;
            }

            if (typeof WidgetScriptLoader !== 'undefined' && typeof WidgetScriptLoader.ensurePurify === 'function') {
                try {
                    await WidgetScriptLoader.ensurePurify();
                } catch (_e) { /* fallback sanitizer remains active */ }
            }

            if (this._gallerySession) {
                teardownPreviews(this._gallerySession);
            }

            const session = {
                options: options,
                sections: {
                    'building-blocks': buildDefaultBuildingBlocks(),
                    mine: [],
                    default: [],
                    community: []
                },
                communityLoaded: false,
                communityOffline: false,
                communityError: '',
                onlineStatusById: Object.create(null),
                svgByKey: Object.create(null),
                activeCategory: 'All',
                searchQuery: '',
                sortMode: 'updated',
                selectedKeys: new Set(),
                anchorKey: '',
                _placing: false,
                previewContexts: [],
                widgetPreviews: [],
                scaledHosts: [],
                resizeObserver: null,
                communityObserver: null,
                _scaleRaf: 0,
                renderToken: 0,
                closed: false,
                refs: {}
            };
            this._gallerySession = session;

            const self = this;
            DialogHost.openFloating({
                id: GALLERY_HOST_ID,
                title: 'Widget Gallery',
                icon: 'ph-squares-four',
                className: 'svg-gallery-dialog widget-gallery-dialog',
                defaultSize: {
                    w: Math.min(1140, window.innerWidth * 0.92),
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
                    if (session._scaleRaf) {
                        cancelAnimationFrame(session._scaleRaf);
                        session._scaleRaf = 0;
                    }
                    teardownPreviews(session);
                    if (self._gallerySession === session) {
                        self._gallerySession = null;
                    }
                    return true;
                }
            });

            // Paint Default Building Blocks right away before loading SmartSVG sources.
            this._renderCategoryPills(session);
            this._renderShowcase(session);
            if (session.refs.searchInp) session.refs.searchInp.focus();

            await this._loadSmartSvgSources(session);
        },

        _buildGalleryBody: function (body, session) {
            const root = document.createElement('div');
            root.className = 'svg-gallery-root';

            const toolbar = document.createElement('div');
            toolbar.className = 'svg-gallery-toolbar widget-gallery-toolbar';

            const searchWrap = document.createElement('div');
            searchWrap.className = 'svg-gallery-search-wrap';

            const searchIcon = document.createElement('i');
            searchIcon.className = 'ph-bold ph-magnifying-glass svg-gallery-search-icon';
            searchIcon.setAttribute('aria-hidden', 'true');

            const searchInp = document.createElement('input');
            searchInp.type = 'search';
            searchInp.className = 'control-input svg-gallery-search';
            searchInp.placeholder = 'Search widgets by name, type, category, author, or tag...';
            searchInp.setAttribute('aria-label', 'Search widgets');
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
            countEl.textContent = '0 widgets';

            const actions = document.createElement('div');
            actions.className = 'widget-gallery-actions';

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
                window.SvgCommunityClient.bindCommunitySort(sortSelect, session, () => this._renderShowcase(session));
            } else {
                sortSelect.addEventListener('change', () => {
                    session.sortMode = sortSelect.value || 'updated';
                    this._renderShowcase(session);
                });
            }

            const refreshBtn = document.createElement('button');
            refreshBtn.type = 'button';
            refreshBtn.className = 'btn-tool svg-gallery-action-btn';
            refreshBtn.title = 'Refresh Community SmartSVGs';
            refreshBtn.setAttribute('aria-label', 'Refresh Community SmartSVGs');
            refreshBtn.innerHTML = '<i class="ph-bold ph-arrows-clockwise"></i>';
            refreshBtn.addEventListener('click', () => {
                void this._refreshCommunity(session);
            });

            const restoreBtn = document.createElement('button');
            restoreBtn.type = 'button';
            restoreBtn.className = 'btn-tool svg-gallery-action-btn';
            restoreBtn.setAttribute('data-editor-tooltip', 'smartsvg.restoreCreations');
            restoreBtn.innerHTML = '<i class="ph-bold ph-cloud-arrow-down"></i><span>Restore Online</span>';
            restoreBtn.addEventListener('click', () => {
                void this._restoreMyCreations(session);
            });

            actions.appendChild(sortSelect);
            actions.appendChild(refreshBtn);
            actions.appendChild(restoreBtn);

            toolbar.appendChild(searchWrap);
            toolbar.appendChild(countEl);
            toolbar.appendChild(actions);

            const noticeBar = document.createElement('div');
            noticeBar.className = 'svg-gallery-notice';
            noticeBar.hidden = true;

            const catBar = document.createElement('div');
            catBar.className = 'svg-gallery-categories';
            catBar.setAttribute('role', 'tablist');
            catBar.setAttribute('aria-label', 'Widget Categories');

            const scroll = document.createElement('div');
            scroll.className = 'svg-gallery-scroll';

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
                this._renderShowcase(session);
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
            infoTitle.textContent = 'Click cards to select widgets. Double-click adds the current selection.';

            const infoDesc = document.createElement('div');
            infoDesc.className = 'svg-gallery-footer-desc';
            infoDesc.textContent = 'One widget is placed in the center, on top of the page. Several widgets fill the open spots.';

            info.appendChild(infoTitle);
            info.appendChild(infoDesc);

            const actions = document.createElement('div');
            actions.className = 'svg-gallery-footer-actions';
            SvgGallery.addSetupAction(session, actions);

            const selectAllBtn = document.createElement('button');
            selectAllBtn.type = 'button';
            selectAllBtn.className = 'btn-tool ds-dialog-button';
            selectAllBtn.textContent = 'Select All';
            selectAllBtn.title = 'Select every widget currently shown';
            selectAllBtn.addEventListener('click', () => {
                this._selectAllVisible(session);
            });

            const clearBtn = document.createElement('button');
            clearBtn.type = 'button';
            clearBtn.className = 'btn-tool ds-dialog-button';
            clearBtn.textContent = 'Clear';
            clearBtn.title = 'Clear the selection';
            clearBtn.addEventListener('click', () => {
                this._clearSelection(session);
            });

            const cancelBtn = document.createElement('button');
            cancelBtn.type = 'button';
            cancelBtn.className = 'btn-tool ds-dialog-button';
            cancelBtn.textContent = 'Cancel';
            cancelBtn.addEventListener('click', () => {
                void DialogHost.requestClose(GALLERY_HOST_ID);
            });

            const addBtn = document.createElement('button');
            addBtn.type = 'button';
            addBtn.className = 'btn-tool ds-dialog-button primary';
            addBtn.textContent = 'Add Selected to Canvas (0)';
            addBtn.disabled = true;
            addBtn.addEventListener('click', () => {
                void this._applySelected(session);
            });

            actions.appendChild(selectAllBtn);
            actions.appendChild(clearBtn);
            actions.appendChild(cancelBtn);
            actions.appendChild(addBtn);

            footer.appendChild(info);
            footer.appendChild(actions);

            session.refs.infoTitle = infoTitle;
            session.refs.infoDesc = infoDesc;
            session.refs.addBtn = addBtn;
        },

        _loadSmartSvgSources: async function (session) {
            const presetJob = this._loadBuiltInPresets(session).then(() => {
                if (session.closed) return;
                this._renderCategoryPills(session);
                this._renderShowcase(session);
            });

            const mineJob = this._reloadMySvgsData(session).then(() => {
                if (session.closed) return;
                this._renderCategoryPills(session);
                this._renderShowcase(session);
            });

            const commJob = this._loadCommunityManifest(session, false).then(() => {
                if (session.closed) return;
                this._syncNoticeBar(session);
                this._renderCategoryPills(session);
                this._renderShowcase(session);
            });

            await Promise.all([presetJob, mineJob, commJob]);
        },

        _loadBuiltInPresets: async function (session) {
            if (typeof SmartSvgWidget === 'undefined' || typeof SmartSvgWidget.loadPresetManifest !== 'function') {
                session.sections.default = [];
                return;
            }
            try {
                const list = await SmartSvgWidget.loadPresetManifest();
                if (session.closed) return;
                const entries = (Array.isArray(list) ? list : []).map((it) => Object.assign({}, it, {
                    _key: 'default:' + it.id,
                    kind: 'smartsvg',
                    source: 'default'
                }));
                session.sections.default = entries;
                await Promise.all(entries.map((entry) => {
                    if (session.svgByKey[entry._key]) return Promise.resolve();
                    return SmartSvgWidget.fetchPresetSvg(entry.file)
                        .then((svgText) => { session.svgByKey[entry._key] = svgText || ''; })
                        .catch(() => { session.svgByKey[entry._key] = ''; });
                }));
            } catch (_e) {
                session.sections.default = [];
            }
        },

        _reloadMySvgsData: async function (session) {
            if (typeof window.SvgCommunityClient === 'undefined') {
                session.sections.mine = [];
                return;
            }
            try {
                const list = await window.SvgCommunityClient.listLocalSvgs();
                if (session.closed) return;
                const entries = (Array.isArray(list) ? list : []).map((it) => Object.assign({}, it, {
                    _key: 'mine:' + it.id,
                    kind: 'smartsvg',
                    source: 'mine'
                }));
                session.sections.mine = entries;

                await Promise.all(entries.map((entry) => {
                    if (session.svgByKey[entry._key]) return Promise.resolve();
                    return window.SvgCommunityClient.loadLocalSvg(entry.id)
                        .then((rec) => {
                            session.svgByKey[entry._key] = (rec && rec.svgCode) ? rec.svgCode : '';
                            if (rec && rec.description) entry.description = rec.description;
                            if (rec && rec.author) entry.author = rec.author;
                        })
                        .catch(() => { session.svgByKey[entry._key] = ''; });
                }));

                const profile = await window.SvgCommunityClient.loadProfile();
                if (profile && profile.hasCreatorKey) {
                    const online = await window.SvgCommunityClient.fetchMyOnlineWidgets(false, profile);
                    const map = Object.create(null);
                    online.forEach((o) => { if (o && o.id) map[o.id] = o; });
                    session.onlineStatusById = map;
                }
            } catch (_e) {
                if (!Array.isArray(session.sections.mine)) session.sections.mine = [];
            }
        },

        _loadCommunityManifest: async function (session, force) {
            if (typeof window.SvgCommunityClient === 'undefined') {
                session.communityLoaded = true;
                session.sections.community = [];
                return;
            }
            try {
                const res = await window.SvgCommunityClient.fetchManifest(!!force);
                if (session.closed) return;
                const raw = (res && Array.isArray(res.items)) ? res.items : [];
                session.sections.community = raw.map((it) => Object.assign({}, it, {
                    _key: 'community:' + it.id,
                    kind: 'smartsvg',
                    source: 'community'
                }));
                session.communityOffline = !!(res && res.offline);
                session.communityError = (res && res.error) ? res.error : '';
            } catch (_e) {
                session.communityOffline = true;
                session.communityError = 'offline';
                session.sections.community = [];
            } finally {
                session.communityLoaded = true;
            }
        },

        _syncNoticeBar: function (session) {
            const bar = session.refs.noticeBar;
            if (!bar) return;
            if (session.communityOffline) {
                bar.hidden = false;
                bar.textContent = 'Community SmartSVG Widgets are currently unreachable (' + (session.communityError || 'offline') + '). Default Building Blocks, My SmartSVG Widgets, and Built-in SmartSVG Widgets remain available.';
            } else {
                bar.hidden = true;
                bar.textContent = '';
            }
        },

        _refreshCommunity: async function (session) {
            if (typeof window.SvgCommunityClient === 'undefined') return;
            if (session.refs.refreshBtn) session.refs.refreshBtn.disabled = true;
            try {
                await this._loadCommunityManifest(session, true);
                if (session.closed) return;
                this._syncNoticeBar(session);
                this._renderCategoryPills(session);
                this._renderShowcase(session);
            } finally {
                if (session.refs.refreshBtn) session.refs.refreshBtn.disabled = false;
            }
        },

        _restoreMyCreations: async function (session) {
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
                if (session.closed) return;
                this._renderCategoryPills(session);
                this._renderShowcase(session);
                if (typeof CustomDialog !== 'undefined' && CustomDialog.alert) {
                    await CustomDialog.alert(
                        'Found ' + summary.total + ' shared creation(s). Restored ' + summary.restored + ' new, updated ' + summary.updated + ', skipped ' + summary.skipped + ' already up to date.',
                        'Restore Complete'
                    );
                }
            } catch (err) {
                if (typeof CustomDialog !== 'undefined' && CustomDialog.alert) {
                    await CustomDialog.alert('Restore failed: ' + (err && err.message ? err.message : String(err)), 'Restore Failed');
                }
            } finally {
                if (session.refs.restoreBtn) session.refs.restoreBtn.disabled = false;
            }
        },

        _getAllEntries: function (session) {
            return []
                .concat(session.sections['building-blocks'] || [])
                .concat(session.sections.mine || [])
                .concat(session.sections.default || [])
                .concat(session.sections.community || []);
        },

        _renderCategoryPills: function (session) {
            const catBar = session.refs.catBar;
            if (!catBar) return;
            catBar.innerHTML = '';

            const allEntries = this._getAllEntries(session);
            const buildingCount = (session.sections['building-blocks'] || []).length;
            const smartCounts = Object.create(null);

            const smartSources = ['mine', 'default', 'community'];
            for (let s = 0; s < smartSources.length; s++) {
                const list = session.sections[smartSources[s]] || [];
                for (let i = 0; i < list.length; i++) {
                    const cats = getEntryCategories(list[i]);
                    for (let j = 0; j < cats.length; j++) {
                        const c = cats[j];
                        if (c === DEFAULT_CATEGORY) continue;
                        smartCounts[c] = (smartCounts[c] || 0) + 1;
                    }
                }
            }

            const sortedCats = Object.keys(smartCounts).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
            const pills = [
                { name: 'All', count: allEntries.length },
                { name: DEFAULT_CATEGORY, count: buildingCount }
            ];
            sortedCats.forEach((c) => {
                pills.push({ name: c, count: smartCounts[c] });
            });

            if (session.activeCategory !== 'All'
                && session.activeCategory !== DEFAULT_CATEGORY
                && !smartCounts[session.activeCategory]) {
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
                    this._renderShowcase(session);
                });

                catBar.appendChild(btn);
            });
        },

        _filterSectionEntries: function (session, sectionKey) {
            const raw = session.sections[sectionKey] || [];
            const q = session.searchQuery;
            const activeCat = session.activeCategory;

            const filtered = raw.filter((entry) => {
                const cats = getEntryCategories(entry);
                if (activeCat !== 'All' && cats.indexOf(activeCat) === -1) {
                    return false;
                }
                if (!q) return true;
                const haystack = [
                    entry.name || '',
                    entry.widgetType || '',
                    entry.id || '',
                    entry.author || '',
                    entry.description || '',
                    cats.join(' '),
                    Array.isArray(entry.tags) ? entry.tags.join(' ') : ''
                ].join(' ').toLowerCase();
                return haystack.indexOf(q) !== -1;
            });

            if (sectionKey === 'community') {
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

        _resolveCardBadge: function (session, entry) {
            if (entry.source === 'community') {
                return { text: 'v' + (entry.version || 1), cls: 'is-community' };
            }
            if (entry.source === 'mine') {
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

        _renderShowcase: function (session) {
            const scroll = session.refs.scroll;
            if (!scroll || session.closed) return;

            const prevScrollTop = scroll.scrollTop;
            teardownPreviews(session);
            session.renderToken += 1;
            const myToken = session.renderToken;
            scroll.innerHTML = '';

            const allEntries = this._getAllEntries(session);
            const totalCount = allEntries.length;
            const isFiltered = session.activeCategory !== 'All' || session.searchQuery.length > 0;

            const filteredBySection = Object.create(null);
            let matchedCount = 0;
            SECTION_DEFS.forEach((sec) => {
                const list = this._filterSectionEntries(session, sec.key);
                filteredBySection[sec.key] = list;
                matchedCount += list.length;
            });

            if (session.refs.countEl) {
                if (!isFiltered) {
                    session.refs.countEl.textContent = totalCount + (totalCount === 1 ? ' widget' : ' widgets');
                } else {
                    session.refs.countEl.textContent = matchedCount + ' of ' + totalCount + ' widgets';
                }
            }

            if (matchedCount === 0 && isFiltered) {
                const empty = document.createElement('div');
                empty.className = 'svg-gallery-status';
                empty.textContent = 'No widgets match the selected category or search filter.';
                scroll.appendChild(empty);
                this._syncGalleryFooterSelection(session);
                return;
            }

            const canvasBackdrop = getBackdropStyle();
            const self = this;

            if (typeof IntersectionObserver !== 'undefined') {
                session.communityObserver = new IntersectionObserver((records) => {
                    for (let i = 0; i < records.length; i++) {
                        const rec = records[i];
                        if (!rec.isIntersecting) continue;
                        session.communityObserver.unobserve(rec.target);
                        if (typeof rec.target._hydrateCommunityPreview === 'function') {
                            rec.target._hydrateCommunityPreview();
                        }
                    }
                }, { root: scroll, rootMargin: '240px 0px' });
            }

            let renderedSections = 0;

            SECTION_DEFS.forEach((secDef) => {
                const entries = filteredBySection[secDef.key] || [];
                const showEmptyUnfiltered = !isFiltered && (secDef.key === 'mine' || secDef.key === 'community');
                if (entries.length === 0 && !showEmptyUnfiltered) {
                    return;
                }

                const sectionEl = document.createElement('section');
                sectionEl.className = 'widget-gallery-section';
                sectionEl.setAttribute('data-gallery-section', secDef.key);
                if (renderedSections > 0) {
                    sectionEl.classList.add('has-separator');
                }
                renderedSections += 1;

                const header = document.createElement('div');
                header.className = 'widget-gallery-section-header';

                const hIcon = document.createElement('i');
                hIcon.className = 'ph-bold ' + secDef.icon;
                hIcon.setAttribute('aria-hidden', 'true');

                const hTitle = document.createElement('span');
                hTitle.className = 'widget-gallery-section-title';
                hTitle.textContent = secDef.title;

                const hCount = document.createElement('span');
                hCount.className = 'svg-gallery-source-count';
                hCount.textContent = String(entries.length);

                header.appendChild(hIcon);
                header.appendChild(hTitle);
                header.appendChild(hCount);
                sectionEl.appendChild(header);

                if (entries.length === 0) {
                    const msg = document.createElement('div');
                    msg.className = 'widget-gallery-section-empty';
                    if (secDef.key === 'mine') {
                        msg.textContent = 'No personal SmartSVGs saved yet. Create one in SmartSVG Studio or click Restore Online.';
                    } else if (!session.communityLoaded) {
                        msg.textContent = 'Loading Community SmartSVG Widgets...';
                    } else if (session.communityOffline) {
                        msg.textContent = 'Community SmartSVG Widgets are currently offline.';
                    } else {
                        msg.textContent = 'No Community SmartSVG Widgets published yet.';
                    }
                    sectionEl.appendChild(msg);
                    scroll.appendChild(sectionEl);
                    return;
                }

                const grid = document.createElement('div');
                grid.className = 'svg-gallery-grid';
                grid.setAttribute('role', 'listbox');
                grid.setAttribute('aria-multiselectable', 'true');
                grid.setAttribute('aria-label', secDef.title);

                // Attach section and grid to the live DOM before mounting widgets or SVGs
                // so getElementById, getBBox, and getCTM measure connected elements.
                sectionEl.appendChild(grid);
                scroll.appendChild(sectionEl);

                entries.forEach((entry) => {
                    const built = self._buildCard(session, entry, canvasBackdrop, myToken);
                    grid.appendChild(built.card);
                    if (typeof built.mount === 'function') {
                        built.mount();
                    }
                });
            });

            if (session.scaledHosts.length > 0 && typeof ResizeObserver !== 'undefined') {
                session.resizeObserver = new ResizeObserver(() => {
                    schedulePreviewScale(session);
                });
                session.resizeObserver.observe(scroll);
            }
            schedulePreviewScale(session);

            if (prevScrollTop > 0) {
                scroll.scrollTop = prevScrollTop;
            }
            this._syncGalleryFooterSelection(session);
        },

        _buildCard: function (session, entry, canvasBackdrop, myToken) {
            const self = this;
            const cats = getEntryCategories(entry);

            const card = document.createElement('button');
            card.type = 'button';
            card.className = 'svg-gallery-card';
            card.setAttribute('data-wg-key', entry._key);
            card.setAttribute('role', 'option');
            const isSelected = !!(session.selectedKeys && session.selectedKeys.has(entry._key));
            card.classList.toggle('is-selected', isSelected);
            card.setAttribute('aria-selected', isSelected ? 'true' : 'false');
            if (entry.description) card.title = entry.description;

            const stage = document.createElement('span');
            stage.className = 'svg-gallery-stage';
            stage.style.background = canvasBackdrop;

            if (typeof DsCardCheck !== 'undefined') DsCardCheck.mount(stage);

            const badgeInfo = this._resolveCardBadge(session, entry);
            if (badgeInfo) {
                const badge = document.createElement('span');
                badge.className = 'svg-gallery-stage-badge ' + badgeInfo.cls;
                badge.textContent = badgeInfo.text;
                stage.appendChild(badge);
            }

            if (entry.source === 'mine') {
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

            let mount = null;

            if (entry.kind === 'default-widget') {
                mount = () => {
                    if (session.closed || myToken !== session.renderToken) return;
                    mountDefaultWidgetPreview(stage, entry, session);
                };
            } else {
                const widgetBox = document.createElement('span');
                widgetBox.className = 'svg-gallery-widget-box';
                applyChrome(widgetBox);

                const previewHost = document.createElement('span');
                previewHost.className = 'svg-gallery-preview-host';
                widgetBox.appendChild(previewHost);
                stage.appendChild(widgetBox);

                const attachMounted = (svgText) => {
                    if (session.closed || myToken !== session.renderToken) return;
                    if (typeof SvgGallery === 'undefined' || typeof SvgGallery.mountSvgIntoHost !== 'function') return;
                    const mountedInfo = SvgGallery.mountSvgIntoHost(previewHost, svgText, session);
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

                mount = () => {
                    if (session.closed || myToken !== session.renderToken) return;
                    if (session.svgByKey[entry._key]) {
                        attachMounted(session.svgByKey[entry._key]);
                    } else if (entry.source === 'community' && typeof window.SvgCommunityClient !== 'undefined') {
                        previewHost.textContent = '...';
                        const hydrate = () => {
                            if (session.closed || myToken !== session.renderToken) return;
                            if (session.svgByKey[entry._key]) {
                                attachMounted(session.svgByKey[entry._key]);
                                return;
                            }
                            window.SvgCommunityClient.fetchCommunitySvg(entry.id, false)
                                .then((data) => {
                                    session.svgByKey[entry._key] = (data && data.svg) ? data.svg : '';
                                    if (!session.closed && session.selectedKeys.has(entry._key)) this._syncGalleryFooterSelection(session);
                                    attachMounted(session.svgByKey[entry._key]);
                                })
                                .catch(() => {
                                    if (!session.closed && myToken === session.renderToken) {
                                        previewHost.textContent = '';
                                    }
                                });
                        };
                        if (session.communityObserver) {
                            card._hydrateCommunityPreview = hydrate;
                            session.communityObserver.observe(card);
                        } else {
                            hydrate();
                        }
                    }
                };
            }

            const nameEl = document.createElement('span');
            nameEl.className = 'svg-gallery-name';
            nameEl.textContent = entry.name || entry.id;

            card.appendChild(stage);
            card.appendChild(nameEl);

            if (entry.source === 'community' && entry.author) {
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

            card.addEventListener('click', (ev) => {
                if (ev.detail > 1) return;
                self._toggleCardSelection(session, entry._key, !!ev.shiftKey);
            });
            card.addEventListener('dblclick', (ev) => {
                ev.preventDefault();
                if (!session.selectedKeys) session.selectedKeys = new Set();
                session.selectedKeys.add(entry._key);
                session.anchorKey = entry._key;
                self._paintSelection(session);
                self._syncGalleryFooterSelection(session);
                void self._applySelected(session);
            });

            return { card: card, mount: mount };
        },

        _deleteLocalCard: async function (session, entry) {
            if (!entry || typeof window.SvgCommunityClient === 'undefined') return;
            if (typeof CustomDialog !== 'undefined' && typeof CustomDialog.confirm === 'function') {
                const ok = await CustomDialog.confirm('Remove "' + (entry.name || entry.id) + '" from My SmartSVGs?', 'Remove Personal SmartSVG');
                if (!ok) return;
            }
            await window.SvgCommunityClient.deleteLocalSvg(entry.id);
            delete session.svgByKey[entry._key];
            if (session.selectedKeys) session.selectedKeys.delete(entry._key);
            if (session.anchorKey === entry._key) session.anchorKey = '';
            await this._reloadMySvgsData(session);
            if (session.closed) return;
            this._renderCategoryPills(session);
            this._renderShowcase(session);
        },

        _paintSelection: function (session) {
            if (!session || !session.refs.scroll) return;
            const cards = session.refs.scroll.querySelectorAll('[data-wg-key]');
            for (let i = 0; i < cards.length; i++) {
                const selected = !!(session.selectedKeys && session.selectedKeys.has(cards[i].getAttribute('data-wg-key')));
                cards[i].classList.toggle('is-selected', selected);
                cards[i].setAttribute('aria-selected', selected ? 'true' : 'false');
            }
        },

        _selectedCount: function (session) {
            return (session && session.selectedKeys) ? session.selectedKeys.size : 0;
        },

        _selectedEntries: function (session) {
            const out = [];
            if (!session || !session.selectedKeys || !session.selectedKeys.size) return out;
            const all = this._getAllEntries(session);
            for (let i = 0; i < all.length; i++) {
                if (session.selectedKeys.has(all[i]._key)) out.push(all[i]);
            }
            return out;
        },

        _toggleCardSelection: function (session, key, shiftKey) {
            if (!session || !key) return;
            if (!session.selectedKeys) session.selectedKeys = new Set();
            const cards = (session.refs && session.refs.scroll)
                ? session.refs.scroll.querySelectorAll('[data-wg-key]')
                : [];
            const keys = [];
            for (let i = 0; i < cards.length; i++) keys.push(cards[i].getAttribute('data-wg-key'));
            const index = keys.indexOf(key);
            const anchor = keys.indexOf(session.anchorKey);
            if (typeof DsCardCheck !== 'undefined' && index >= 0) {
                DsCardCheck.handleToggle({ shiftKey: !!shiftKey }, keys, index, function (itemKey) {
                    return session.selectedKeys.has(itemKey);
                }, function (itemKey, on) {
                    if (!itemKey) return;
                    if (on) session.selectedKeys.add(itemKey);
                    else session.selectedKeys.delete(itemKey);
                }, anchor, function (next) {
                    session.anchorKey = keys[next] || '';
                });
            }
            this._paintSelection(session);
            this._syncGalleryFooterSelection(session);
        },

        _selectAllVisible: function (session) {
            if (!session || !session.refs || !session.refs.scroll) return;
            if (!session.selectedKeys) session.selectedKeys = new Set();
            const cards = session.refs.scroll.querySelectorAll('[data-wg-key]');
            for (let i = 0; i < cards.length; i++) {
                const key = cards[i].getAttribute('data-wg-key');
                if (key) session.selectedKeys.add(key);
            }
            if (cards.length) session.anchorKey = cards[0].getAttribute('data-wg-key') || session.anchorKey;
            this._paintSelection(session);
            this._syncGalleryFooterSelection(session);
        },

        _clearSelection: function (session) {
            if (!session || !session.selectedKeys) return;
            session.selectedKeys.clear();
            session.anchorKey = '';
            this._paintSelection(session);
            this._syncGalleryFooterSelection(session);
        },

        _syncGalleryFooterSelection: function (session) {
            if (!session || !session.refs) return;
            const count = this._selectedCount(session);
            if (session.refs.addBtn && !session._placing) {
                session.refs.addBtn.disabled = count === 0;
                session.refs.addBtn.textContent = 'Add Selected to Canvas (' + count + ')';
            }
            if (!session.refs.infoTitle || !session.refs.infoDesc) return;
            SvgGallery.showSetupAction(session, null);
            if (count === 0) {
                session.refs.infoTitle.textContent = 'Click cards to select widgets. Double-click adds the current selection.';
                session.refs.infoDesc.textContent = 'One widget is placed in the center, on top of the page. Several widgets fill the open spots.';
                return;
            }
            if (count === 1) {
                const only = this._selectedEntries(session)[0];
                if (!only) {
                    session.refs.infoTitle.textContent = '1 widget selected';
                    session.refs.infoDesc.textContent = '';
                    return;
                }
                const cats = getEntryCategories(only);
                const authorPart = only.author ? (' - by ' + only.author) : '';
                const verPart = only.version ? (' (v' + only.version + ')') : '';
                session.refs.infoTitle.textContent = only.name + verPart + authorPart + (cats.length ? ' [' + cats.join(', ') + ']' : '');
                session.refs.infoDesc.textContent = only.description || '';
                SvgGallery.showSetupAction(session, session.svgByKey[only._key]);
                return;
            }
            session.refs.infoTitle.textContent = count + ' widgets selected';
            session.refs.infoDesc.textContent = 'They are placed in open spots on this page. Widgets that do not fit continue on the next pages.';
        },

        _ensurePlacement: function () {
            if (typeof AutoWidgetGallery !== 'undefined' && typeof AutoWidgetGallery.place === 'function') {
                return Promise.resolve();
            }
            if (typeof WidgetScriptLoader === 'undefined' || typeof WidgetScriptLoader.loadScript !== 'function') {
                return Promise.reject(new Error('Widget placement is unavailable.'));
            }
            return WidgetScriptLoader.loadScript('scripts/auto-widget-gallery.js');
        },

        _defaultWidgetName: function (entry) {
            const label = (entry && entry.name) ? String(entry.name) : ((entry && entry.widgetType) ? entry.widgetType : 'Widget');
            return 'New ' + label;
        },

        _resolveSvgText: async function (session, entry) {
            let svgText = (session && session.svgByKey && session.svgByKey[entry._key]) || '';
            if (svgText) {
                if (entry.source === 'community' && typeof window.SvgCommunityClient !== 'undefined') {
                    void window.SvgCommunityClient.fetchCommunitySvg(entry.id, true).catch(() => {});
                }
                return svgText;
            }
            try {
                if (entry.source === 'default' && typeof SmartSvgWidget !== 'undefined' && typeof SmartSvgWidget.fetchPresetSvg === 'function') {
                    svgText = await SmartSvgWidget.fetchPresetSvg(entry.file);
                } else if (entry.source === 'community' && typeof window.SvgCommunityClient !== 'undefined') {
                    const data = await window.SvgCommunityClient.fetchCommunitySvg(entry.id, true);
                    svgText = data && data.svg ? data.svg : '';
                } else if (entry.source === 'mine' && typeof window.SvgCommunityClient !== 'undefined') {
                    const rec = await window.SvgCommunityClient.loadLocalSvg(entry.id);
                    svgText = rec && rec.svgCode ? rec.svgCode : '';
                }
            } catch (_e) {
                svgText = '';
            }
            if (svgText && session && session.svgByKey) session.svgByKey[entry._key] = svgText;
            return svgText || '';
        },

        _entryToPlaceSpec: async function (session, entry) {
            if (!entry) return null;
            if (entry.kind === 'default-widget') {
                if (!entry.widgetType) return null;
                return {
                    type: entry.widgetType,
                    tile: '1x1',
                    name: this._defaultWidgetName(entry),
                    keepSize: true,
                    overrides: {},
                    bindings: {}
                };
            }
            const svgText = await this._resolveSvgText(session, entry);
            if (!svgText) return null;
            const name = (entry.name && String(entry.name).trim()) ? String(entry.name).trim() : 'SmartSVG';
            return {
                type: 'smartsvg',
                tile: '1x1',
                name: name,
                keepSize: true,
                overrides: {
                    svgCode: svgText,
                    svgPreset: entry.source === 'default' ? String(entry.id || '') : ''
                },
                bindings: {}
            };
        },

        _applySelected: async function (session) {
            if (!session || session._placing || session.closed) return;
            const entries = this._selectedEntries(session);
            if (!entries.length) return;
            session._placing = true;
            if (session.refs.addBtn) {
                session.refs.addBtn.disabled = true;
                session.refs.addBtn.textContent = 'Adding...';
            }
            try {
                await this._ensurePlacement();
                if (session.closed) return;
                const specs = [];
                for (let i = 0; i < entries.length; i++) {
                    const spec = await this._entryToPlaceSpec(session, entries[i]);
                    if (session.closed) return;
                    if (spec) specs.push(spec);
                }
                if (!specs.length) {
                    session._placing = false;
                    if (typeof CustomDialog !== 'undefined' && CustomDialog.alert) {
                        await CustomDialog.alert('Those widgets could not be loaded. Try again in a moment.', 'Widget Gallery');
                    }
                    if (!session.closed) this._syncGalleryFooterSelection(session);
                    return;
                }
                if (typeof AutoWidgetGallery === 'undefined' || typeof AutoWidgetGallery.place !== 'function') {
                    throw new Error('Widget placement is unavailable.');
                }
                AutoWidgetGallery.place(specs, {
                    historyLabel: 'Widget Gallery',
                    selectCreated: true,
                    centerSingle: specs.length === 1
                });
                if (typeof DialogHost !== 'undefined') DialogHost.close(GALLERY_HOST_ID);
            } catch (err) {
                session._placing = false;
                console.error('[WidgetGallery] Add failed:', err);
                if (!session.closed && typeof CustomDialog !== 'undefined' && CustomDialog.alert) {
                    await CustomDialog.alert('Could not add the selected widgets.', 'Widget Gallery');
                }
                if (!session.closed) this._syncGalleryFooterSelection(session);
            }
        }
    };

    window.WidgetGallery = WidgetGallery;
})();
