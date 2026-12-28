define('two/villageOverview/ui', [
    'two/moduleWindow',
    'two/villageOverview',
    'two/villageGoals',
    'two/utils',
    'helper/time'
], function (
    moduleWindow,
    villageOverview,
    villageGoals,
    utils,
    timeHelper
) {
    const formatDay = function (time) {
        return time ? utils.formatDate(time, 'dd/MM/yyyy') : '—';
    };

    const updateVillages = function ($scope) {
        const now = Date.now();

        $scope.villages = villageOverview.getVillages().map(function (village) {
            village.jobs.forEach(function (job) {
                job.eta = timeHelper.readableSeconds(Math.max(0, Math.round((job.end - now) / 1000)));
            });

            village.academyDay = formatDay(village.academyDate);
            village.completeDay = formatDay(village.completeDate);

            if (village.goal) {
                village.goal.day = formatDay(village.goal.date);
                village.goal.expectedDay = formatDay(village.goal.expected);
            }

            return village;
        });
        $scope.goals = $scope.villages.filter((village) => village.goal);
    };

    return function () {
        moduleWindow({
            id: 'village_overview',
            title: 'Overview',
            order: 5,
            module: villageOverview,
            template: `___village_overview_html_main`,
            style: '___village_overview_css_style',
            refresh: 10000,
            extend: function ($scope) {
                const now = Date.now();
                const text = (key) => $filter('i18n')(key, $rootScope.loc.ale, 'building_names');

                // the window updates by itself, what is being typed stays.
                if (!$scope.goalForm) {
                    $scope.goalForm = {
                        village: false,
                        building: 'academy',
                        level: 1,
                        day: formatDay(now + 7 * 24 * 60 * 60 * 1000)
                    };
                    $scope.goalBuildings = Object.keys(modelDataService.getGameData().getBuildings()).map((id) => ({
                        id: id,
                        name: text(id)
                    })).sort((a, b) => a.name < b.name ? -1 : 1);
                    $scope.saveGoal = function () {
                        const form = $scope.goalForm;

                        $scope.goalError = false;

                        try {
                            villageGoals.set(form.village, form.building, form.level, form.day);
                        } catch (error) {
                            $scope.goalError = typeof error === 'string' ? error : 'error_level';
                        }

                        updateVillages($scope);
                    };
                    $scope.removeGoal = function (village) {
                        villageGoals.remove(village.id);
                        updateVillages($scope);
                    };
                }

                $scope.haul = villageOverview.getHaul();
                $scope.active = villageOverview.getRunning();
                updateVillages($scope);

                if (!$scope.goalForm.village && $scope.villages.length) {
                    $scope.goalForm.village = $scope.villages[0].id;
                }
            }
        });
    };
});
