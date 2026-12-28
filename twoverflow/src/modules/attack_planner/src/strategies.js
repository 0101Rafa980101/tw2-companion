define('two/attackStrategies', [
    'two/battle',
    'conf/unitTypes'
], function (
    battle,
    UNIT_TYPES
) {
    const MAX_COMMANDS = 200;
    const MINUTE = 60 * 1000;

    const getAmounts = function (typed) {
        const units = {};

        for (const unit in typed) {
            const amount = parseInt(typed[unit], 10) || 0;

            if (amount > 0) {
                units[unit] = amount;
            }
        }

        return units;
    };

    const getNumber = function (value, min, max) {
        return Math.max(min, Math.min(max, parseInt(value, 10) || 0));
    };

    const hasUnits = function (home, units, times) {
        return Object.keys(units).every((unit) => (home[unit] || 0) >= units[unit] * times);
    };

    const takeUnits = function (home, units, times) {
        for (const unit in units) {
            home[unit] -= units[unit] * times;
        }
    };

    /**
     * Everything here plans with {villages: [{village, home}], arrive, createRow}.
     * The troops of a command are taken from home, so no soldier goes twice.
     */
    const strategies = {};

    strategies.LIST = ['together', 'queue', 'disguise', 'fakes', 'demolish'];

    /**
     * One command with the chosen units for each village.
     */
    const getReal = function (plan, target, names, arrive, kind) {
        return plan.villages.filter((item) => item.village.getId() !== target.id).map(function (item) {
            const units = {};

            names.forEach(function (unit) {
                if (item.home[unit] > 0) {
                    units[unit] = item.home[unit];
                }
            });

            return Object.keys(units).length ? plan.createRow(item.village, target, units, 'attack', arrive, kind) : false;
        }).filter(Boolean);
    };

    const getInTime = function (rows) {
        const inTime = rows.filter((row) => !row.late);

        if (!inTime.length) {
            throw rows.length ? 'error_all_late' : 'error_troops';
        }

        return inTime;
    };

    /**
     * The village with fewer commands of these, and from those the closest.
     */
    const pick = function (plan, target, units, times, arrive, kind, used) {
        let best = false;

        plan.villages.forEach(function (item) {
            const id = item.village.getId();

            if (id === target.id || !hasUnits(item.home, units, times)) {
                return;
            }

            const row = plan.createRow(item.village, target, Object.assign({}, units), 'attack', arrive, kind);
            const amount = used[id] || 0;

            if (!row.late && (!best || amount < best.amount || amount === best.amount && row.send > best.row.send)) {
                best = {
                    item: item,
                    row: row,
                    amount: amount
                };
            }
        });

        if (best) {
            takeUnits(best.item.home, units, times);
            used[best.item.village.getId()] = (used[best.item.village.getId()] || 0) + times;
        }

        return best;
    };

    const getFakes = function (plan, targets, options) {
        const units = getAmounts(options.units);
        const each = getNumber(options.each, 1, 10);
        const train = getNumber(options.train, 1, 5);
        const spread = getNumber(options.spread, 0, 24 * 60) * MINUTE;
        const rows = [];
        const used = {};
        let missing = 0;

        if (!Object.keys(units).length) {
            throw 'error_fake_units';
        }

        if (targets.length * each * train > MAX_COMMANDS) {
            throw 'error_too_many';
        }

        // a round for all the targets before the second fake of the first one.
        for (let round = 0; round < each; round++) {
            targets.forEach(function (target) {
                const offset = Math.round((plan.random() * 2 - 1) * spread / 1000) * 1000;
                const best = pick(plan, target, units, train, plan.arrive + offset, 'fake', used);

                if (!best) {
                    missing++;
                    return;
                }

                rows.push(best.row);

                for (let i = 1; i < train; i++) {
                    rows.push(plan.createRow(best.item.village, target, Object.assign({}, units), 'attack', best.row.arrive + i * plan.interval, 'fake'));
                }
            });
        }

        if (!rows.length) {
            throw 'error_fake_troops';
        }

        return {
            rows: rows,
            missing: missing
        };
    };

    /**
     * All the villages at the same target, one at a time: more rams and more troops first.
     */
    strategies.queue = function (plan, target, names, options) {
        const gap = getNumber(options.gap, 100, 60000);
        const rows = getInTime(getReal(plan, target, names, plan.arrive, 'attack')).sort(function (a, b) {
            return (b.units[UNIT_TYPES.RAM] || 0) - (a.units[UNIT_TYPES.RAM] || 0) || battle.getFood(b.units) - battle.getFood(a.units);
        });

        return {
            rows: rows.map((row, i) => plan.createRow(plan.villages.find((item) => item.village.getId() === row.origin.id).village, target, row.units, 'attack', plan.arrive + i * gap, 'queue')),
            missing: 0
        };
    };

    strategies.fakes = function (plan, targets, options) {
        return getFakes(plan, targets, options.fake);
    };

    /**
     * The fakes are taken first, the real attack goes with everything else.
     */
    strategies.disguise = function (plan, target, targets, names, options) {
        const fakes = getFakes(plan, targets, options.fake);
        const real = getInTime(getReal(plan, target, names, plan.arrive, 'real'));

        return {
            rows: real.concat(fakes.rows),
            missing: fakes.missing
        };
    };

    /**
     * Several small attacks with catapults at the same building, after an attack that clears.
     */
    strategies.demolish = function (plan, target, names, options) {
        const demolish = options.demolish;
        const units = getAmounts({
            [UNIT_TYPES.CATAPULT]: demolish.catapults,
            [UNIT_TYPES.AXE]: demolish.escort
        });
        const waves = getNumber(demolish.waves, 1, 50);
        const gap = getNumber(options.gap, 100, 60000);
        const rows = [];
        const used = {};

        if (!units[UNIT_TYPES.CATAPULT]) {
            throw 'error_catapults';
        }

        for (let i = 0; i < waves; i++) {
            const best = pick(plan, target, units, 1, plan.arrive + rows.length * gap, 'demolish', used);

            if (!best) {
                break;
            }

            rows.push(best.row);
        }

        if (!rows.length) {
            throw 'error_catapults';
        }

        const clear = demolish.clear ? getReal(plan, target, names, plan.arrive - plan.clearGap, 'clear') : [];
        const all = clear.concat(rows);

        all.forEach(function (row) {
            if (row.units[UNIT_TYPES.CATAPULT]) {
                row.catapultTarget = demolish.building;
            }
        });

        return {
            rows: all,
            missing: waves - rows.length
        };
    };

    return strategies;
});
