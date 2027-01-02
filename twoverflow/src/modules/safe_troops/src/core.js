/**
 * When can the troops come back? Only times here, nothing from the game.
 */
define('two/safeTroops/chain', [], function () {
    const AFTER_ATTACK = 2000;
    // the troops need this time at home to be able to leave again.
    const MINIMUM_REST = 15000;

    /**
     * Canceled troops take the same time to come back.
     *
     * @param {Number} sent When the troops left.
     * @param {Array} attacks Arrival of the attacks.
     * @return {{cancel: Number, back: Number}}
     */
    return function (sent, attacks) {
        let cancel = 0;
        let back = 0;

        attacks.slice().sort((a, b) => a - b).forEach(function (arrive) {
            // the troops are still outside in the others.
            if (!cancel || arrive > back - 1000 && arrive < back + MINIMUM_REST) {
                cancel = arrive + AFTER_ATTACK;
                back = cancel + (cancel - sent);
            }
        });

        return {
            cancel: cancel,
            back: back
        };
    };
});

define('two/safeTroops', [
    'two/Settings',
    'two/safeTroops/chain',
    'two/safeTroops/settings',
    'two/safeTroops/settings/map',
    'two/incomingAttacks',
    'two/ready',
    'two/utils',
    'conf/unitTypes',
    'helper/math',
    'queues/EventQueue',
    'Lockr'
], function (
    Settings,
    getChain,
    SETTINGS,
    SETTINGS_MAP,
    incomingAttacks,
    ready,
    utils,
    UNIT_TYPES,
    math,
    eventQueue,
    Lockr
) {
    const STORAGE_KEYS = {
        SETTINGS: 'safe_troops_settings',
        TRIPS: 'safe_troops_trips',
        LOGS: 'safe_troops_logs'
    };
    const DEFENSIVE_UNITS = [
        UNIT_TYPES.SPEAR,
        UNIT_TYPES.SWORD,
        UNIT_TYPES.ARCHER,
        UNIT_TYPES.HEAVY_CAVALRY
    ];
    const LOGS_LIMIT = 100;
    const TICK = 1000;
    // the order must arrive before the end of the time to cancel.
    const CANCEL_MARGIN = 5000;
    const RESPONSE_TIMEOUT = 15000;

    let initialized = false;
    let running = false;
    let settings;
    let intervalId;
    let logs = [];
    // troops outside, by village. Stored to bring them back after a refresh.
    let trips = {};

    const addLog = function (villageId, type, targetId) {
        logs.unshift({
            time: Date.now(),
            villageId: villageId,
            targetId: targetId,
            type: type
        });

        logs.splice(LOGS_LIMIT);
        Lockr.set(STORAGE_KEYS.LOGS, logs);
        eventQueue.trigger(eventTypeProvider.SAFE_TROOPS_UPDATE);
    };

    const storeTrips = function () {
        Lockr.set(STORAGE_KEYS.TRIPS, trips);
    };

    const getCancelTime = function () {
        return modelDataService.getGameData().getBaseData().cancel_command_duration * 1000 - CANCEL_MARGIN;
    };

    const getUnits = function (village) {
        const info = village.getUnitInfo().getUnits();
        const keep = settings.get(SETTINGS.KEEP_DEFENSE) ? DEFENSIVE_UNITS : [];
        const units = {};

        for (const unit in info) {
            if (info[unit].available > 0 && !keep.includes(unit)) {
                units[unit] = info[unit].available;
            }
        }

        return units;
    };

    /**
     * Own village without attacks. The nearest one where the troops don't
     * arrive before they have to come back.
     */
    const getRefuge = function (village, units, attacks, wait) {
        const player = modelDataService.getSelectedCharacter();
        const origin = {
            x: village.getX(),
            y: village.getY()
        };

        const refuges = Object.values(player.getVillages()).filter(function (other) {
            return other.getId() !== village.getId() && !attacks.some((attack) => attack.targetId === other.getId());
        }).map(function (other) {
            const target = {
                x: other.getX(),
                y: other.getY(),
                character_id: player.getId(),
                tribe_id: player.getTribeId()
            };

            return {
                id: other.getId(),
                distance: math.actualDistance(origin, target),
                travelTime: utils.getTravelTime(origin, target, units, 'support', {}, true)
            };
        }).sort((a, b) => a.distance - b.distance);

        return refuges.find((refuge) => refuge.travelTime > wait + CANCEL_MARGIN) || refuges[refuges.length - 1];
    };

    const takeOut = function (village, arrivals, attacks) {
        const now = Date.now();
        const villageId = village.getId();
        const units = getUnits(village);
        const trip = {
            sent: now,
            arrivals: arrivals,
            commandId: false
        };

        // also without troops, to not check the same attack again.
        trips[villageId] = trip;

        if (!Object.keys(units).length) {
            trip.done = true;
            storeTrips();
            return;
        }

        const refuge = getRefuge(village, units, attacks, getChain(now, arrivals).cancel - now);

        if (!refuge) {
            trip.done = true;
            storeTrips();
            addLog(villageId, 'no_refuge');
            return;
        }

        trip.targetId = refuge.id;
        storeTrips();

        socketService.emit(routeProvider.SEND_CUSTOM_ARMY, {
            start_village: villageId,
            target_village: refuge.id,
            type: 'support',
            units: units,
            icon: 0,
            officers: {},
            catapult_target: false
        }, function (data) {
            const id = data && (data.command_id || data.id);

            if (id && trips[villageId] === trip) {
                trip.commandId = id;
                storeTrips();
            }
        });

        addLog(villageId, 'out', refuge.id);
    };

    const findCommand = function (village, trip) {
        return village.getCommandListModel().getOutgoingCommands(true).find(function (command) {
            return trip.commandId
                ? command.id === trip.commandId
                : command.type === 'support' && !command.returning && command.targetVillageId === trip.targetId && Math.abs(command.startedAt - trip.sent) < RESPONSE_TIMEOUT;
        });
    };

    const updateTrip = function (village, trip, arrivals) {
        const now = Date.now();
        const villageId = village.getId();

        // attacks that appeared after the troops left.
        const all = trip.arrivals.concat(arrivals.filter((arrive) => !trip.arrivals.includes(arrive)));

        if (all.length !== trip.arrivals.length) {
            trip.arrivals = all;
            storeTrips();
        }

        if (trip.done) {
            // free when all the attacks that it knows arrived.
            if (Math.max(...trip.arrivals) < now) {
                delete trips[villageId];
                storeTrips();
            }

            return;
        }

        if (!trip.commandId) {
            const command = findCommand(village, trip);

            if (command) {
                trip.commandId = command.id;
                storeTrips();
            } else if (now - trip.sent > RESPONSE_TIMEOUT) {
                // keep looking a bit longer: the list can lag, and a known id can still be cancelled.
                if (now - trip.sent > RESPONSE_TIMEOUT * 3) {
                    trip.done = true;
                    storeTrips();
                    addLog(villageId, 'failed', trip.targetId);
                }
            }

            return;
        }

        const chain = getChain(trip.sent, trip.arrivals);

        if (!trip.canceled) {
            const limit = trip.sent + getCancelTime();

            if (chain.cancel > limit) {
                // can't wait outside so long: they stay safe in the other village.
                trip.done = true;
                storeTrips();
                addLog(villageId, 'stays', trip.targetId);
            } else if (now >= chain.cancel) {
                const command = findCommand(village, trip);

                if (!command || command.returning) {
                    trip.done = true;
                    storeTrips();
                    addLog(villageId, command ? 'back' : 'stays', trip.targetId);
                    return;
                }

                socketService.emit(routeProvider.COMMAND_CANCEL, {
                    command_id: trip.commandId
                });

                trip.canceled = now;
                storeTrips();
                addLog(villageId, 'back', trip.targetId);
            }
        } else if (now > trip.canceled + (trip.canceled - trip.sent)) {
            delete trips[villageId];
            storeTrips();
        }
    };

    const check = function () {
        const player = modelDataService.getSelectedCharacter();
        const attacks = incomingAttacks.getAll();
        const groupId = settings.get(SETTINGS.GROUP);
        const groupVillages = running && groupId ? modelDataService.getGroupList().getGroupVillageIds(groupId) : [];
        const lead = settings.get(SETTINGS.LEAD) * 1000;

        Object.values(player.getVillages()).forEach(function (village) {
            const villageId = village.getId();
            const trip = trips[villageId];
            const arrivals = attacks.filter((attack) => attack.targetId === villageId).map((attack) => attack.arrive);

            if (!village.isReady()) {
                return;
            }

            if (trip) {
                updateTrip(village, trip, arrivals);
            } else if (groupVillages.includes(villageId) && arrivals.length && arrivals[0] - Date.now() <= lead) {
                takeOut(village, arrivals, attacks);
            }
        });

        // villages lost while the troops were outside.
        Object.keys(trips).filter((id) => !player.getVillage(id)).forEach(function (id) {
            delete trips[id];
            storeTrips();
        });

        // stopped: only waits to bring back the troops that are outside.
        if (!running && !Object.keys(trips).length) {
            clearInterval(intervalId);
        }
    };

    const startTimer = function () {
        clearInterval(intervalId);
        intervalId = setInterval(check, TICK);
    };

    const safeTroops = {};

    safeTroops.init = function () {
        initialized = true;
        logs = Lockr.get(STORAGE_KEYS.LOGS, []);
        trips = Lockr.get(STORAGE_KEYS.TRIPS, {});

        settings = new Settings({
            settingsMap: SETTINGS_MAP,
            storageKey: STORAGE_KEYS.SETTINGS
        });

        incomingAttacks.init();

        if (Object.keys(trips).length) {
            ready(startTimer, ['all_villages_ready']);
        }
    };

    safeTroops.start = function () {
        if (!settings.get(SETTINGS.GROUP)) {
            utils.notif('error', $filter('i18n')('group_first', $rootScope.loc.ale, 'safe_troops'));
            return;
        }

        running = true;
        incomingAttacks.load();

        ready(function () {
            if (running) {
                startTimer();
            }
        }, ['all_villages_ready']);

        eventQueue.trigger(eventTypeProvider.SAFE_TROOPS_START);
    };

    safeTroops.stop = function () {
        running = false;
        eventQueue.trigger(eventTypeProvider.SAFE_TROOPS_STOP);
    };

    safeTroops.getLogs = function () {
        return logs;
    };

    safeTroops.getSettings = function () {
        return settings;
    };

    safeTroops.isInitialized = function () {
        return initialized;
    };

    safeTroops.isRunning = function () {
        return running;
    };

    return safeTroops;
});
