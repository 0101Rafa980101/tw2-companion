define('two/ui', [
    'conf/conf',
    'conf/cdn',
    'two/ready'
], function (
    conf,
    cdnConf,
    ready
) {
    const interfaceOverflow = {};
    const templates = {};
    let initialized = false;
    let $menu;

    const $head = document.querySelector('head');
    const httpService = injector.get('httpService');
    const templateManagerService = injector.get('templateManagerService');
    const $templateCache = injector.get('$templateCache');

    templateManagerService.load = function (templateName, onSuccess, opt_onError) {
        let path;

        const success = function (data, status, headers, config) {
            $templateCache.put(path.substr(1), data);

            if (angular.isFunction(onSuccess)) {
                onSuccess(data, status, headers, config);
            }

            if (!$rootScope.$$phase) {
                $rootScope.$apply();
            }
        };

        const error = function (data, status, headers, config) {
            if (angular.isFunction(opt_onError)) {
                opt_onError(data, status, headers, config);
            }
        };

        if (0 !== templateName.indexOf('!')) {
            path = conf.TEMPLATE_PATH_EXT.join(templateName);
        } else {
            path = templateName.substr(1);
        }

        if ($templateCache.get(path.substr(1))) {
            success($templateCache.get(path.substr(1)), 304);
        } else {
            if (cdnConf.versionMap[path]) {
                httpService.get(path, success, error);
            } else {
                success(templates[path], 304);
            }
        }
    };

    // what each button of the menu is, by the label used by the modules.
    const SECTIONS = {
        automatic: 0,
        war: 1,
        info: 1,
        options: 0
    };
    const MENU = {
        Farmer: ['automatic', 'farmOverflow'],
        Builder: ['automatic', 'builderQueue'],
        Recruiter: ['automatic', 'unitRecruiter'],
        Balancer: ['automatic', 'resourceBalancer'],
        Collector: ['automatic', 'autoCollector'],
        AutoMinter: ['automatic', 'autoMinter'],
        ___spy_recruiter_title: ['automatic', '___spy_recruiter_id'],
        SafeTroops: ['automatic', 'safeTroops'],
        Planner: ['war', false],
        Commander: ['war', 'commandQueue'],
        AttackView: ['war', false],
        Alerts: ['war', 'attackAlert'],
        Now: ['info', false],
        Overview: ['info', false],
        Targets: ['info', false],
        History: ['info', false],
        Minimap: ['info', false],
        Roles: ['options', false],
        Limits: ['options', false],
        Backup: ['options', false],
        News: ['options', false],
        About: ['options', false]
    };
    const items = {};
    const sections = {};
    let $container;
    let $title;
    let $stopAll;
    let $count;
    let $attacks;

    const createElement = function (className, $parent) {
        const $element = document.createElement('div');
        $element.className = className;
        $parent.appendChild($element);

        return $element;
    };

    const text = function (key) {
        return $filter('i18n')(key, $rootScope.loc.ale, 'menu');
    };

    const getModule = function (label) {
        const id = MENU[label] && MENU[label][1];

        try {
            return id ? require('two/' + id) : false;
        } catch (e) {
            return false;
        }
    };

    const isRunning = function (label) {
        const module = getModule(label);

        return !!module && module.isRunning();
    };

    /**
     * Everything that plays for the user. The alerts only show information.
     */
    const getActive = function () {
        return Object.keys(items).filter((label) => label !== 'Alerts' && isRunning(label));
    };

    const getLimits = function () {
        try {
            const limits = require('two/limits');

            return limits.isInitialized() && limits;
        } catch (e) {
            return false;
        }
    };

    const updateMenu = function () {
        const active = getActive();
        const limits = getLimits();
        const paused = limits ? limits.getStatus().paused.length : 0;

        for (const id in sections) {
            sections[id].$title.innerText = text('section_' + id);
        }

        for (const label in items) {
            const item = items[label];

            item.$label.innerText = interfaceOverflow.getName(label);
            item.$button.title = MENU[label] ? text(label.toLowerCase() + '_hint') : '';

            if (item.$switch) {
                item.$switch.classList.toggle('on', isRunning(label));
                item.$switch.title = text(isRunning(label) ? 'turn_off' : 'turn_on');
            }
        }

        $title.innerText = active.length ? active.length + ' ' + text('active') : text(paused ? 'paused' : 'none_active');
        $stopAll.innerText = text('stop_all');
        $stopAll.title = text('stop_all_hint');
        $stopAll.classList.toggle('disabled', !active.length && !paused);
        $count.innerText = active.length;
        $count.style.display = active.length ? 'block' : 'none';
    };

    const stopModule = function (module) {
        module.stop();

        if (module.secondVillage) {
            module.secondVillage.stop();
        }
    };

    /**
     * Stop everything that plays for the user.
     */
    interfaceOverflow.stopAll = function () {
        const limits = getLimits();

        if (limits) {
            limits.forgetPaused();
        }

        getActive().forEach(function (label) {
            stopModule(getModule(label));
        });

        updateMenu();
    };

    interfaceOverflow.init = function () {
        if (initialized) {
            return false;
        }

        const $wrapper = document.querySelector('#wrapper');

        $container = createElement('two-menu-container', $wrapper);

        const $mainButton = createElement('two-main-button', $container);
        $mainButton.style.display = 'none';
        $count = createElement('two-badge', $mainButton);
        $attacks = createElement('two-badge attacks', $mainButton);
        $attacks.style.display = 'none';

        $menu = createElement('two-menu', $container);

        const $head = createElement('two-menu-head', $menu);
        $title = createElement('two-menu-title', $head);
        $stopAll = createElement('two-stop-all', $head);

        const $columns = createElement('two-menu-columns', $menu);
        const columns = [
            createElement('two-menu-column', $columns),
            createElement('two-menu-column', $columns)
        ];

        for (const id in SECTIONS) {
            const $section = createElement('two-menu-section', columns[SECTIONS[id]]);

            sections[id] = {
                $section: $section,
                $title: createElement('two-section-title', $section)
            };
        }

        // a click keeps the menu open.
        $mainButton.addEventListener('click', function () {
            $container.classList.toggle('open');
        });
        $container.addEventListener('mouseenter', updateMenu);
        $stopAll.addEventListener('click', interfaceOverflow.stopAll);

        initialized = true;
        interfaceOverflow.addStyle('___overflow_css_style');

        ready(function () {
            $mainButton.style.display = 'block';
            updateMenu();
        }, ['map']);
    };

    interfaceOverflow.addTemplate = function (path, data) {
        templates[path] = data;
    };

    interfaceOverflow.addStyle = function (styles) {
        const $style = document.createElement('style');
        $style.type = 'text/css';
        $style.appendChild(document.createTextNode(styles));
        $head.appendChild($style);
    };

    /**
     * Same as a click in the menu.
     */
    interfaceOverflow.open = function (label) {
        if (items[label]) {
            items[label].$button.click();
        }
    };

    /**
     * Name of the module in the language of the game.
     */
    /**
     * Labels of what is on, the alerts too.
     */
    interfaceOverflow.getRunning = function () {
        return Object.keys(items).filter(isRunning);
    };

    interfaceOverflow.isRunning = isRunning;

    /**
     * Everything that can be turned on and off.
     */
    interfaceOverflow.getModules = function () {
        return Object.keys(MENU).filter((label) => items[label] && getModule(label)).map((label) => ({
            label: label,
            name: interfaceOverflow.getName(label),
            on: isRunning(label)
        }));
    };

    interfaceOverflow.stop = function (label) {
        const module = getModule(label);

        if (!module || !module.isRunning()) {
            return false;
        }

        stopModule(module);
        updateMenu();

        return true;
    };

    interfaceOverflow.start = function (label) {
        const module = getModule(label);

        if (!module || module.isRunning()) {
            return false;
        }

        module.start();
        updateMenu();

        return true;
    };

    interfaceOverflow.getName = function (label) {
        return MENU[label] ? text(label.toLowerCase()) : label;
    };

    interfaceOverflow.addMenuButton = function (label, order) {
        const id = MENU[label] ? MENU[label][0] : 'options';
        const $button = createElement('btn-border btn-orange button', sections[id].$section);
        const $label = createElement('two-label', $button);
        const position = Object.keys(MENU).indexOf(label);

        $button.style.order = position === -1 ? order : position;

        items[label] = {
            $button: $button,
            $label: $label
        };

        if (MENU[label] && MENU[label][1]) {
            const $switch = createElement('two-switch', $button);

            items[label].$switch = $switch;

            // the button of the collector already turns it on and off.
            if (label !== 'Collector') {
                $switch.addEventListener('click', function (event) {
                    const module = getModule(label);

                    event.stopPropagation();

                    if (module) {
                        isRunning(label) ? module.stop() : module.start();
                    }

                    updateMenu();
                });
            }

            // modules change the color of their button when they start or stop.
            new MutationObserver(updateMenu).observe($button, {
                attributes: true,
                attributeFilter: ['class']
            });
        }

        updateMenu();

        return $button;
    };

    /**
     * Attacks on the way, in the main button.
     */
    interfaceOverflow.setAttacks = function (amount, noble) {
        $attacks.innerText = amount;
        $attacks.title = amount + ' ' + text('attacks');
        $attacks.style.display = amount ? 'block' : 'none';
        $attacks.classList.toggle('noble', noble);
    };

    interfaceOverflow.isInitialized = function () {
        return initialized;
    };

    return interfaceOverflow;
});

require([
    'two/ui'
], function (interfaceOverflow) {
    if (interfaceOverflow.isInitialized()) {
        return false;
    }

    interfaceOverflow.init();
});
