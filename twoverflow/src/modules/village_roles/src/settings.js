define('two/villageRoles/settings', [], function () {
    return {
        BUILDER: 'builder',
        RECRUITER: 'recruiter'
    };
});

define('two/villageRoles/settings/map', [
    'two/villageRoles/settings'
], function (
    SETTINGS
) {
    return {
        [SETTINGS.BUILDER]: {
            default: true,
            updates: [],
            inputType: 'checkbox'
        },
        [SETTINGS.RECRUITER]: {
            default: true,
            updates: [],
            inputType: 'checkbox'
        }
    };
});
