define('two/villageOverview/ui', [
    'two/moduleWindow',
    'two/villageOverview',
    'two/utils',
    'helper/time'
], function (
    moduleWindow,
    villageOverview,
    utils,
    timeHelper
) {
    const formatDay = function (time) {
        return time ? utils.formatDate(time, 'dd/MM/yyyy') : '—';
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

                $scope.haul = villageOverview.getHaul();
                $scope.active = villageOverview.getRunning();
                $scope.villages = villageOverview.getVillages().map(function (village) {
                    village.jobs.forEach(function (job) {
                        job.eta = timeHelper.readableSeconds(Math.max(0, Math.round((job.end - now) / 1000)));
                    });

                    village.academyDay = formatDay(village.academyDate);
                    village.completeDay = formatDay(village.completeDate);

                    return village;
                });
            }
        });
    };
});
