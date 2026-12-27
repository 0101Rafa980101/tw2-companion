require([
    'two/ready',
    'two/history',
    'two/history/ui',
    'two/history/events'
], function (
    ready,
    history,
    historyInterface
) {
    if (history.isInitialized()) {
        return false;
    }

    ready(function () {
        history.init();
        historyInterface();
    });
});
