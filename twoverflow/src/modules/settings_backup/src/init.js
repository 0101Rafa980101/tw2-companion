require([
    'two/ready',
    'two/settingsBackup',
    'two/settingsBackup/ui',
    'two/settingsBackup/events'
], function (
    ready,
    settingsBackup,
    settingsBackupInterface
) {
    if (settingsBackup.isInitialized()) {
        return false;
    }

    ready(function () {
        settingsBackup.init();
        settingsBackupInterface();
    });
});
