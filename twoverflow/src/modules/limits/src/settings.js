define('two/limits/settings', [], function () {
    return {
        HOURS: 'hours',
        START_HOUR: 'start_hour',
        END_HOUR: 'end_hour',
        ATTACKS: 'attacks',
        ERRORS: 'errors'
    };
});

define('two/limits/settings/map', [
    'two/limits/settings'
], function (
    SETTINGS
) {
    return {
        [SETTINGS.HOURS]: {
            default: false,
            updates: [],
            inputType: 'checkbox'
        },
        [SETTINGS.START_HOUR]: {
            default: 8,
            updates: [],
            inputType: 'number',
            min: 0,
            max: 23
        },
        [SETTINGS.END_HOUR]: {
            default: 23,
            updates: [],
            inputType: 'number',
            min: 0,
            max: 23
        },
        // farm attacks per hour, 0 is without limit.
        [SETTINGS.ATTACKS]: {
            default: 0,
            updates: [],
            inputType: 'number',
            min: 0,
            max: 5000
        },
        // refused orders in a row, 0 never stops.
        [SETTINGS.ERRORS]: {
            default: 5,
            updates: [],
            inputType: 'number',
            min: 0,
            max: 50
        }
    };
});
