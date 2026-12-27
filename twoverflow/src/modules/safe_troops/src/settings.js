define('two/safeTroops/settings', [], function () {
    return {
        GROUP: 'group',
        LEAD: 'lead',
        KEEP_DEFENSE: 'keep_defense'
    };
});

define('two/safeTroops/settings/map', [
    'two/safeTroops/settings'
], function (
    SETTINGS
) {
    return {
        [SETTINGS.GROUP]: {
            default: false,
            updates: [],
            disabledOption: true,
            inputType: 'select',
            type: 'groups'
        },
        // seconds before the attack.
        [SETTINGS.LEAD]: {
            default: 60,
            updates: [],
            inputType: 'number',
            min: 15,
            max: 240
        },
        [SETTINGS.KEEP_DEFENSE]: {
            default: true,
            updates: [],
            inputType: 'checkbox'
        }
    };
});
