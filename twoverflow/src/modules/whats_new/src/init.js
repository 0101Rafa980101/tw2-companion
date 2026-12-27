require([
    'two/ready',
    'two/whatsNew',
    'two/whatsNew/ui',
    'two/whatsNew/events'
], function (
    ready,
    whatsNew,
    whatsNewInterface
) {
    if (whatsNew.isInitialized()) {
        return false;
    }

    ready(function () {
        whatsNew.init();
        whatsNewInterface();
    });
});
