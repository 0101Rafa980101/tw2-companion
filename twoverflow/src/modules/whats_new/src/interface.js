define('two/whatsNew/ui', [
    'two/moduleWindow',
    'two/whatsNew',
    'two/ready'
], function (
    moduleWindow,
    whatsNew,
    ready
) {
    return function () {
        const openWindow = moduleWindow({
            id: 'whats_new',
            title: 'News',
            order: 80,
            module: whatsNew,
            template: `___whats_new_html_main`,
            style: '___whats_new_css_style',
            extend: function ($scope) {
                $scope.changes = whatsNew.getChanges();
            }
        });

        ready(function () {
            if (whatsNew.hasNews()) {
                whatsNew.setSeen();
                openWindow();
            }
        }, ['map']);
    };
});
