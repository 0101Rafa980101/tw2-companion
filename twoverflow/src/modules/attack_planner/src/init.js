require([
    'two/ready',
    'two/attackPlanner',
    'two/attackPlanner/ui',
    'two/attackPlanner/events'
], function (
    ready,
    attackPlanner,
    attackPlannerInterface
) {
    if (attackPlanner.isInitialized()) {
        return false;
    }

    ready(function () {
        attackPlanner.init();
        attackPlannerInterface();
    });
});
