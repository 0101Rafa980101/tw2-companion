define('two/limits/ui', [
    'two/moduleWindow',
    'two/limits',
    'two/limits/settings',
    'two/limits/settings/map',
    'two/utils'
], function (
    moduleWindow,
    limits,
    SETTINGS,
    SETTINGS_MAP,
    utils
) {
    return function () {
        moduleWindow({
            id: 'limits',
            title: 'Limits',
            order: 70,
            module: limits,
            SETTINGS: SETTINGS,
            SETTINGS_MAP: SETTINGS_MAP,
            template: `___limits_html_main`,
            style: '___limits_css_style',
            refresh: 5000,
            extend: function ($scope) {
                $scope.status = limits.getStatus();
                $scope.status.stopped.forEach(function (module) {
                    module.time = utils.formatDate(module.date, 'HH:mm');
                });
            }
        });
    };
});
