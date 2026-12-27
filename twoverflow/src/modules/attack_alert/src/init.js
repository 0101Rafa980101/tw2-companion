require([
    'two/ready',
    'two/attackAlert',
    'two/attackAlert/ui',
    'two/attackAlert/events'
], function (
    ready,
    attackAlert,
    attackAlertInterface
) {
    if (attackAlert.isInitialized()) {
        return false;
    }

    ready(function () {
        attackAlert.init();
        attackAlertInterface();
    });
});
