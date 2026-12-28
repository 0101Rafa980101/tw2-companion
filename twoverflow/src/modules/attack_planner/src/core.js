define('two/attackPlanner', [
    'two/Settings',
    'two/attackPlanner/settings',
    'two/attackPlanner/settings/map',
    'two/battle',
    'two/attackStrategies',
    'two/mapData',
    'two/commandQueue',
    'two/commandQueue/types/dates',
    'two/commandQueue/types/events',
    'two/utils',
    'conf/unitTypes',
    'helper/math',
    'helper/time',
    'struct/MapData'
], function (
    Settings,
    SETTINGS,
    SETTINGS_MAP,
    battle,
    strategies,
    twoMapData,
    commandQueue,
    DATE_TYPES,
    EVENT_CODES,
    utils,
    UNIT_TYPES,
    $math,
    timeHelper,
    mapData
) {
    const OFFENSIVE_UNITS = [
        UNIT_TYPES.AXE,
        UNIT_TYPES.LIGHT_CAVALRY,
        UNIT_TYPES.MOUNTED_ARCHER,
        UNIT_TYPES.RAM,
        UNIT_TYPES.CATAPULT
    ];

    let initialized = false;
    let settings;

    const pad = (value, size = 2) => String(value).padStart(size, '0');

    /**
     * Same format and same clock of the Commander.
     */
    const formatTime = function (ms) {
        const date = new Date(ms);
        const time = [pad(date.getHours()), pad(date.getMinutes()), pad(date.getSeconds()), pad(date.getMilliseconds(), 3)].join(':');

        return time + ' ' + [pad(date.getDate()), pad(date.getMonth() + 1), date.getFullYear()].join('/');
    };

    const getNow = function () {
        return timeHelper.gameTime() + utils.getTimeOffset();
    };

    const parseTarget = function (coords) {
        const match = /^\D*(\d{2,3})\D+(\d{2,3})\D*$/.exec(coords || '');

        if (!match) {
            throw 'error_target';
        }

        return {
            x: parseInt(match[1], 10),
            y: parseInt(match[2], 10)
        };
    };

    const getTarget = function (coords) {
        const match = /^\D*(\d{2,3})\D+(\d{2,3})\D*$/.exec(coords || '');

        return new Promise(function (resolve, reject) {
            if (!match) {
                return reject('error_target');
            }

            mapData.loadTownDataAsync(parseInt(match[1], 10), parseInt(match[2], 10), 1, 1, function (village) {
                if (village && village.id) {
                    resolve(village);
                } else {
                    reject('error_target');
                }
            });
        });
    };

    const getArrive = function (date) {
        if (!utils.isValidDateTime(date || '')) {
            throw 'error_date';
        }

        const arrive = utils.getTimeFromString(date.trim());

        if (arrive <= getNow()) {
            throw 'error_past';
        }

        return arrive;
    };

    /**
     * What waits in the Commander already has its soldiers.
     */
    const withoutWaiting = function (villageId, units) {
        commandQueue.getWaitingCommands().forEach(function (command) {
            if (command.origin.id !== villageId) {
                return;
            }

            for (const name in command.units) {
                const amount = command.units[name];

                if (!units[name]) {
                    continue;
                }

                if (amount === '*') {
                    units[name] = 0;
                } else if (amount < 0) {
                    // negative: everything except this amount.
                    units[name] = Math.min(units[name], -amount);
                } else {
                    units[name] = Math.max(0, units[name] - amount);
                }

                if (!units[name]) {
                    delete units[name];
                }
            }
        });

        return units;
    };

    const getUnits = function (village, names) {
        const info = village.isReady() ? village.getUnitInfo().getUnits() : {};
        const field = settings.get(SETTINGS.COUNT_AWAY) ? 'total' : 'available';
        const units = {};

        names.forEach(function (name) {
            if (info[name] && info[name][field] > 0) {
                units[name] = info[name][field];
            }
        });

        return withoutWaiting(village.getId(), units);
    };

    const getVillages = function () {
        const groupId = settings.get(SETTINGS.GROUP);
        const ids = groupId ? modelDataService.getGroupList().getGroupVillageIds(groupId) : false;

        return Object.values(modelDataService.getSelectedCharacter().getVillages()).filter(function (village) {
            return !ids || ids.includes(village.getId());
        });
    };

    const createRow = function (village, target, units, type, arrive, kind) {
        const origin = {
            id: village.getId(),
            name: village.getName(),
            x: village.getX(),
            y: village.getY()
        };
        const travelTime = utils.getTravelTime(origin, target, units, type, {}, true);
        const send = arrive - travelTime;

        return {
            origin: origin,
            target: target,
            units: units,
            type: type,
            kind: kind,
            arrive: arrive,
            send: send,
            sendDate: formatTime(send),
            late: send <= getNow(),
            use: send > getNow()
        };
    };

    const MAX_FAKE_TARGETS = 40;

    /**
     * @param {String} typed Any text with coordinates.
     * @return {Promise} Villages, without the repeated, the own and the one of the real attack.
     */
    const getFakeTargets = async function (typed, coords) {
        const own = modelDataService.getSelectedCharacter().getVillages();
        const real = /^\D*(\d{2,3})\D+(\d{2,3})\D*$/.exec(coords || '');
        const skip = real ? [real[1] + '|' + real[2]] : [];
        const list = (String(typed || '').match(/\d{1,3}\s*\|\s*\d{1,3}/g) || []).map((text) => text.replace(/\s/g, '')).filter(function (text, i, all) {
            return all.indexOf(text) === i && !skip.includes(text);
        });

        if (list.length > MAX_FAKE_TARGETS) {
            throw 'error_too_many';
        }

        const targets = await Promise.all(list.map((text) => getTarget(text).catch(() => false)));
        const valid = targets.filter((village) => village && !own[village.id]);

        if (!valid.length) {
            throw 'error_fake_targets';
        }

        return {
            targets: valid,
            // wrong coordinates or own villages.
            ignored: list.length - valid.length
        };
    };

    const attackPlanner = {};

    attackPlanner.OFFENSIVE_UNITS = OFFENSIVE_UNITS;
    attackPlanner.formatTime = formatTime;
    // the interface replaces it.
    attackPlanner.openWith = noop;
    attackPlanner.getNow = getNow;
    attackPlanner.withoutWaiting = withoutWaiting;
    attackPlanner.parseTarget = parseTarget;
    attackPlanner.parseArrive = getArrive;

    /**
     * When each village has to send to arrive all at the same time.
     *
     * @param {Object} options {coords, date, type, units}
     * @return {Promise} Rows, the first to leave on top.
     */
    attackPlanner.getPlan = function (options) {
        return getTarget(options.coords).then(function (target) {
            const arrive = getArrive(options.date);
            const rows = getVillages().filter(function (village) {
                return village.getId() !== target.id;
            }).map(function (village) {
                return [village, getUnits(village, options.units)];
            }).filter(function ([, units]) {
                return Object.keys(units).length;
            }).map(function ([village, units]) {
                return createRow(village, target, units, options.type, arrive, options.type);
            });

            if (!rows.length) {
                throw 'error_troops';
            }

            return rows.sort((a, b) => a.send - b.send);
        });
    };

    /**
     * @param {Object} options {strategy, coords, date, units, gap, fake, demolish}
     * @return {Promise} {rows, missing, ignored}, the first to leave on top.
     */
    attackPlanner.getStrategy = async function (options) {
        const name = options.strategy;
        const arrive = getArrive(options.date);
        const needsFakes = name === 'fakes' || name === 'disguise';
        const target = name === 'fakes' ? false : await getTarget(options.coords);
        const fakes = needsFakes ? await getFakeTargets(options.fake.targets, name === 'fakes' ? '' : options.coords) : {targets: [], ignored: 0};
        const names = Object.values(UNIT_TYPES).filter((unit) => unit !== UNIT_TYPES.SNOB && unit !== UNIT_TYPES.KNIGHT);
        const plan = {
            villages: getVillages().map((village) => ({
                village: village,
                home: getUnits(village, names)
            })),
            arrive: arrive,
            createRow: createRow,
            interval: settings.get(SETTINGS.NOBLE_INTERVAL),
            clearGap: settings.get(SETTINGS.CLEAR_GAP),
            random: Math.random
        };
        const result = name === 'fakes' ? strategies.fakes(plan, fakes.targets, options)
            : name === 'disguise' ? strategies.disguise(plan, target, fakes.targets, options.units, options)
                : strategies[name](plan, target, options.units, options);

        if (!result.rows.length) {
            throw 'error_troops';
        }

        result.rows.sort((a, b) => a.send - b.send);
        result.ignored = fakes.ignored;

        return result;
    };

    /**
     * Villages of the same player, or of the same tribe, close to the target.
     *
     * @return {Promise} Coordinates.
     */
    attackPlanner.findFakeTargets = async function (coords, type, amount) {
        const target = await getTarget(coords);
        const player = modelDataService.getSelectedCharacter();
        const field = type === 'tribe' ? 'tribe_id' : 'character_id';

        if (!target.character_id) {
            throw 'error_barbarian';
        }

        const villages = await new Promise((resolve) => twoMapData.load(resolve));
        const found = villages.filter(function (village) {
            return target[field] && village[field] === target[field] && village.id !== target.id && village.character_id !== player.getId();
        }).sort(function (a, b) {
            return $math.actualDistance(target, a) - $math.actualDistance(target, b);
        }).slice(0, Math.max(1, Math.min(MAX_FAKE_TARGETS, parseInt(amount, 10) || 10)));

        if (!found.length) {
            throw 'error_no_found';
        }

        return found.map((village) => village.x + '|' + village.y);
    };

    /**
     * Villages with nobles at home.
     */
    attackPlanner.getNobleVillages = function () {
        return Object.values(modelDataService.getSelectedCharacter().getVillages()).map(function (village) {
            return {
                id: village.getId(),
                name: village.getName(),
                nobles: getUnits(village, [UNIT_TYPES.SNOB])[UNIT_TYPES.SNOB] || 0
            };
        }).filter((village) => village.nobles > 0);
    };

    /**
     * Attacks to clear the village and the nobles right after.
     *
     * @param {Object} options {coords, date, villageId, nobles, escort, clear}
     * @return {Promise} Rows, by order of arrival.
     */
    attackPlanner.getNobleTrain = function (options) {
        return getTarget(options.coords).then(function (target) {
            const arrive = getArrive(options.date);
            const origin = modelDataService.getSelectedCharacter().getVillage(options.villageId);
            const nobles = parseInt(options.nobles, 10);

            if (!origin || !(nobles > 0)) {
                throw 'error_nobles';
            }

            const home = getUnits(origin, OFFENSIVE_UNITS.concat(UNIT_TYPES.SNOB));
            const escort = {};

            if (nobles > (home[UNIT_TYPES.SNOB] || 0)) {
                throw 'error_nobles';
            }

            for (const unit in options.escort) {
                const amount = parseInt(options.escort[unit], 10) || 0;

                if (amount > 0) {
                    if (amount * nobles > (home[unit] || 0)) {
                        throw 'error_escort';
                    }

                    escort[unit] = amount;
                    home[unit] -= amount * nobles;
                }
            }

            delete home[UNIT_TYPES.SNOB];

            const rows = [];

            if (options.clear) {
                const clearArrive = arrive - settings.get(SETTINGS.CLEAR_GAP);

                getVillages().concat(origin).filter(function (village, index, villages) {
                    return village.getId() !== target.id && villages.indexOf(village) === index;
                }).forEach(function (village) {
                    // the village of the nobles sends what is left after the escorts.
                    const units = village === origin ? home : getUnits(village, OFFENSIVE_UNITS);

                    for (const unit in units) {
                        if (!units[unit]) {
                            delete units[unit];
                        }
                    }

                    if (Object.keys(units).length) {
                        rows.push(createRow(village, target, units, 'attack', clearArrive, 'clear'));
                    }
                });
            }

            for (let i = 0; i < nobles; i++) {
                const units = Object.assign({[UNIT_TYPES.SNOB]: 1}, escort);

                rows.push(createRow(origin, target, units, 'attack', arrive + i * settings.get(SETTINGS.NOBLE_INTERVAL), 'noble'));
            }

            // without the nobles in time there is no train.
            if (rows.some((row) => row.kind === 'noble' && row.late)) {
                throw 'error_late';
            }

            return rows;
        });
    };

    /**
     * Add the chosen rows to the Commander: all of them or none.
     *
     * @return {Promise} Amount of commands.
     */
    attackPlanner.schedule = async function (rows) {
        const chosen = rows.filter((row) => row.use && !row.scheduled);
        const added = [];

        if (!chosen.length) {
            throw 'error_none';
        }

        try {
            for (const row of chosen) {
                added.push(await commandQueue.addCommand(
                    row.origin,
                    row.target,
                    formatTime(row.arrive),
                    DATE_TYPES.ARRIVE,
                    row.units,
                    {},
                    row.type,
                    row.catapultTarget
                ));
            }
        } catch (error) {
            added.forEach(function (command) {
                commandQueue.removeCommand(command, EVENT_CODES.COMMAND_REMOVED);
            });

            throw 'error_schedule';
        }

        chosen.forEach(function (row) {
            row.scheduled = true;
            row.use = false;
        });

        return chosen.length;
    };

    /**
     * @param {Array} rows
     * @param {Object} defense {units, wall, morale}
     * @param {Object} bonus Paladins, weapons, officer, tribe, faith and night.
     * @return {Object|Boolean} {attacks, units, options} for the simulator, false without attacks.
     */
    attackPlanner.getBattleInput = function (rows, defense, bonus) {
        const attacks = rows.filter((row) => (row.use || row.scheduled) && row.type === 'attack' && row.kind !== 'noble' && row.kind !== 'fake')
            // the battles happen by order of arrival.
            .sort((a, b) => (a.arrive || 0) - (b.arrive || 0))
            .map((row) => row.units);
        const units = {};
        const extra = bonus || {};
        const getNumber = (value, standard) => value === undefined ? standard : parseFloat(value);

        if (!attacks.length) {
            return false;
        }

        for (const unit in defense.units) {
            units[unit] = Math.max(0, parseInt(defense.units[unit], 10) || 0);
        }

        if (extra.defensePaladin) {
            units[UNIT_TYPES.KNIGHT] = Math.max(1, units[UNIT_TYPES.KNIGHT] || 0);
        }

        if (extra.attackPaladin) {
            // there's only one weapon, so the paladin goes with the biggest attack.
            const biggest = attacks.reduce((a, b) => battle.getFood(b) > battle.getFood(a) ? b : a);

            attacks[attacks.indexOf(biggest)] = Object.assign({}, biggest, {
                [UNIT_TYPES.KNIGHT]: 1
            });
        }

        return {
            attacks: attacks,
            units: units,
            options: {
                attackWeapon: extra.attackWeapon,
                attackWeaponLevel: getNumber(extra.attackWeaponLevel, 0),
                defenseWeapon: extra.defenseWeapon,
                defenseWeaponLevel: getNumber(extra.defenseWeaponLevel, 0),
                faithAttack: getNumber(extra.faithAttack, 100),
                faithDefense: getNumber(extra.faithDefense, 100),
                tribe: getNumber(extra.tribe, 0),
                grandmaster: !!extra.grandmaster,
                night: !!extra.night,
                wall: Math.max(0, Math.min(20, parseInt(defense.wall, 10) || 0)),
                morale: Math.max(1, Math.min(100, parseInt(defense.morale, 10) || 100)),
                luck: 0
            }
        };
    };

    /**
     * @return {Object|Boolean} Result with the worst luck and with none.
     */
    attackPlanner.getBattle = function (rows, defense, bonus) {
        const input = attackPlanner.getBattleInput(rows, defense, bonus);

        if (!input) {
            return false;
        }

        const worst = battle.simulateAll(input.attacks, input.units, Object.assign({}, input.options, {
            luck: battle.WORST_LUCK
        }));
        const normal = battle.simulateAll(input.attacks, input.units, input.options);

        return {
            input: input,
            verdict: worst.win ? 'win' : normal.win ? 'maybe' : 'lose',
            worst: worst,
            normal: normal
        };
    };

    attackPlanner.init = function () {
        initialized = true;

        settings = new Settings({
            settingsMap: SETTINGS_MAP,
            storageKey: 'attack_planner_settings'
        });
    };

    attackPlanner.getSettings = function () {
        return settings;
    };

    attackPlanner.isInitialized = function () {
        return initialized;
    };

    return attackPlanner;
});
