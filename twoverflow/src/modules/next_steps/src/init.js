require([
    'two/ready',
    'two/nextSteps',
    'two/nextSteps/ui',
    'two/nextSteps/events'
], function (
    ready,
    nextSteps,
    nextStepsInterface
) {
    if (nextSteps.isInitialized()) {
        return false;
    }

    ready(function () {
        nextSteps.init();
        nextStepsInterface();
    });
});
