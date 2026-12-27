define('two/unitRecruiter/units', [
    'conf/unitTypes'
], function (
    UNIT_TYPES
) {
    // units trained in the barracks.
    return [
        UNIT_TYPES.SPEAR,
        UNIT_TYPES.SWORD,
        UNIT_TYPES.AXE,
        UNIT_TYPES.ARCHER,
        UNIT_TYPES.LIGHT_CAVALRY,
        UNIT_TYPES.MOUNTED_ARCHER,
        UNIT_TYPES.HEAVY_CAVALRY,
        UNIT_TYPES.RAM,
        UNIT_TYPES.CATAPULT
    ];
});

define('two/unitRecruiter/models', [
    'conf/unitTypes'
], function (
    UNIT_TYPES
) {
    return {
        offensive: {
            [UNIT_TYPES.AXE]: 5500,
            [UNIT_TYPES.LIGHT_CAVALRY]: 2500,
            [UNIT_TYPES.RAM]: 300,
            [UNIT_TYPES.CATAPULT]: 50
        },
        defensive: {
            [UNIT_TYPES.SPEAR]: 7000,
            [UNIT_TYPES.SWORD]: 5000,
            [UNIT_TYPES.ARCHER]: 2000,
            [UNIT_TYPES.HEAVY_CAVALRY]: 500
        }
    };
});

define('two/unitRecruiter/settings', [], function () {
    return {
        FIRST_GROUP: 'first_group',
        SECOND_GROUP: 'second_group',
        PRIORIZE_BUILDER: 'priorize_builder',
        PRESERVE_WOOD: 'preserve_wood',
        PRESERVE_CLAY: 'preserve_clay',
        PRESERVE_IRON: 'preserve_iron',
        PRESERVE_FOOD: 'preserve_food',
        BATCH_SIZE: 'batch_size',
        CHECK_INTERVAL: 'check_interval'
    };
});

define('two/unitRecruiter/settings/updates', function () {
    return {
        INTERVAL: 'interval'
    };
});

define('two/unitRecruiter/settings/map', [
    'two/unitRecruiter/settings',
    'two/unitRecruiter/settings/updates',
    'two/unitRecruiter/units'
], function (
    SETTINGS,
    UPDATES,
    UNITS
) {
    const preserve = function (max) {
        return {
            default: 0,
            updates: [],
            inputType: 'number',
            min: 0,
            max: max
        };
    };

    const group = function () {
        return {
            default: false,
            updates: [],
            disabledOption: true,
            inputType: 'select',
            type: 'groups'
        };
    };

    const map = {
        [SETTINGS.FIRST_GROUP]: group(),
        [SETTINGS.SECOND_GROUP]: group(),
        [SETTINGS.PRIORIZE_BUILDER]: {
            default: true,
            updates: [],
            inputType: 'checkbox'
        },
        [SETTINGS.PRESERVE_WOOD]: preserve(600000),
        [SETTINGS.PRESERVE_CLAY]: preserve(600000),
        [SETTINGS.PRESERVE_IRON]: preserve(600000),
        [SETTINGS.PRESERVE_FOOD]: preserve(30000),
        [SETTINGS.BATCH_SIZE]: {
            default: 50,
            updates: [],
            inputType: 'number',
            min: 1,
            max: 1000
        },
        [SETTINGS.CHECK_INTERVAL]: {
            default: '10 minutes',
            updates: [
                UPDATES.INTERVAL
            ],
            inputType: 'readable_time'
        }
    };

    // number of units wanted in each village of the group.
    UNITS.forEach(function (unit) {
        map['first_' + unit] = preserve(30000);
        map['second_' + unit] = preserve(30000);
    });

    return map;
});
