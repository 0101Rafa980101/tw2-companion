define('two/history/ui', [
    'two/moduleWindow',
    'two/history'
], function (
    moduleWindow,
    history
) {
    const CHART_DAYS = 30;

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

                update($scope);
            }
        });
    };
});
