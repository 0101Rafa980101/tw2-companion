require([
    'two/ready',
    'two/safeTroops',
    'two/safeTroops/ui',
    'two/safeTroops/events'
], function (
    ready,
    safeTroops,
    safeTroopsInterface
) {
    if (safeTroops.isInitialized()) {
        return false;
    }

    ready(function () {
        safeTroops.init();
        safeTroopsInterface();
    });
});
