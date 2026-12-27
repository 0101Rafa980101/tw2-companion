define('two/settingsBackup/ui', [
    'two/moduleWindow',
    'two/settingsBackup',
    'two/utils'
], function (
    moduleWindow,
    settingsBackup,
    utils
) {
    const FILE_NAME = 'estratega-tw2.json';

    const text = function (key) {
        return $filter('i18n')(key, $rootScope.loc.ale, 'settings_backup');
    };

    const download = function (content) {
        const $link = document.createElement('a');
        const url = URL.createObjectURL(new Blob([content], {type: 'application/json'}));

        $link.href = url;
        $link.download = FILE_NAME;
        $link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    };

    const setup = function ($scope) {
        $scope.form = {
            text: ''
        };
        $scope.result = false;

        $scope.create = function () {
            $scope.form.text = settingsBackup.create();
            $scope.result = false;
        };

        $scope.copy = function () {
            navigator.clipboard.writeText(settingsBackup.create()).then(function () {
                utils.notif('success', text('copied'));
            }, $scope.create);
        };

        $scope.save = function () {
            download(settingsBackup.create());
        };

        $scope.restore = function () {
            $scope.error = false;
            $scope.result = false;

            try {
                $scope.result = settingsBackup.restore($scope.form.text);
            } catch (error) {
                $scope.error = typeof error === 'string' ? error : 'error_text';
            }
        };

        $scope.open = function () {
            const $input = document.createElement('input');

            $input.type = 'file';
            $input.accept = '.json';
            $input.addEventListener('change', function () {
                if (!$input.files[0]) {
                    return;
                }

                $input.files[0].text().then(function (content) {
                    $scope.form.text = content;
                    $scope.refresh();
                });
            });
            $input.click();
        };
    };

    return function () {
        moduleWindow({
            id: 'settings_backup',
            title: 'Backup',
            order: 91,
            module: settingsBackup,
            template: `___settings_backup_html_main`,
            style: '___settings_backup_css_style',
            extend: setup
        });
    };
});
