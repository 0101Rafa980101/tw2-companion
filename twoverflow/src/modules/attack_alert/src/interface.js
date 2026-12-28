define('two/attackAlert/ui', [
    'two/moduleWindow',
    'two/attackAlert',
    'two/attackAlert/settings',
    'two/attackAlert/settings/map',
    'two/attackAlert/defense',
    'two/attackAlert/fakes',
    'two/commandQueue',
    'two/ui',
    'two/utils',
    'helper/time',
    'queues/EventQueue'
], function (
    moduleWindow,
    attackAlert,
    SETTINGS,
    SETTINGS_MAP,
    getDefense,
    guessFakes,
    commandQueue,
    interfaceOverflow,
    utils,
    timeHelper,
    eventQueue
) {
    const formatTime = function (ms) {
        return timeHelper.readableSeconds(Math.max(0, Math.round(ms / 1000)));
    };

    const updateAttacks = function ($scope) {
        const attacks = attackAlert.getAttacks();
        const guesses = guessFakes(attacks);

        $scope.alarm = attackAlert.isAlarmOn();
        $scope.commanderOff = !commandQueue.isRunning() && commandQueue.getWaitingCommands().length > 0;
        $scope.attacks = attacks.map(function (attack) {
            const open = $scope.openAttack === attack.id;
            const defense = open && getDefense(attack);

            if (defense) {
                defense.villages.forEach(function (village) {
                    village.eta = formatTime(village.spare);
                    village.leave = utils.formatDate(Date.now() + village.spare, 'HH:mm:ss');
                });
            }

            return Object.assign({
                eta: formatTime(attack.arrive - Date.now()),
                open: open,
                defense: defense,
                guess: guesses[attack.id]
            }, attack);
        });
    };

    const updateBadge = function () {
        const attacks = attackAlert.getAttacks();

        interfaceOverflow.setAttacks(attacks.length, attacks.some((attack) => attack.noble));
    };

    return function () {
        eventQueue.register(eventTypeProvider.ATTACK_ALERT_UPDATE, updateBadge);
        // the attacks leave the list when they arrive.
        setInterval(updateBadge, 10000);

        moduleWindow({
            id: 'attack_alert',
            title: 'Alerts',
            order: 41,
            module: attackAlert,
            SETTINGS: SETTINGS,
            SETTINGS_MAP: SETTINGS_MAP,
            template: `___attack_alert_html_main`,
            style: '___attack_alert_css_style',
            start: eventTypeProvider.ATTACK_ALERT_START,
            stop: eventTypeProvider.ATTACK_ALERT_STOP,
            updates: {
                [eventTypeProvider.ATTACK_ALERT_UPDATE]: updateAttacks
            },
            refresh: 1000,
            extend: function ($scope) {
                $scope.test = attackAlert.test;
                $scope.stopAlarm = function () {
                    attackAlert.stopAlarm();
                    $scope.alarm = false;
                };
                $scope.startCommander = function () {
                    commandQueue.start();
                    updateAttacks($scope);
                };
                $scope.sendHelp = function (attack, village) {
                    getDefense.schedule(attack, village).then(function () {
                        $scope.helpError = false;
                    }, function () {
                        $scope.helpError = true;
                    }).then(function () {
                        updateAttacks($scope);
                        $scope.refresh();
                    });
                };
                $scope.toggleAttack = function (attack) {
                    $scope.openAttack = attack.open ? false : attack.id;
                    updateAttacks($scope);
                };
                updateAttacks($scope);
            }
        });
    };
});
