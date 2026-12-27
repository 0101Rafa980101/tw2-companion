require([
    'two/ready',
    'two/appBridge',
    'two/attackAlert/events'
], function (
    ready,
    appBridge
) {
    if (appBridge.isInitialized()) {
        return false;
    }

    // after the other modules: they start with the map.
    ready(function () {
        setTimeout(appBridge.init, 3000);
    }, ['map', 'all_villages_ready']);
});
