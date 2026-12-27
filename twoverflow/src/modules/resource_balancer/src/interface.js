define('two/resourceBalancer/ui', [
    'two/moduleWindow',
    'two/resourceBalancer',
    'two/resourceBalancer/settings',
    'two/resourceBalancer/settings/map',
    'two/utils'
], function (
    moduleWindow,
    resourceBalancer,
    SETTINGS,
    SETTINGS_MAP,
    utils
) {
    const updateLogs = function ($scope) {
        $scope.status = resourceBalancer.getStatus();
        $scope.lastCheck = $scope.status.last ? utils.formatDate($scope.status.last.time) : false;

        const player = modelDataService.getSelectedCharacter();
        const getName = function (villageId) {
            const village = player.getVillage(villageId);

            return village ? village.getName() : villageId;
        };

        $scope.logs = resourceBalancer.getLogs().map(function (log) {
            return {
                time: utils.formatDate(log.time),
                from: getName(log.from),
                to: getName(log.to),
                wood: log.wood,
                clay: log.clay,
                iron: log.iron
            };
        });
    };

    return function () {
        moduleWindow({
            id: 'resource_balancer',
            title: 'Balancer',
            order: 53,
            module: resourceBalancer,
            SETTINGS: SETTINGS,
            SETTINGS_MAP: SETTINGS_MAP,
            template: `___resource_balancer_html_main`,
            style: '___resource_balancer_css_style',
            start: eventTypeProvider.RESOURCE_BALANCER_START,
            stop: eventTypeProvider.RESOURCE_BALANCER_STOP,
            updates: {
                [eventTypeProvider.RESOURCE_BALANCER_SENT]: updateLogs
            },
            refresh: 5000,
            extend: updateLogs
        });
    };
});
