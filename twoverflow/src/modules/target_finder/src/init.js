require([
    'two/ready',
    'two/targetFinder',
    'two/targetFinder/ui',
    'two/targetFinder/events'
], function (
    ready,
    targetFinder,
    targetFinderInterface
) {
    if (targetFinder.isInitialized()) {
        return false;
    }

    ready(function () {
        targetFinder.init();
        targetFinderInterface();
    });
});
