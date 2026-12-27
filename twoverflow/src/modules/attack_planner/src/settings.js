define('two/attackPlanner/settings', [], function () {
    return {
        GROUP: 'group',
        COUNT_AWAY: 'count_away',
        NOBLE_INTERVAL: 'noble_interval',
        CLEAR_GAP: 'clear_gap'
    };
});

define('two/attackPlanner/settings/map', [
    'two/attackPlanner/settings'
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
        [SETTINGS.COUNT_AWAY]: {
            default: false,
            updates: [],
            inputType: 'checkbox'
        },
        // milliseconds between nobles.
        [SETTINGS.NOBLE_INTERVAL]: {
            default: 300,
            updates: [],
            inputType: 'number',
            min: 100,
            max: 5000
        },
        // milliseconds between the attack that clears and the first noble.
        [SETTINGS.CLEAR_GAP]: {
            default: 1000,
            updates: [],
            inputType: 'number',
            min: 200,
            max: 10000
        }
    };
});
