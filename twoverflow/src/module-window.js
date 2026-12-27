/**
 * Menu button and window shared by the simple modules: settings form,
 * start/stop button and green light while running.
 */
define('two/moduleWindow', [
    'two/ui',
    'two/Settings',
    'two/EventScope',
    'two/utils',
    'queues/EventQueue'
], function (
    interfaceOverflow,
    Settings,
    EventScope,
    utils,
    eventQueue
) {
    /**
     * @param {Object} config
     * @param {String} config.id Module id, also used in the translations.
     * @param {String} config.title
     * @param {Number} config.order Position in the menu.
     * @param {Object} config.module
     * @param {Object} config.SETTINGS
     * @param {Object} config.SETTINGS_MAP
     * @param {String} config.template
     * @param {String} config.style
     * @param {String} [config.start] Event triggered when the module starts.
     * @param {String} [config.stop] Event triggered when the module stops.
     * @param {Object} [config.updates] Handlers by event, called with the window scope.
     * @param {Function} [config.extend] Add the module data to the window scope.
     * @param {Number} [config.refresh] Interval to call "extend" again, in milliseconds.
     */
    return function (config) {
        const groupList = modelDataService.getGroupList();
        const windowId = 'twoverflow_' + config.id + '_window';
        const $button = interfaceOverflow.addMenuButton(config.title, config.order);
        const settings = config.module.getSettings ? config.module.getSettings() : null;
        let $scope;

        const setRunning = function (running) {
            $button.classList.toggle('btn-red', running);
            $button.classList.toggle('btn-orange', !running);

            if ($scope) {
                $scope.running = running;
            }
        };

        const text = function (key, module) {
            return $filter('i18n')(key, $rootScope.loc.ale, module || 'common');
        };

        const updateGroups = function () {
            $scope.groups = Settings.encodeList(groupList.getGroups(), {
                disabled: true,
                type: 'groups'
            });
        };

        const digest = function () {
            if (!$rootScope.$$phase) {
                $scope.$digest();
            }
        };

        const saveSettings = function () {
            for (const id in config.SETTINGS_MAP) {
                if (config.SETTINGS_MAP[id].inputType === 'readable_time' && !settings.valid('readable_time', $scope.settings[id])) {
                    return utils.notif('error', text('error_invalid_interval'));
                }
            }

            settings.setAll(settings.decode($scope.settings));
            utils.notif('success', text('settings_saved'));
        };

        const switchState = function () {
            if (config.module.isRunning()) {
                config.module.stop();
            } else {
                config.module.start();
            }
        };

        const buildWindow = function () {
            let timer;

            $scope = $rootScope.$new();
            $scope.SETTINGS = config.SETTINGS;
            $scope.settingsMap = config.SETTINGS_MAP;
            $scope.selectedTab = config.tab || 'settings';
            $scope.saveSettings = saveSettings;
            $scope.switchState = switchState;
            $scope.selectTab = function (tab) {
                $scope.selectedTab = tab;
            };

            if (config.module.isRunning) {
                $scope.running = config.module.isRunning();
            }

            if (settings) {
                settings.injectScope($scope);
                updateGroups();
            }

            // answers of the server arrive outside of angular.
            $scope.refresh = digest;

            const extend = function () {
                if (config.extend) {
                    config.extend($scope);
                }
            };

            extend();

            const eventScope = new EventScope(windowId, function () {
                clearInterval(timer);
            });

            if (settings) {
                eventScope.register(eventTypeProvider.GROUPS_CREATED, updateGroups, true);
                eventScope.register(eventTypeProvider.GROUPS_DESTROYED, updateGroups, true);
                eventScope.register(eventTypeProvider.GROUPS_UPDATED, updateGroups, true);
            }

            for (const event in config.updates || {}) {
                eventScope.register(event, function () {
                    config.updates[event]($scope);
                    digest();
                });
            }

            if (config.refresh) {
                timer = setInterval(function () {
                    extend();
                    digest();
                }, config.refresh);
            }

            windowManagerService.getScreenWithInjectedScope('!' + windowId, $scope);
        };

        $button.addEventListener('click', buildWindow);
        interfaceOverflow.addTemplate(windowId, config.template);

        if (config.style) {
            interfaceOverflow.addStyle(config.style);
        }

        if (config.start) {
            eventQueue.register(config.start, function () {
                setRunning(true);
                utils.notif('success', interfaceOverflow.getName(config.title) + ': ' + text('started'));
            });

            eventQueue.register(config.stop, function () {
                setRunning(false);
                utils.notif('success', interfaceOverflow.getName(config.title) + ': ' + text('stopped'));
            });

            setRunning(config.module.isRunning());
        }

        return buildWindow;
    };
});
