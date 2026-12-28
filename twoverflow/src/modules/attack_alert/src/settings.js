define('two/attackAlert/settings', [], function () {
    return {
        SOUND: 'sound',
        VOLUME: 'volume',
        NOTIFICATION: 'notification',
        NOBLES_ONLY: 'nobles_only',
        NOBLE_ALARM: 'noble_alarm'
    };
});

define('two/attackAlert/settings/map', [
    'two/attackAlert/settings'
], function (
    SETTINGS
) {
    return {
        [SETTINGS.SOUND]: {
            default: true,
            updates: [],
            inputType: 'checkbox'
        },
        [SETTINGS.VOLUME]: {
            default: 50,
            updates: [],
            inputType: 'number',
            min: 1,
            max: 100
        },
        [SETTINGS.NOTIFICATION]: {
            default: true,
            updates: [],
            inputType: 'checkbox'
        },
        [SETTINGS.NOBLES_ONLY]: {
            default: false,
            updates: [],
            inputType: 'checkbox'
        },
        [SETTINGS.NOBLE_ALARM]: {
            default: true,
            updates: [],
            inputType: 'checkbox'
        }
    };
});
