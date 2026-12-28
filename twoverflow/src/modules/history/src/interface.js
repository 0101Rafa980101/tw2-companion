define('two/history/ui', [
    'two/moduleWindow',
    'two/history',
    'two/battleReports',
    'two/utils'
], function (
    moduleWindow,
    history,
    battleReports,
    utils
) {
    const CHART_DAYS = 30;
    const WEEKS = 4;
    const VILLAGE_METRICS = ['farm', 'points', 'troops'];

    const update = function ($scope) {
        const days = history.getDays().slice(-CHART_DAYS);
        const highest = Math.max(1, ...days.map((day) => day[$scope.metric]));

        $scope.days = days.slice().reverse();
        $scope.highest = days.length ? highest : 0;
        $scope.bars = days.map(function (day) {
            return {
                date: day.date,
                day: day.date.slice(0, 5),
                value: day[$scope.metric],
                height: Math.round(day[$scope.metric] / highest * 100)
            };
        });
        $scope.last = $scope.bars[$scope.bars.length - 1];
        // difference to the first day of the chart.
        $scope.change = days.length > 1 ? $scope.last.value - $scope.bars[0].value : 0;
    };

    const updateVillages = function ($scope) {
        const metric = $scope.villageMetric;
        const result = history.getWeeks(WEEKS);
        const last = result.weeks.length - 1;

        $scope.weeks = result.weeks.map((week) => utils.formatDate(week, 'dd/MM'));
        $scope.villages = result.villages.map((village) => ({
            id: village.id,
            name: village.name,
            values: village[metric],
            now: metric === 'points' ? village.now[0] : metric === 'troops' ? village.now[1] : false
        })).sort((a, b) => (b.values[last] || 0) - (a.values[last] || 0));
        $scope.totals = result.weeks.map((week, i) => $scope.villages.reduce((sum, village) => sum + (village.values[i] || 0), 0));
    };

    const BATTLES_LIMIT = 40;

    const updateBattles = function ($scope) {
        const own = Object.values(modelDataService.getSelectedCharacter().getVillages()).map((village) => village.getX() + '|' + village.getY());
        const balance = battleReports.getBalance(own);

        $scope.battleWeeks = balance.weeks.slice(0, 8).map((week) => Object.assign({day: utils.formatDate(week.week, 'dd/MM')}, week));
        $scope.battles = balance.battles.slice(0, BATTLES_LIMIT).map((battle) => Object.assign({day: utils.formatDate(battle.date, 'HH:mm dd/MM')}, battle));
    };

    return function () {
        moduleWindow({
            id: 'history',
            title: 'History',
            order: 7,
            module: history,
            template: `___history_html_main`,
            style: '___history_css_style',
            refresh: 60000,
            extend: function ($scope) {
                $scope.metrics = history.METRICS;
                $scope.metric = $scope.metric || history.METRICS[0];
                $scope.setMetric = function (metric) {
                    $scope.metric = metric;
                    update($scope);
                };

                $scope.villageMetrics = VILLAGE_METRICS;
                $scope.villageMetric = $scope.villageMetric || VILLAGE_METRICS[0];
                $scope.setVillageMetric = function (metric) {
                    $scope.villageMetric = metric;
                    updateVillages($scope);
                };
                $scope.view = $scope.view || 'player';
                $scope.setView = function (view) {
                    $scope.view = view;
                };

                $scope.loadReports = function () {
                    if ($scope.reading) {
                        return;
                    }

                    $scope.reading = true;
                    $scope.readError = false;
                    battleReports.load().catch(function () {
                        $scope.readError = true;
                    }).then(function () {
                        $scope.reading = false;
                        updateBattles($scope);
                        $scope.refresh();
                    });
                };

                update($scope);
                updateVillages($scope);
                updateBattles($scope);
            }
        });
    };
});
