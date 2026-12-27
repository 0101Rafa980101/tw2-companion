define('two/resourceBalancer/settings', [], function () {
    return {
        GROUP: 'group',
        MINIMUM: 'minimum',
        TARGET: 'target',
        KEEP: 'keep',
        MAX_DISTANCE: 'max_distance',
        PRESERVE_MERCHANTS: 'preserve_merchants',
        CHECK_INTERVAL: 'check_interval'
    };
});

define('two/resourceBalancer/settings/updates', function () {
    return {
        INTERVAL: 'interval'
    };
});

define('two/resourceBalancer/settings/map', [
    'two/resourceBalancer/settings',
    'two/resourceBalancer/settings/updates'
], function (
    SETTINGS,
    UPDATES
) {
    const number = function (value, min, max) {
        return {
            default: value,
            updates: [],
            inputType: 'number',
            min: min,
            max: max
        };
    };

    return {
        [SETTINGS.GROUP]: {
            default: false,
            updates: [],
            disabledOption: true,
            inputType: 'select',
            type: 'groups'
        },
        [SETTINGS.MINIMUM]: number(30, 1, 90),
        [SETTINGS.TARGET]: number(50, 1, 90),
        [SETTINGS.KEEP]: number(50, 10, 100),
        [SETTINGS.MAX_DISTANCE]: number(15, 1, 100),
        [SETTINGS.PRESERVE_MERCHANTS]: number(0, 0, 235),
        [SETTINGS.CHECK_INTERVAL]: {
            default: '15 minutes',
            updates: [
                UPDATES.INTERVAL
            ],
            inputType: 'readable_time'
        }
    };
});
