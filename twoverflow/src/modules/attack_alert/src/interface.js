define('two/attackAlert/ui', [
    'two/moduleWindow',
    'two/attackAlert',
    'two/attackAlert/settings',
    'two/attackAlert/settings/map',
    'two/attackAlert/defense',
    'two/ui',
    'helper/time',
    'queues/EventQueue'
], function (
    moduleWindow,
    attackAlert,
    SETTINGS,
    SETTINGS_MAP,
    getDefense,
    interfaceOverflow,
    timeHelper,
    eventQueue
) {
    const formatTime = function (ms) {
        return timeHelper.readableSeconds(Math.max(0, Math.round(ms / 1000)));
    };

    const updateAttacks = function ($scope) {
        $scope.attacks = attackAlert.getAttacks().map(function (attack) {
            const open = $scope.openAttack === attack.id;
            const defense = open && getDefense(attack);

            if (defense) {
                defense.villages.forEach(function (village) {
                    village.eta = formatTime(village.spare);
                });
            }

            return Object.assign({
                eta: formatTime(attack.arrive - Date.now()),
                open: open,
                defense: defense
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
                $scope.toggleAttack = function (attack) {
                    $scope.openAttack = attack.open ? false : attack.id;
                    updateAttacks($scope);
                };
                updateAttacks($scope);
            }
        });
    };
});
