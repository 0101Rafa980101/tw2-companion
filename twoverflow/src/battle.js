/**
 * Battle simulator, the same calculation of the Estratega site (checked there
 * with real reports). Only numbers, nothing from the game.
 */
define('two/battle', [], function () {
    const unit = function (food, attack, infantry, cavalry, archer, group) {
        return {
            food: food,
            attack: attack,
            defense: {
                I: infantry,
                C: cavalry,
                A: archer
            },
            group: group
        };
    };

    const UNITS = {
        spear: unit(1, 10, 25, 45, 10, 'I'),
        sword: unit(1, 25, 55, 5, 30, 'I'),
        axe: unit(1, 45, 10, 5, 10, 'I'),
        archer: unit(1, 25, 10, 30, 60, 'A'),
        light_cavalry: unit(4, 130, 30, 40, 30, 'C'),
        mounted_archer: unit(5, 150, 40, 30, 50, 'A'),
        heavy_cavalry: unit(6, 150, 200, 160, 180, 'C'),
        ram: unit(5, 2, 20, 50, 20, 'S'),
        catapult: unit(8, 100, 100, 50, 100, 'S'),
        doppelganger: unit(6, 300, 100, 100, 50, 'I'),
        trebuchet: unit(10, 30, 200, 250, 200, 'S'),
        snob: unit(100, 30, 100, 50, 100, 'S'),
        knight: unit(1, 150, 250, 400, 150, 'S')
    };
    const NAMES = Object.keys(UNITS);
    const GROUPS = 'ICA'.split('');
    const WALL_RESISTANCE = '0 3 3 4 4 4 5 5 6 6 7 8 9 9 10 11 13 14 15 17 18'.split(' ').map(Number);
    const MAX_FOOD = 300000;
    const WORST_LUCK = -15;

    const getFood = function (army) {
        return NAMES.reduce((sum, name) => sum + (army[name] || 0) * UNITS[name].food, 0);
    };

    // bonus of the weapon of the paladin on each level: attack and defense.
    const OFFENSIVE_WEAPON = [[0, 0], [0.1, 0.05], [0.2, 0.1], [0.3, 0.2]];
    const DEFENSIVE_WEAPON = [[0, 0], [0.05, 0.1], [0.1, 0.2], [0.2, 0.3]];
    const SIEGE_WEAPON = [[0, 0], [0.25, 0.05], [0.5, 0.1], [1, 0.2]];
    const WEAPONS = {
        spear: DEFENSIVE_WEAPON,
        sword: DEFENSIVE_WEAPON,
        axe: OFFENSIVE_WEAPON,
        archer: DEFENSIVE_WEAPON,
        light_cavalry: OFFENSIVE_WEAPON,
        mounted_archer: OFFENSIVE_WEAPON,
        heavy_cavalry: [[0, 0], [0.1, 0.1], [0.2, 0.2], [0.3, 0.3]],
        ram: SIEGE_WEAPON,
        catapult: SIEGE_WEAPON
    };

    /**
     * The weapon only counts when the paladin is there.
     */
    const getWeaponBonus = function (army, weapon, level, side) {
        // decided before the battle: it stays even if the paladin dies in the middle.
        const active = army.knight > 0;

        return function (name) {
            return active && name === weapon && WEAPONS[name] ? 1 + WEAPONS[name][level || 0][side] : 1;
        };
    };

    const roundUp = (value) => Math.ceil(value * 100 - 1e-9) / 100;
    const getWallDefense = (level) => level > 0 ? Math.ceil(20 * Math.pow(1.2515, level - 1)) : 0;

    /**
     * @param {Object} attacker Units by name.
     * @param {Object} defender Units by name.
     * @param {Object} options {wall, luck, morale, faithAttack, faithDefense, grandmaster, tribe, night,
     *     attackWeapon, attackWeaponLevel, defenseWeapon, defenseWeaponLevel}
     * @return {{win: Boolean, attacker: Object, defender: Object, wall: Number}} What is left.
     */
    const simulate = function (attacker, defender, options) {
        options = Object.assign({
            wall: 0,
            luck: 0,
            morale: 100,
            faithAttack: 100,
            faithDefense: 100,
            tribe: 0
        }, options);

        const a = {};
        const d = {};

        NAMES.forEach(function (name) {
            a[name] = attacker[name] || 0;
            d[name] = defender[name] || 0;
        });

        const attackWeapon = getWeaponBonus(a, options.attackWeapon, options.attackWeaponLevel, 0);
        const defenseWeapon = getWeaponBonus(d, options.defenseWeapon, options.defenseWeaponLevel, 1);
        const officers = (options.grandmaster ? 0.1 : 0) + options.tribe / 100;
        const attackBonus = roundUp(options.faithAttack / 100 * options.morale / 100 * (1 + options.luck / 100) + officers);
        const ramBonus = attackBonus * attackWeapon('ram');
        const siege = a.ram + a.catapult;

        // trebuchets hit the siege units before the battle.
        if (siege && d.trebuchet) {
            const hits = Math.min(siege, d.trebuchet);
            const rams = Math.min(a.ram, Math.ceil(hits * a.ram / siege));

            a.catapult -= Math.min(a.catapult, hits - rams);
            a.ram -= rams;
        }

        let wall = Math.max(0, Math.min(20, options.wall));

        if (a.ram && wall) {
            const guard = getFood(d) + getWallDefense(wall);
            const ratio = Math.min(1, (getFood(a) - a.ram * UNITS.ram.food) / guard);

            wall = Math.max(0, Math.round(wall - a.ram * ratio * ramBonus / (2 * WALL_RESISTANCE[wall])));
        }

        const defenseBonus = roundUp(options.faithDefense / 100 * (1 + 0.05 * wall) * (options.night ? 2 : 1));
        let base = getWallDefense(wall);

        // the defense is split between the groups of the attacker.
        for (let round = 0; round < 6; round++) {
            const total = getFood(a);

            if (!total) {
                break;
            }

            const superior = getFood(d) >= 2 * total;
            const army = {};

            'ICAS'.split('').forEach(function (group) {
                army[group] = {
                    food: 0,
                    amount: 0,
                    force: 0
                };
            });

            NAMES.filter((name) => a[name]).forEach(function (name) {
                const group = army[UNITS[name].group];

                group.food += a[name] * UNITS[name].food;
                group.amount += a[name];

                if (name !== 'snob') {
                    group.force += a[name] * UNITS[name].attack * attackWeapon(name) * (name === 'doppelganger' && superior ? 2 : 1);
                }
            });

            const isBigger = (group, others) => others.every((other) => army[group].amount > army[other].amount);
            // siege units and nobles go with the biggest group.
            const host = isBigger('I', 'CA'.split('')) ? 'I' : isBigger('C', 'IA'.split('')) ? 'C' : 'A';

            army[host].food += army.S.food;
            army[host].force += army.S.force;

            const active = GROUPS.filter((group) => army[group].food > 0);
            const biggest = active.reduce((x, y) => army[y].food > army[x].food ? y : x);
            const share = {};

            active.forEach((group) => {
                share[group] = {};
            });

            NAMES.forEach(function (name) {
                let left = d[name];

                active.forEach(function (group) {
                    share[group][name] = Math.min(left, Math.round(d[name] * army[group].food / total));
                    left -= share[group][name];
                });

                share[biggest][name] += left;
            });

            let won = 0;

            active.forEach(function (group) {
                const force = army[group].force * attackBonus;
                const defense = NAMES.reduce((sum, name) => sum + share[group][name] * UNITS[name].defense[group] * defenseWeapon(name), 0) * defenseBonus + base;
                const isInGroup = (name) => UNITS[name].group === group || group === host && UNITS[name].group === 'S';

                if (force >= defense) {
                    const loss = defense > 0 ? Math.pow(defense / force, 1.5) : 0;
                    won++;

                    NAMES.forEach(function (name) {
                        a[name] -= isInGroup(name) ? Math.round(a[name] * loss) : 0;
                        d[name] -= share[group][name];
                    });
                } else {
                    const loss = force > 0 ? Math.pow(force / defense, 1.5) : 0;

                    NAMES.forEach(function (name) {
                        a[name] = isInGroup(name) ? 0 : a[name];
                        d[name] -= Math.round(share[group][name] * loss);
                    });
                }
            });

            base = 0;

            if (!won || won === active.length) {
                break;
            }
        }

        if (a.ram && wall) {
            wall = Math.max(0, Math.round(wall - a.ram * ramBonus / (2 * WALL_RESISTANCE[wall])));
        }

        return {
            win: getFood(a) > 0,
            attacker: a,
            defender: d,
            wall: wall
        };
    };

    /**
     * Attacks that arrive one after the other.
     *
     * @return {Object} {win, attackerLoss, defenderLoss, wall}: losses in %. Also what was lost, in units and provisions.
     */
    const simulateAll = function (attacks, defender, options) {
        let left = defender;
        let wall = options.wall || 0;
        let win = false;
        let survivors = 0;
        const attackerLost = {};
        const defenderLost = {};
        const steps = [];

        attacks.forEach(function (attack) {
            const result = simulate(attack, left, Object.assign({}, options, {
                wall: wall
            }));

            NAMES.forEach(function (name) {
                attackerLost[name] = (attackerLost[name] || 0) + (attack[name] || 0) - result.attacker[name];
            });
            steps.push({
                win: result.win,
                attackerLoss: getFood(attack) ? Math.round(100 - getFood(result.attacker) / getFood(attack) * 100) : 0,
                defenderLoss: getFood(left) ? Math.round(100 - getFood(result.defender) / getFood(left) * 100) : 0,
                wall: result.wall
            });

            left = result.defender;
            wall = result.wall;
            win = result.win;
            survivors += getFood(result.attacker);
        });

        const sent = attacks.reduce((sum, attack) => sum + getFood(attack), 0);
        const defense = getFood(defender);

        NAMES.forEach(function (name) {
            defenderLost[name] = (defender[name] || 0) - (left[name] || 0);
        });

        return {
            attackerFood: sent - survivors,
            defenderFood: defense - getFood(left),
            attackerLost: attackerLost,
            defenderLost: defenderLost,
            steps: steps,
            win: win,
            attackerLoss: sent ? Math.round(100 - survivors / sent * 100) : 0,
            defenderLoss: defense ? Math.round(100 - getFood(left) / defense * 100) : 0,
            wall: wall
        };
    };

    const getTypicalAttacks = function (food) {
        const rams = Math.floor(food * 0.075 / UNITS.ram.food);
        const rest = food - rams * UNITS.ram.food;

        return [
            {axe: rest, ram: rams},
            {light_cavalry: Math.floor(rest / 4), ram: rams},
            {mounted_archer: Math.floor(rest / 5), ram: rams}
        ];
    };

    /**
     * Biggest attack (in provisions) that the defense holds, whatever the kind.
     */
    const getResistance = function (defender, options) {
        const falls = (food) => getTypicalAttacks(food).some((attack) => simulate(attack, defender, options).win);
        let low = 0;
        let high = MAX_FOOD;

        if (!falls(high)) {
            return high;
        }

        while (high - low > 1) {
            const middle = (low + high) >> 1;

            if (falls(middle)) {
                high = middle;
            } else {
                low = middle;
            }
        }

        return low;
    };

    /**
     * Chance to conquer with 1, 2, 3... nobles arriving together. Each one takes 20 to 35.
     */
    const getNobleOdds = function (loyalty, nobles) {
        const odds = [];
        let states = new Map([[loyalty, 1]]);
        let done = 0;

        for (let i = 0; i < nobles; i++) {
            const next = new Map();

            states.forEach(function (chance, current) {
                for (let hit = 20; hit <= 35; hit++) {
                    // the village only changes owner below zero.
                    if (current - hit < 0) {
                        done += chance / 16;
                    } else {
                        next.set(current - hit, (next.get(current - hit) || 0) + chance / 16);
                    }
                }
            });

            states = next;
            odds.push(done);
        }

        return odds;
    };

    return {
        UNITS: UNITS,
        WEAPONS: Object.keys(WEAPONS),
        WORST_LUCK: WORST_LUCK,
        getFood: getFood,
        simulate: simulate,
        simulateAll: simulateAll,
        getResistance: getResistance,
        getNobleOdds: getNobleOdds
    };
});
