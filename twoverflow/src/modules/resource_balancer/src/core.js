/**
 * Decide who sends what. Only numbers here, nothing from the game.
 */
define('two/resourceBalancer/plan', [
    'helper/math'
], function (
    math
) {
    const RESOURCES = [
        'wood',
        'clay',
        'iron'
    ];
    const MERCHANT_LOAD = 1000;

    /**
     * @param {Array} villages {id, x, y, storage, stock, incoming, reserve, merchants}
     * @param {Object} options {minimum, target, keep, maxDistance} The first three in % of the storage.
     * @return {Array} {from, to, wood, clay, iron}
     */
    return function (villages, options) {
        const target = Math.min(options.target, options.keep);
        const transfers = [];

        const states = villages.map(function (village) {
            const state = {
                village: village,
                merchants: village.merchants,
                spare: {},
                need: {},
                lowest: 100
            };

            RESOURCES.forEach(function (type) {
                const expected = village.stock[type] + village.incoming[type];
                const percent = expected / village.storage * 100;
                // the next building may cost more than what the village has to keep.
                const keep = Math.max(village.storage * options.keep / 100, village.reserve[type]);

                state.spare[type] = Math.max(0, village.stock[type] - keep);
                state.need[type] = percent < options.minimum ? village.storage * target / 100 - expected : 0;
                state.lowest = Math.min(state.lowest, percent);
            });

            return state;
        });

        states.filter(function (state) {
            return RESOURCES.some((type) => state.need[type] > 0);
        }).sort(function (a, b) {
            return a.lowest - b.lowest;
        }).forEach(function (receiver) {
            states.filter(function (donor) {
                return donor !== receiver && math.actualDistance(donor.village, receiver.village) <= options.maxDistance;
            }).sort(function (a, b) {
                return math.actualDistance(a.village, receiver.village) - math.actualDistance(b.village, receiver.village);
            }).forEach(function (donor) {
                const amounts = {};
                let total = 0;

                RESOURCES.forEach(function (type) {
                    amounts[type] = Math.max(0, Math.min(donor.spare[type], receiver.need[type]));
                    total += amounts[type];
                });

                const capacity = donor.merchants * MERCHANT_LOAD;

                // don't use a merchant for almost nothing.
                if (Math.min(total, capacity) < MERCHANT_LOAD) {
                    return;
                }

                const scale = Math.min(1, capacity / total);
                let sent = 0;

                RESOURCES.forEach(function (type) {
                    amounts[type] = Math.floor(amounts[type] * scale);
                    donor.spare[type] -= amounts[type];
                    receiver.need[type] -= amounts[type];
                    sent += amounts[type];
                });

                donor.merchants -= Math.ceil(sent / MERCHANT_LOAD);
                transfers.push({
                    from: donor.village.id,
                    to: receiver.village.id,
                    wood: amounts.wood,
                    clay: amounts.clay,
                    iron: amounts.iron
                });
            });
        });

        return transfers;
    };
});

