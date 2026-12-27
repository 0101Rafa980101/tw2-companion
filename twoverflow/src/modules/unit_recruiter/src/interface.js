define('two/unitRecruiter/ui', [
    'two/moduleWindow',
    'two/unitRecruiter',
    'two/unitRecruiter/settings',
    'two/unitRecruiter/settings/map',
    'two/unitRecruiter/units',
    'two/unitRecruiter/models',
    'two/utils'
], function (
    moduleWindow,
    unitRecruiter,
    SETTINGS,
    SETTINGS_MAP,
    UNITS,
    MODELS,
    utils
) {
    const updateLogs = function ($scope) {
        const player = modelDataService.getSelectedCharacter();

        $scope.logs = unitRecruiter.getLogs().map(function (log) {
            const village = player.getVillage(log.villageId);

            return {
                time: utils.formatDate(log.time),
                village: village ? village.getName() : log.villageId,
                unit: log.unit,
                amount: log.amount
            };
        });
    };

    return function () {
        moduleWindow({
            id: 'unit_recruiter',
            title: 'Recruiter',
            order: 52,
            module: unitRecruiter,
            SETTINGS: SETTINGS,
            SETTINGS_MAP: SETTINGS_MAP,
            template: `___unit_recruiter_html_main`,
            style: '___unit_recruiter_css_style',
            start: eventTypeProvider.UNIT_RECRUITER_START,
            stop: eventTypeProvider.UNIT_RECRUITER_STOP,
            updates: {
                [eventTypeProvider.UNIT_RECRUITER_JOB]: updateLogs
            },
            extend: function ($scope) {
                const units = modelDataService.getGameData().getUnitsObject();

                // some worlds don't have archers.
                $scope.units = UNITS.filter((unit) => units[unit]);
                $scope.profiles = [
                    {
                        prefix: 'first_',
                        group: SETTINGS.FIRST_GROUP
                    },
                    {
                        prefix: 'second_',
                        group: SETTINGS.SECOND_GROUP
                    }
                ];

                $scope.useModel = function (prefix, model) {
                    $scope.units.forEach(function (unit) {
                        $scope.settings[prefix + unit] = MODELS[model][unit] || 0;
                    });
                };

                $scope.getFood = function (prefix) {
                    return $scope.units.reduce(function (sum, unit) {
                        return sum + units[unit].food * (parseInt($scope.settings[prefix + unit], 10) || 0);
                    }, 0);
                };

                updateLogs($scope);
            }
        });
    };
});
