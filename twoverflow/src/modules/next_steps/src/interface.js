define('two/nextSteps/ui', [
    'two/moduleWindow',
    'two/nextSteps',
    'two/ui',
    'helper/time'
], function (
    moduleWindow,
    nextSteps,
    interfaceOverflow,
    timeHelper
) {
    const LEVEL_CLASS = ['urgent', 'soon', 'info'];

    return function () {
        moduleWindow({
            id: 'next_steps',
            title: 'Now',
            order: 1,
            module: nextSteps,
            template: `___next_steps_html_main`,
            style: '___next_steps_css_style',
            refresh: 5000,
            extend: function ($scope) {
                const now = Date.now();

                $scope.openModule = function (label) {
                    $scope.closeWindow();
                    interfaceOverflow.open(label);
                };

                $scope.steps = nextSteps.getAll().map(function (step) {
                    step.levelClass = LEVEL_CLASS[step.level];
                    step.eta = step.time ? timeHelper.readableSeconds(Math.max(0, Math.round((step.time - now) / 1000))) : false;

                    return step;
                });
            }
        });
    };
});
