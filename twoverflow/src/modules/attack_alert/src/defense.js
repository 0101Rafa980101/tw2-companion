/**
 * Which villages have troops that arrive before an attack.
 */
define('two/attackAlert/defense', [
    'two/battle',
    'two/utils',
    'conf/unitTypes'
], function (
    battle,
    utils,
    UNIT_TYPES
) {
    const DEFENSIVE_UNITS = [
        UNIT_TYPES.SPEAR,
        UNIT_TYPES.SWORD,
        UNIT_TYPES.ARCHER,
        UNIT_TYPES.HEAVY_CAVALRY
    ];
    // the help must be inside before the attack.
    const MARGIN = 5000;

    const getUnits = function (village) {
        const info = village.isReady() ? village.getUnitInfo().getUnits() : {};
        const units = {};

        DEFENSIVE_UNITS.forEach(function (unit) {
            if (info[unit] && info[unit].available > 0) {
                units[unit] = info[unit].available;
            }
        });

        return units;
    };

    /**
     * @param {Object} attack
     * @return {{home: Object, wall: Number, resistance: Number, together: Number, villages: Array}|Boolean}
     */
    return function (attack) {
        const player = modelDataService.getSelectedCharacter();
        const target = player.getVillage(attack.targetId);

        if (!target || !target.isReady()) {
            return false;
        }

        const now = Date.now();
        const position = {
            x: target.getX(),
            y: target.getY(),
            character_id: player.getId(),
            tribe_id: player.getTribeId()
        };
        const home = getUnits(target);
        const all = Object.assign({}, home);
        const wall = target.getBuildingData().getBuildingLevels()['wall'] || 0;
        const villages = [];

        Object.values(player.getVillages()).forEach(function (village) {
            if (village.getId() === attack.targetId) {
                return;
            }

            const origin = {
                x: village.getX(),
                y: village.getY()
            };
            const available = getUnits(village);
            const units = {};
            let spare = Infinity;

            for (const unit in available) {
                const travelTime = utils.getTravelTime(origin, position, {[unit]: available[unit]}, 'support', {}, true);
                const left = attack.arrive - MARGIN - now - travelTime;

                if (left > 0) {
                    units[unit] = available[unit];
                    all[unit] = (all[unit] || 0) + available[unit];
                    spare = Math.min(spare, left);
                }
            }

            if (spare < Infinity) {
                villages.push({
                    id: village.getId(),
                    name: village.getName(),
                    units: units,
                    food: battle.getFood(units),
                    // time to decide, until the slowest unit has to leave.
                    spare: spare
                });
            }
        });

        villages.sort((a, b) => b.food - a.food);

        return {
            home: home,
            wall: wall,
            resistance: battle.getResistance(home, {wall: wall}),
            together: battle.getResistance(all, {wall: wall}),
            villages: villages
        };
    };
});
