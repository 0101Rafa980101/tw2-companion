/**
 * Battles that already happened: fill the simulator with them and compare the
 * calculation with the real result.
 */
define('two/battleReports', [
    'two/battle',
    'helper/time',
    'Lockr'
], function (
    battle,
    timeHelper,
    Lockr
) {
    const TIMEOUT = 15000;
    const PAGE = 100;
    const PAGES = 3;
    const READ_LIMIT = 15;
    const SAVED_LIMIT = 300;
    // comparing is slow, the window shows only these.
    const COMPARED_LIMIT = 60;
    const STORAGE_KEY = 'battle_reports';
    // the attacker lost nothing.
    const NO_LOSSES = 1;
    const RESOURCES = ['wood', 'clay', 'iron'];

    const request = function (route, data) {
        return new Promise(function (resolve, reject) {
            // the game doesn't answer the callback when the order is refused.
            const timer = setTimeout(() => reject('error_reports'), TIMEOUT);

            socketService.emit(route, data, function (response) {
                clearTimeout(timer);
                resolve(response || {});
            });
        });
    };

    const getUnits = function (units) {
        const result = {};

        for (const unit in units || {}) {
            const amount = parseInt(units[unit], 10) || 0;

            if (amount > 0 && battle.UNITS[unit]) {
                result[unit] = amount;
            }
        }

        return result;
    };

    const toPercent = (value, standard) => typeof value === 'number' ? Math.round(value * 1000) / 10 : standard;

    /**
     * @param {Object} data Answer of REPORT_GET.
     * @param {Number} time Seconds of the server.
     * @return {Object|Boolean} False if it isn't a battle.
     */
    const parse = function (data, time) {
        const report = data[data.type];

        if (!report || !report.attUnits) {
            return false;
        }

        const luck = toPercent(report.luck, 100) - 100;
        const morale = toPercent(report.morale, 100);
        const faithAttack = toPercent(report.attFaith, 100);
        const grandmaster = !!(report.officers && report.officers.leader);
        // what the game used beyond faith, morale and luck comes from the officer and the tribe.
        const known = faithAttack / 100 * morale / 100 * (1 + luck / 100) * 100 + (grandmaster ? 10 : 0);
        const wall = typeof report.wallBefore === 'number' ? report.wallBefore : (report.wallBonus || 0) / 0.05;

        return {
            id: data.id,
            date: timeHelper.server2ClientTime(time),
            attacker: {
                name: report.attVillageName,
                x: report.attVillageX,
                y: report.attVillageY,
                units: getUnits(report.attUnits),
                losses: getUnits(report.attLosses)
            },
            defender: {
                name: report.defVillageName,
                x: report.defVillageX,
                y: report.defVillageY,
                units: getUnits(report.defUnits),
                losses: getUnits(report.defLosses)
            },
            // when nobody comes back the attacker doesn't see the defense.
            hidden: !report.defUnits,
            win: !!report.attWon,
            haul: report.haul ? RESOURCES.reduce((sum, type) => sum + (parseInt(report.haul[type], 10) || 0), 0) : 0,
            wallAfter: typeof report.wallAfter === 'number' ? report.wallAfter : null,
            options: {
                luck: Math.round(luck * 10) / 10,
                morale: morale,
                faithAttack: faithAttack,
                faithDefense: toPercent(report.defFaith, 100),
                grandmaster: grandmaster,
                tribe: typeof report.attModifier === 'number' ? Math.max(0, Math.min(30, Math.round(report.attModifier * 100 - known))) : 0,
                night: !!report.night && report.night !== 1,
                wall: Math.max(0, Math.min(20, Math.round(wall)))
            }
        };
    };

    const getShare = (part, whole) => whole ? Math.round(part / whole * 1000) / 10 : 0;

    /**
     * Weapon of the paladins isn't in the report: use the one closer to what happened.
     */
    const getWeapons = function (army) {
        const weapons = [['', 0]];

        if (army.knight) {
            battle.WEAPONS.filter((unit) => army[unit]).forEach((unit) => [1, 2, 3].forEach((level) => weapons.push([unit, level])));
        }

        return weapons;
    };

    /**
     * @return {Object|Boolean} Real and calculated losses, false when the defense isn't known.
     */
    const compare = function (report) {
        const attackFood = battle.getFood(report.attacker.units);
        const defenseFood = battle.getFood(report.defender.units);
        let best = false;

        if (report.hidden || !attackFood) {
            return false;
        }

        const real = {
            win: report.win,
            attackerLoss: getShare(battle.getFood(report.attacker.losses), attackFood),
            defenderLoss: getShare(battle.getFood(report.defender.losses), defenseFood)
        };

        getWeapons(report.attacker.units).forEach(function ([attackWeapon, attackWeaponLevel]) {
            getWeapons(report.defender.units).forEach(function ([defenseWeapon, defenseWeaponLevel]) {
                const result = battle.simulate(report.attacker.units, report.defender.units, Object.assign({}, report.options, {
                    attackWeapon: attackWeapon,
                    attackWeaponLevel: attackWeaponLevel,
                    defenseWeapon: defenseWeapon,
                    defenseWeaponLevel: defenseWeaponLevel
                }));
                const attackerLoss = getShare(attackFood - battle.getFood(result.attacker), attackFood);
                const defenderLoss = getShare(defenseFood - battle.getFood(result.defender), defenseFood);
                const error = Math.max(Math.abs(attackerLoss - real.attackerLoss), Math.abs(defenderLoss - real.defenderLoss));

                // the simplest one wins the ties.
                if (!best || error < best.error - 0.05) {
                    best = {
                        win: result.win,
                        attackerLoss: attackerLoss,
                        defenderLoss: defenderLoss,
                        error: error,
                        attackWeapon: attackWeapon,
                        attackWeaponLevel: attackWeaponLevel,
                        defenseWeapon: defenseWeapon,
                        defenseWeaponLevel: defenseWeaponLevel
                    };
                }
            });
        });

        return {
            real: real,
            calculated: best,
            right: best.win === real.win,
            error: Math.round(best.error * 10) / 10,
            guessed: !!(best.attackWeapon || best.defenseWeapon)
        };
    };

    const getStorageKey = () => STORAGE_KEY + '_' + modelDataService.getSelectedCharacter().getWorldId();

    const battleReports = {};

    battleReports.parse = parse;
    battleReports.compare = compare;

    /**
     * Battles already read on this computer, the newest on top. The comparison is
     * always made with the current calculation.
     */
    battleReports.getSaved = function () {
        return Lockr.get(getStorageKey(), [], true).slice(0, COMPARED_LIMIT).map((report) => Object.assign(report, {
            comparison: compare(report)
        }));
    };

    // Monday, at noon because of the change of hour.
    const getWeekStart = function (time) {
        const day = new Date(time);

        day.setHours(12, 0, 0, 0);
        day.setDate(day.getDate() - (day.getDay() + 6) % 7);

        return day.getTime();
    };

    /**
     * Troops lost and killed, in provisions, and what was brought.
     *
     * @param {Array<String>} own Coordinates of the player villages, as "500|500".
     * @return {{battles: Array, weeks: Array}} The newest on top.
     */
    battleReports.getBalance = function (own) {
        const isOwn = (side) => own.includes(side.x + '|' + side.y);
        const weeks = {};
        const battles = [];

        Lockr.get(getStorageKey(), [], true).forEach(function (report) {
            // the ones read by the old versions don't say the side.
            const side = report.side || (isOwn(report.attacker) ? 'attacker' : isOwn(report.defender) ? 'defender' : false);

            if (!side) {
                return;
            }

            const other = side === 'attacker' ? 'defender' : 'attacker';
            const unknown = side === 'attacker' && report.hidden;
            const entry = {
                id: report.id,
                date: report.date,
                side: side,
                name: report[other].name,
                x: report[other].x,
                y: report[other].y,
                win: side === 'attacker' ? report.win : !report.win,
                lost: battle.getFood(report[side].losses),
                killed: unknown ? 0 : battle.getFood(report[other].losses),
                unknown: unknown,
                haul: (report.haul || 0) * (side === 'attacker' ? 1 : -1)
            };
            const start = getWeekStart(report.date);
            const week = weeks[start] = weeks[start] || {
                week: start,
                battles: 0,
                wins: 0,
                lost: 0,
                killed: 0,
                unknown: 0,
                haul: 0
            };

            entry.worth = !unknown && entry.killed >= entry.lost;
            week.battles++;
            week.wins += entry.win ? 1 : 0;
            week.unknown += unknown ? 1 : 0;
            ['lost', 'killed', 'haul'].forEach((key) => {
                week[key] += entry[key];
            });
            battles.push(entry);
        });

        return {
            battles: battles.sort((a, b) => b.date - a.date),
            weeks: Object.values(weeks).sort((a, b) => b.week - a.week)
        };
    };

    /**
     * Read the new battles with losses. Farming without losses says nothing about the calculation.
     *
     * @return {Promise} Amount of new battles.
     */
    battleReports.load = async function () {
        const saved = Lockr.get(getStorageKey(), [], true);
        const known = {};
        const found = [];

        saved.forEach((report) => {
            known[report.id] = true;
        });

        for (let page = 0; page < PAGES && found.length < READ_LIMIT; page++) {
            const list = await request(routeProvider.REPORT_GET_LIST_REVERSE, {
                offset: page * PAGE,
                count: PAGE,
                query: '',
                types: ['attack', 'defense'],
                filters: []
            });
            const reports = list.reports || [];

            found.push(...reports.filter((report) => !known[report.id] && (report.type === 'defense' || report.result !== NO_LOSSES)));

            if (reports.length < PAGE) {
                break;
            }
        }

        const added = [];

        try {
            for (const item of found.slice(0, READ_LIMIT)) {
                const report = parse(await request(routeProvider.REPORT_GET, {
                    id: item.id
                }), item.time_created);

                if (report) {
                    report.id = item.id;
                    report.side = item.type === 'defense' ? 'defender' : 'attacker';
                    added.push(report);
                }
            }
        } finally {
            // keeps the ones already read if the game stops answering in the middle.
            if (added.length) {
                Lockr.set(getStorageKey(), added.concat(saved).sort((a, b) => b.date - a.date).slice(0, SAVED_LIMIT));
            }
        }

        return added.length;
    };

    /**
     * @return {Object|Boolean} How close the calculation is to the real battles.
     */
    battleReports.getAccuracy = function (reports) {
        const compared = reports.filter((report) => report.comparison);

        return compared.length > 0 && {
            total: compared.length,
            right: compared.filter((report) => report.comparison.right).length,
            error: Math.round(compared.reduce((sum, report) => sum + report.comparison.error, 0) / compared.length * 10) / 10,
            worst: Math.max(...compared.map((report) => report.comparison.error))
        };
    };

    return battleReports;
});
