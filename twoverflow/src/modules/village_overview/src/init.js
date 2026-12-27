require([
    'two/ready',
    'two/villageOverview',
    'two/villageOverview/ui',
    'two/villageOverview/events'
], function (
    ready,
    villageOverview,
    villageOverviewInterface
) {
    if (villageOverview.isInitialized()) {
        return false;
    }

    ready(function () {
        villageOverview.init();
        villageOverviewInterface();
    });
});
