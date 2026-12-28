/**
 * What-if tables about a battle, the same of the calculator site.
 */
define('two/battleAnalysis', [
    'two/battle'
], function (
    battle
) {
    const LUCKS = [-15, -10, -5, 0, 5, 10, 15];
    const WALLS = [0, 5, 10, 15, 18, 20];
    const MAX_SCALE = 20;
    const MAX_RAMS = 800;
    // the paladin and the nobles don't multiply.
    const FIXED = ['knight', 'snob'];

    const scale = function (army, factor) {
        const result = {};

        for (const unit in army) {
            result[unit] = FIXED.includes(unit) ? army[unit] : Math.round(army[unit] * factor);
        }

        return result;
    };

    /**
     * Smallest factor that works, false if not even the biggest one does.
     */
    const getLeast = function (works) {
        let low = 0;
        let high = MAX_SCALE;

        if (!works(high)) {
            return false;
        }

        while (high - low > 0.01) {
            const middle = (low + high) / 2;

            if (works(middle)) {
                high = middle;
            } else {
                low = middle;
            }
        }

        return Math.ceil(high * 100) / 100;
    };

    const addTo = function (attacks, unit, amount) {
        // to the first attack: it's the one that meets the whole wall.
        return attacks.map((army, i) => i ? army : Object.assign({}, army, {
            [unit]: (army[unit] || 0) + amount
        }));
    };

    const createRow = function (key, value, result, current) {
        return Object.assign({
            key: key,
            value: value,
            current: !!current
        }, result);
    };

    const SECTIONS = {
        luck: function (attacks, defender, options) {
            return LUCKS.map((luck) => createRow('luck', (luck > 0 ? '+' : '') + luck + '%', battle.simulateAll(attacks, defender, Object.assign({}, options, {
                luck: luck
            })), luck === options.luck));
        },
        wall: function (attacks, defender, options) {
            return WALLS.concat(options.wall).filter((wall, i, list) => list.indexOf(wall) === i).sort((a, b) => a - b).map((wall) => createRow('wall', wall, battle.simulateAll(attacks, defender, Object.assign({}, options, {
                wall: wall
            })), wall === options.wall));
        },
        rams: function (attacks, defender, options) {
            const now = attacks[0].ram || 0;
            const run = (rams) => createRow('rams', rams, battle.simulateAll(addTo(attacks, 'ram', rams - now), defender, options), rams === now);
            const tested = [];

            if (!options.wall) {
                return [];
            }

            for (let rams = 0; rams <= MAX_RAMS; rams += 20) {
                tested.push(run(rams));
            }

            const wins = tested.filter((row) => row.win);
            const best = wins.length
                ? wins.reduce((a, b) => b.attackerFood < a.attackerFood ? b : a)
                : tested.reduce((a, b) => b.defenderFood > a.defenderFood ? b : a);

            return [0, 50, 100, 200, 400, now, best.value].filter((rams, i, list) => list.indexOf(rams) === i).sort((a, b) => a - b).map(function (rams) {
                return Object.assign(run(rams), {
                    best: rams === best.value
                });
            });
        },
        min: function (attacks, defender, options) {
            return [-15, 0, 15].map(function (luck) {
                const conditions = Object.assign({}, options, {
                    luck: luck
                });
                const attack = getLeast((factor) => battle.simulateAll(attacks.map((army) => scale(army, factor)), defender, conditions).win);
                const defense = getLeast((factor) => !battle.simulateAll(attacks, scale(defender, factor), conditions).win);

                return {
                    value: (luck > 0 ? '+' : '') + luck + '%',
                    attack: attack,
                    attackFood: attack && attacks.reduce((sum, army) => sum + battle.getFood(scale(army, attack)), 0),
                    defense: defense,
                    defenseFood: defense && battle.getFood(scale(defender, defense))
                };
            });
        },
        help: function (attacks, defender, options) {
            const change = (more) => Object.assign({}, options, more);
            const base = battle.simulateAll(attacks, defender, options);
            const strength = (unit) => attacks.reduce((sum, army) => sum + (army[unit] || 0), 0) * battle.UNITS[unit].attack;
            const main = battle.WEAPONS.filter((unit) => !['ram', 'catapult'].includes(unit) && strength(unit)).sort((a, b) => strength(b) - strength(a))[0];
            const hasMainWeapon = attacks.some((army) => army.knight) && options.attackWeapon === main && options.attackWeaponLevel === 3;
            const rows = [
                ['troops', attacks.map((army) => scale(army, 1.1)), options],
                !options.grandmaster && ['grandmaster', attacks, change({grandmaster: true})],
                options.tribe < 10 && ['tribe', attacks, change({tribe: 10})],
                options.faithAttack < 110 && ['faith', attacks, change({faithAttack: 110})],
                main && !hasMainWeapon && ['weapon', addTo(attacks, 'knight', attacks[0].knight ? 0 : 1), change({attackWeapon: main, attackWeaponLevel: 3})],
                options.wall && ['rams', addTo(attacks, 'ram', 100), options],
                options.morale < 100 && ['morale', attacks, change({morale: 100})],
                options.night && ['day', attacks, change({night: false})]
            ].filter(Boolean).map(([key, army, conditions]) => createRow(key, '', battle.simulateAll(army, defender, conditions)));
            const getValue = (row) => row.win ? 1e9 - row.attackerFood : row.defenderFood;

            return [createRow('now', '', base, true)].concat(rows.sort((a, b) => getValue(b) - getValue(a)));
        }
    };

    return {
        SECTIONS: Object.keys(SECTIONS),
        get: function (section, input) {
            return SECTIONS[section](input.attacks, input.units, input.options);
        }
    };
});
