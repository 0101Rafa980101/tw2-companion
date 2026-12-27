define('two/safeTroops/ui', [
    'two/moduleWindow',
    'two/safeTroops',
    'two/safeTroops/settings',
    'two/safeTroops/settings/map',
    'two/utils'
], function (
    moduleWindow,
    safeTroops,
    SETTINGS,
    SETTINGS_MAP,
    utils
) {
    const updateLogs = function ($scope) {
        const player = modelDataService.getSelectedCharacter();
        const getName = function (villageId) {
            const village = player.getVillage(villageId);

            return village ? village.getName() : '';
        };

        $scope.logs = safeTroops.getLogs().map(function (log) {
            return {
                time: utils.formatDate(log.time),
                village: getName(log.villageId),
                target: getName(log.targetId),
                type: log.type
            };
        });
    };

    return function () {
        moduleWindow({
            id: 'safe_troops',
            title: 'SafeTroops',
            order: 54,
            module: safeTroops,
            SETTINGS: SETTINGS,
            SETTINGS_MAP: SETTINGS_MAP,
            template: `___safe_troops_html_main`,
            style: '___safe_troops_css_style',
            start: eventTypeProvider.SAFE_TROOPS_START,
            stop: eventTypeProvider.SAFE_TROOPS_STOP,
            updates: {
                [eventTypeProvider.SAFE_TROOPS_UPDATE]: updateLogs
            },
            extend: updateLogs
        });
    };
});
