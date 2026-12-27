require([
    'two/ready',
    'two/limits',
    'two/limits/ui',
    'two/limits/events'
], function (
    ready,
    limits,
    limitsInterface
) {
    if (limits.isInitialized()) {
        return false;
    }

    ready(function () {
        limits.init();
        limitsInterface();
    });
});
