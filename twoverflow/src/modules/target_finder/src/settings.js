define('two/targetFinder/settings', [], function () {
    return {
        MAX_DISTANCE: 'max_distance',
        MIN_POINTS: 'min_points',
        PLAYERS: 'players'
    };
});

define('two/targetFinder/settings/map', [
    'two/targetFinder/settings'
], function (
    SETTINGS
) {
    return {
        [SETTINGS.MAX_DISTANCE]: {
            default: 15,
            updates: [],
            inputType: 'number',
            min: 1,
            max: 100
        },
        [SETTINGS.MIN_POINTS]: {
            default: 0,
            updates: [],
            inputType: 'number',
            min: 0,
            max: 20000
        },
        [SETTINGS.PLAYERS]: {
            default: false,
            updates: [],
            inputType: 'checkbox'
        }
    };
});