define('two/resourceBalancer', [
    'two/Settings',
    'two/resourceBalancer/plan',
    'two/resourceBalancer/settings',
    'two/resourceBalancer/settings/map',
    'two/resourceBalancer/settings/updates',
    'two/ready',
    'helper/time',
    'queues/EventQueue',
    'Lockr'
], function (
    Settings,
    createPlan,
    SETTINGS,
    SETTINGS_MAP,
    UPDATES,
    ready,
    timeHelper,
    eventQueue,
    Lockr
) {
    const STORAGE_KEYS = {
        SETTINGS: 'resource_balancer_settings',
        LOGS: 'resource_balancer_logs'
    };
    const RESOURCES = [
        'wood',
        'clay',
        'iron'
    ];
    const LOGS_LIMIT = 100;
    const RESPONSE_TIMEOUT = 10000;

    let initialized = false;
    let running = false;
    let settings;
    let localSettings;
    let intervalId;
    let cycleId = 0;
    let logs = [];
    let lastCheck = false;

    const getVillages = function () {
        const player = modelDataService.getSelectedCharacter();
        const groupId = localSettings[SETTINGS.GROUP];
        const groupVillages = groupId ? modelDataService.getGroupList().getGroupVillageIds(groupId) : false;

        return Object.values(player.getVillages()).filter(function (village) {
            return village.isReady() && (!groupVillages || groupVillages.includes(village.getId()));
        });
    };

    /**
     * Resources already on the way to the village. The game only keeps a new
     * transport in the village that sends it, so all the villages are checked.
     */
    const getIncoming = function (villageId) {
        const incoming = {
            wood: 0,
            clay: 0,
            iron: 0
        };
        const known = {};

        Object.values(modelDataService.getSelectedCharacter().getVillages()).forEach(function (village) {
            const trades = village.getTradeListModel();

            (trades ? trades.getModels() : []).forEach(function (transport) {
                if (transport.returning || transport.targetVillageId !== villageId || known[transport.id] || transport.completedAt < Date.now()) {
                    return;
                }

                known[transport.id] = true;

                RESOURCES.forEach(function (type) {
                    incoming[type] += parseInt(transport.data['res_' + type], 10) || 0;
                });
            });
        });

        return incoming;
    };

    /**
     * Next building of the village, only while the Builder is working.
     */
    const getBuilderPlan = function (villageId) {
        let builderQueue;

        // the Builder may be missing or start after this module.
        try {
            builderQueue = require('two/builderQueue');
        } catch (e) {
            return false;
        }

        return builderQueue.isRunning() ? builderQueue.getVillagePlan(villageId) : false;
    };

    const getVillageState = function (village) {
        if (!village.isInitialized()) {
            villageService.initializeVillage(village);
        }

        resourceService.updateMaxStorage(village);
        // the game updates the villages that are not open little by little.
        resourceService.compute(village);

        const resources = village.getResources();
        const computed = resources.getComputed();
        const plan = getBuilderPlan(village.getId());
        const state = {
            id: village.getId(),
            name: village.getName(),
            x: village.getX(),
            y: village.getY(),
            storage: resources.getMaxStorage(),
            incoming: getIncoming(village.getId()),
            stock: {},
            reserve: {},
            merchants: 0
        };

        RESOURCES.forEach(function (type) {
            state.stock[type] = computed[type].currentStock;
            state.reserve[type] = plan && plan.costs ? plan.costs[type] || 0 : 0;
        });

        return state;
    };

    const getOptions = function () {
        return {
            minimum: localSettings[SETTINGS.MINIMUM],
            target: localSettings[SETTINGS.TARGET],
            keep: localSettings[SETTINGS.KEEP],
            maxDistance: localSettings[SETTINGS.MAX_DISTANCE]
        };
    };

    const requestMerchants = function (villageId) {
        return new Promise(function (resolve) {
            // without an answer the village doesn't send anything.
            setTimeout(() => resolve(0), RESPONSE_TIMEOUT);

            socketService.emit(routeProvider.TRADING_GET_MERCHANT_STATUS, {
                village_id: villageId
            }, function (data) {
                resolve(Math.max(0, (data.free || 0) - localSettings[SETTINGS.PRESERVE_MERCHANTS]));
            });
        });
    };

    const setResult = function (result) {
        lastCheck = {
            time: timeHelper.gameTime(),
            result: result
        };
        eventQueue.trigger(eventTypeProvider.RESOURCE_BALANCER_SENT);
    };

    const send = function (transfer) {
        // the server only answers when it accepts.
        const failTimer = setTimeout(() => setResult('failed'), RESPONSE_TIMEOUT);

        socketService.emit(routeProvider.TRADING_SEND_RESOURCES, {
            start_village: transfer.from,
            target_village: transfer.to,
            wood: transfer.wood,
            clay: transfer.clay,
            iron: transfer.iron
        }, function () {
            clearTimeout(failTimer);
            logs.unshift(Object.assign({
                time: timeHelper.gameTime()
            }, transfer));

            logs.splice(LOGS_LIMIT);
            Lockr.set(STORAGE_KEYS.LOGS, logs);
            eventQueue.trigger(eventTypeProvider.RESOURCE_BALANCER_SENT);
        });
    };

    /**
     * Why there is nothing to send, even with all the merchants free.
     */
    const getReason = function (states) {
        const options = getOptions();
        const isLow = (state) => RESOURCES.some((type) => (state.stock[type] + state.incoming[type]) / state.storage * 100 < options.minimum);

        if (states.length < 2) {
            return 'one_village';
        }

        return states.some(isLow) ? 'no_spare' : 'balanced';
    };

    const getStates = function () {
        // the transports must be known, otherwise the same resources would be sent twice.
        return getVillages().filter((village) => village.getTradeListModel()).map(getVillageState);
    };

    const balanceCycle = function () {
        const id = ++cycleId;
        const states = getStates();

        // which villages would send if there were enough merchants?
        states.forEach(function (state) {
            state.merchants = Infinity;
        });

        const donors = createPlan(states, getOptions()).map((transfer) => transfer.from);

        if (!donors.length) {
            setResult(getReason(states));
            return;
        }

        const requests = states.map(function (state) {
            state.merchants = 0;

            return donors.includes(state.id)
                ? requestMerchants(state.id).then(function (merchants) {
                    state.merchants = merchants;
                })
                : null;
        });

        Promise.all(requests).then(function () {
            if (running && id === cycleId) {
                const transfers = createPlan(states, getOptions());

                setResult(transfers.length ? 'sent' : 'no_merchants');
                transfers.forEach(send);
            }
        });
    };

    const startTimer = function () {
        clearInterval(intervalId);
        intervalId = setInterval(balanceCycle, localSettings[SETTINGS.CHECK_INTERVAL]);
        balanceCycle();
    };

    const resourceBalancer = {};

    resourceBalancer.init = function () {
        initialized = true;
        logs = Lockr.get(STORAGE_KEYS.LOGS, []);

        settings = new Settings({
            settingsMap: SETTINGS_MAP,
            storageKey: STORAGE_KEYS.SETTINGS
        });

        settings.onChange(function (changes, updates) {
            localSettings = settings.getAll();

            if (running && updates[UPDATES.INTERVAL]) {
                startTimer();
            }
        });

        localSettings = settings.getAll();
    };

    resourceBalancer.start = function () {
        running = true;

        ready(function () {
            if (running) {
                startTimer();
            }
        }, ['all_villages_ready']);

        eventQueue.trigger(eventTypeProvider.RESOURCE_BALANCER_START);
    };

    resourceBalancer.stop = function () {
        running = false;
        clearInterval(intervalId);
        eventQueue.trigger(eventTypeProvider.RESOURCE_BALANCER_STOP);
    };

    /**
     * What the balancer sees now: percentages of each village and what it would do.
     */
    resourceBalancer.getStatus = function () {
        const states = getStates();

        states.forEach(function (state) {
            state.merchants = Infinity;
        });

        const plan = createPlan(states, getOptions());

        return {
            last: lastCheck,
            reason: plan.length ? 'would_send' : getReason(states),
            villages: states.map(function (state) {
                const village = {
                    name: state.name,
                    sends: plan.some((transfer) => transfer.from === state.id),
                    receives: plan.some((transfer) => transfer.to === state.id)
                };

                RESOURCES.forEach(function (type) {
                    village[type] = Math.round((state.stock[type] + state.incoming[type]) / state.storage * 100);
                });

                return village;
            })
        };
    };

    resourceBalancer.getLogs = function () {
        return logs;
    };

    resourceBalancer.getSettings = function () {
        return settings;
    };

    resourceBalancer.isInitialized = function () {
        return initialized;
    };

    resourceBalancer.isRunning = function () {
        return running;
    };

    return resourceBalancer;
});
