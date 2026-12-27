require([
    'two/ready',
    'two/unitRecruiter',
    'two/unitRecruiter/ui',
    'two/unitRecruiter/events'
], function (
    ready,
    unitRecruiter,
    unitRecruiterInterface
) {
    if (unitRecruiter.isInitialized()) {
        return false;
    }

    ready(function () {
        unitRecruiter.init();
        unitRecruiterInterface();
    });
});
