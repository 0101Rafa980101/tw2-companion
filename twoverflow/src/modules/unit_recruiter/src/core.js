define('two/unitRecruiter', [
    'two/Settings',
    'two/unitRecruiter/settings',
    'two/unitRecruiter/settings/map',
    'two/unitRecruiter/settings/updates',
    'two/unitRecruiter/units',
    'two/ready',
    'two/utils',
    'conf/recruitingQueueTypes',
    'helper/time',
    'queues/EventQueue',
    'Lockr'
], function (
    Settings,
    SETTINGS,
    SETTINGS_MAP,
    UPDATES,
    UNITS,
    ready,
    utils,
    QUEUE_TYPES,
    timeHelper,
    eventQueue,
    Lockr
) {
    const STORAGE_KEYS = {
        SETTINGS: 'unit_recruiter_settings',
        LOGS: 'unit_recruiter_logs'
    };
    const RESOURCES = [
        'wood',
        'clay',
        'iron',
        'food'
    ];
    const LOGS_LIMIT = 100;
    // long queues only lock resources that could be used in something else.
    const MAX_QUEUE = 2;
    const RESPONSE_TIMEOUT = 30000;
    const recruitingService = injector.get('recruitingService');

    let initialized = false;
    let running = false;
    let settings;
    let localSettings;
    let intervalId;
    let logs = [];
    const pending = {};

    /**
     * Prefix of the settings with the number of units of the village.
     */
    /**
     * Role chosen for the village, if that module is loaded.
     */
    const getRoles = function () {
        try {
            return require('two/villageRoles');
        } catch (e) {
            return false;
        }
    };

    const getProfile = function (villageId) {
        const roles = getRoles();
        const profile = roles && roles.getProfile(villageId);

        if (profile) {
            return profile;
        }

        const groupList = modelDataService.getGroupList();
        const inGroup = function (groupId) {
            return groupId && groupList.getGroupVillageIds(groupId).includes(villageId);
        };

        if (inGroup(localSettings[SETTINGS.SECOND_GROUP])) {
            return 'second_';
        }

        return inGroup(localSettings[SETTINGS.FIRST_GROUP]) ? 'first_' : false;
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

    /**
     * Resources that can be spent with units.
     */
    const getAvailable = function (village) {
        const computed = village.getResources().getComputed();
        const plan = localSettings[SETTINGS.PRIORIZE_BUILDER] ? getBuilderPlan(village.getId()) : false;
        const available = {};

        RESOURCES.forEach(function (type) {
            const building = plan && plan.costs ? plan.costs[type] || 0 : 0;

            available[type] = Math.max(0, computed[type].currentStock - localSettings['preserve_' + type] - building);
        });

        return available;
    };

    /**
     * The most delayed unit first, so the army grows balanced.
     *
     * @return {Object|Boolean} Unit and amount to recruit.
     */
    const selectUnit = function (village, profile) {
        const unitInfo = village.getUnitInfo();
        const units = unitInfo.getUnits();
        const missing = [];

        recruitingService.updateRecruitableUnits(village);

        UNITS.forEach(function (unit) {
            const target = localSettings[profile + unit];
            const current = units[unit] ? (units[unit].total || 0) + (units[unit].recruiting || 0) : 0;

            if (target > current && unitInfo.isRecruitable(unit)) {
                missing.push({
                    unit: unit,
                    amount: target - current,
                    ratio: current / target
                });
            }
        });

        missing.sort(function (a, b) {
            return a.ratio - b.ratio;
        });

        const available = getAvailable(village);

        for (const item of missing) {
            const costs = recruitingService.calculateCost(1, item.unit, village);
            const affordable = Math.min(...RESOURCES.map(function (type) {
                return costs[type] ? Math.floor(available[type] / costs[type]) : Infinity;
            }));
            const amount = Math.min(item.amount, localSettings[SETTINGS.BATCH_SIZE], affordable);

            if (amount > 0) {
                return {
                    unit: item.unit,
                    amount: amount
                };
            }
        }

        return false;
    };

    const addLog = function (villageId, job) {
        logs.unshift({
            time: timeHelper.gameTime(),
            villageId: villageId,
            unit: job.unit,
            amount: job.amount
        });

        logs.splice(LOGS_LIMIT);
        Lockr.set(STORAGE_KEYS.LOGS, logs);
        eventQueue.trigger(eventTypeProvider.UNIT_RECRUITER_JOB);
    };

    const recruitVillage = function (village) {
        const villageId = village.getId();
        const profile = getProfile(villageId);

        if (!profile || !village.isReady() || pending[villageId] && pending[villageId].expire > Date.now()) {
            return;
        }

        if (!village.isInitialized()) {
            villageService.initializeVillage(village);
        }

        const queue = village.getRecruitingQueue(QUEUE_TYPES.BARRACKS);

        if (queue && queue.length >= MAX_QUEUE) {
            return;
        }

        const job = selectUnit(village, profile);

        if (!job) {
            return;
        }

        // avoids sending the same order twice while the server doesn't answer.
        pending[villageId] = {
            expire: Date.now() + RESPONSE_TIMEOUT,
            unit: job.unit,
            amount: job.amount
        };

        socketService.emit(routeProvider.BARRACKS_RECRUIT, {
            village_id: villageId,
            unit_type: job.unit,
            amount: job.amount
        });
    };

    const jobCreatedListener = function (event, data) {
        const job = pending[data.village_id];

        if (job && job.unit === data.unit_type) {
            delete pending[data.village_id];
            addLog(data.village_id, job);
        }
    };

    const recruitCycle = function () {
        utils.each(modelDataService.getSelectedCharacter().getVillages(), recruitVillage);
    };

    const startTimer = function () {
        clearInterval(intervalId);
        intervalId = setInterval(recruitCycle, Math.round(localSettings[SETTINGS.CHECK_INTERVAL] * (0.9 + Math.random() * 0.2)));
        recruitCycle();
    };

    const unitRecruiter = {};

    unitRecruiter.init = function () {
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

        $rootScope.$on(eventTypeProvider.BARRACKS_RECRUIT_JOB_CREATED, jobCreatedListener);
    };

    unitRecruiter.start = function () {
        running = true;

        ready(function () {
            if (running) {
                startTimer();
            }
        }, ['all_villages_ready']);

        eventQueue.trigger(eventTypeProvider.UNIT_RECRUITER_START);
    };

    unitRecruiter.stop = function () {
        running = false;
        clearInterval(intervalId);
        eventQueue.trigger(eventTypeProvider.UNIT_RECRUITER_STOP);
    };

    unitRecruiter.getLogs = function () {
        return logs;
    };

    unitRecruiter.getSettings = function () {
        return settings;
    };

    unitRecruiter.isInitialized = function () {
        return initialized;
    };

    unitRecruiter.isRunning = function () {
        return running;
    };

    return unitRecruiter;
});
