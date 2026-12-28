/**
 * Which villages have troops that arrive before an attack.
 */
define('two/attackAlert/defense', [
    'two/battle',
    'two/attackPlanner',
    'two/utils',
    'conf/unitTypes'
], function (
    battle,
    attackPlanner,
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
     * Villages with troops that arrive in time, without what already waits in the Commander.
     *
     * @param {Object} attack
     * @return {Array} The ones with more troops on top.
     */
    const getHelpers = function (attack) {
        const player = modelDataService.getSelectedCharacter();
        const target = player.getVillage(attack.targetId);
        const villages = [];

        if (!target) {
            return villages;
        }

        const now = Date.now();
        const position = {
            x: target.getX(),
            y: target.getY(),
            character_id: player.getId(),
            tribe_id: player.getTribeId()
        };

        Object.values(player.getVillages()).forEach(function (village) {
            if (village.getId() === attack.targetId) {
                return;
            }

            const origin = {
                id: village.getId(),
                name: village.getName(),
                x: village.getX(),
                y: village.getY()
            };
            const available = attackPlanner.withoutWaiting(village.getId(), getUnits(village));
            const units = {};
            let spare = Infinity;

            for (const unit in available) {
                const travelTime = utils.getTravelTime(origin, position, {[unit]: available[unit]}, 'support', {}, true);
                const left = attack.arrive - MARGIN - now - travelTime;

                if (left > 0) {
                    units[unit] = available[unit];
                    spare = Math.min(spare, left);
                }
            }

            if (spare < Infinity) {
                villages.push({
                    id: village.getId(),
                    name: village.getName(),
                    origin: origin,
                    units: units,
                    food: battle.getFood(units),
                    // time to decide, until the slowest unit has to leave.
                    spare: spare
                });
            }
        });

        return villages.sort((a, b) => b.food - a.food);
    };

    /**
     * @param {Object} attack
     * @return {{home: Object, wall: Number, resistance: Number, together: Number, villages: Array}|Boolean}
     */
    const getDefense = function (attack) {
        const target = modelDataService.getSelectedCharacter().getVillage(attack.targetId);

        if (!target || !target.isReady()) {
            return false;
        }

        const home = getUnits(target);
        const all = Object.assign({}, home);
        const wall = target.getBuildingData().getBuildingLevels()['wall'] || 0;
        const villages = getHelpers(attack);

        villages.forEach(function (village) {
            for (const unit in village.units) {
                all[unit] = (all[unit] || 0) + village.units[unit];
            }
        });

        return {
            home: home,
            wall: wall,
            resistance: battle.getResistance(home, {wall: wall}),
            together: battle.getResistance(all, {wall: wall}),
            villages: villages
        };
    };

    /**
     * Leave the support in the Commander, to arrive right before the attack.
     *
     * @return {Promise}
     */
    getDefense.schedule = function (attack, village) {
        const target = modelDataService.getSelectedCharacter().getVillage(attack.targetId);

        return attackPlanner.schedule([{
            use: true,
            type: 'support',
            origin: village.origin,
            target: {
                id: attack.targetId,
                name: target.getName(),
                x: target.getX(),
                y: target.getY()
            },
            units: village.units,
            // the Commander uses the clock of the game.
            arrive: attack.arrive - MARGIN - Date.now() + attackPlanner.getNow()
        }]);
    };

    getDefense.getHelpers = getHelpers;

    return getDefense;
});
