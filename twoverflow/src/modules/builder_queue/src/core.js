define('two/builderQueue', [
    'two/ready',
    'two/utils',
    'two/Settings',
    'two/builderQueue/settings',
    'two/builderQueue/settings/map',
    'two/builderQueue/settings/updates',
    'two/builderQueue/sequenceStatus',
    'conf/upgradeabilityStates',
    'conf/buildingTypes',
    'conf/locationTypes',
    'queues/EventQueue',
    'Lockr',
    'helper/time'
], function (
    ready,
    utils,
    Settings,
    SETTINGS,
    SETTINGS_MAP,
    UPDATES,
    SEQUENCE_STATUS,
    UPGRADEABILITY_STATES,
    BUILDING_TYPES,
    LOCATION_TYPES,
    eventQueue,
    Lockr,
    timeHelper
) {
    const buildingService = injector.get('buildingService');
    const premiumActionService = injector.get('premiumActionService');
    const buildingQueueService = injector.get('buildingQueueService');
    let initialized = false;
    let running = false;
    let intervalCheckId;
    let intervalInstantCheckId;
    const ANALYSES_PER_MINUTE = 1;
    const ANALYSES_PER_MINUTE_INSTANT_FINISH = 10;
    const VILLAGE_BUILDINGS = {};
    const LOGS_LIMIT = 500;
    const JOB_RESPONSE_TIMEOUT = 10 * 1000;
    const pendingJobs = {};
    let groupList;
    let $player;
    let logs;
    let sequencesAvail = true;
    let settings;
    let localSettings;
    const STORAGE_KEYS = {
        LOGS: 'builder_queue_log',
        SETTINGS: 'builder_queue_settings'
    };

    /**
     * Loop all player villages, check if ready and init the building analyse
     * for each village.
     */
    const analyseVillages = function () {
        const villageIds = getVillageIds();

        if (!sequencesAvail) {
            builderQueue.stop();
            return false;
        }

        villageIds.forEach(function (villageId) {
            const village = $player.getVillage(villageId);
            analyseVillageBuildings(village);
        });
    };

    const analyseVillagesInstantFinish = function () {
        const villageIds = getVillageIds();

        villageIds.forEach(function (villageId) {
            const village = $player.getVillage(villageId);
            const queue = village.buildingQueue;

            if (queue.getAmountJobs()) {
                const jobs = queue.getQueue();

                jobs.forEach(function (job) {
                    if (buildingQueueService.canBeFinishedForFree(job, village)) {
                        premiumActionService.instantBuild(job, LOCATION_TYPES.MASS_SCREEN, true, villageId);
                    }
                });
            }
        });
    };

    const initializeAllVillages = function () {
        const villageIds = getVillageIds();

        villageIds.forEach(function (villageId) {
            const village = $player.getVillage(villageId);

            if (!village.isInitialized()) {
                villageService.initializeVillage(village);
            }
        });
    };

    /**
     * Generate an Array with all player's village IDs.
     *
     * @return {Array}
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

    const getRoleSequence = function (villageId) {
        const roles = getRoles();
        const sequence = roles && roles.getSequence(villageId);

        return sequence && sequence in localSettings[SETTINGS.BUILDING_SEQUENCES] ? sequence : false;
    };

    const getVillageIds = function () {
        const groupVillages = localSettings[SETTINGS.GROUP_VILLAGES];
        let villages = [];

        if (groupVillages) {
            villages = groupList.getGroupVillageIds(groupVillages);
            // the villages of the second group and the ones with a role are always included.
            villages = villages.concat(getSecondGroupVillageIds(), Object.values($player.getVillages()).map((village) => village.getId()).filter(getRoleSequence)).filter(function (vid, index, ids) {
                return $player.getVillage(vid) && ids.indexOf(vid) === index;
            });
        } else {
            utils.each($player.getVillages(), function (village) {
                villages.push(village.getId());
            });
        }

        return villages;
    };

    const getLevelsWithQueue = function (village) {
        const buildingLevels = angular.copy(village.buildingData.getBuildingLevels());

        village.buildingQueue.getQueue().forEach(function (job) {
            buildingLevels[job.building]++;
        });

        return buildingLevels;
    };

    /**
     * Find the next building of the sequence and start the job if possible.
     *
     * @param {VillageModel} village
     */
    const analyseVillageBuildings = function (village) {
        const villageId = village.getId();
        const readyState = village.checkReadyState();

        if (!readyState.buildingQueue || !readyState.buildings || pendingJobs[villageId] > Date.now()) {
            return false;
        }

        const queue = village.buildingQueue;

        if (queue.getAmountJobs() >= queue.getUnlockedSlots()) {
            return false;
        }

        const sequenceId = getVillageSequenceId(villageId);
        const activeSequence = localSettings[SETTINGS.BUILDING_SEQUENCES][sequenceId];

        if (!activeSequence) {
            return false;
        }

        const buildingLevels = getLevelsWithQueue(village);
        const queued = {};

        queue.getQueue().forEach(function (job) {
            queued[job.building] = true;
        });

        if (checkVillageBuildingLimit(buildingLevels, getSequenceLimit(sequenceId))) {
            return false;
        }

        buildingService.compute(village);

        const buildingName = selectBuilding(village, activeSequence, buildingLevels, queued);

        if (!buildingName) {
            return false;
        }

        // avoids sending the same job twice while the server doesn't answer.
        pendingJobs[villageId] = Date.now() + JOB_RESPONSE_TIMEOUT;

        upgradeBuilding(village, buildingName, function (data) {
            delete pendingJobs[villageId];

            if (data && data.job) {
                eventQueue.trigger(eventTypeProvider.BUILDER_QUEUE_JOB_STARTED, data.job);
                addLog(villageId, data.job);
                // fill the remaining slots without waiting the next interval.
                scheduleAnalyse(villageId);
            }
        });

        return true;
    };

    /**
     * Follow the sequence order, but don't get stuck when the next building
     * can never be built as things are:
     *  - costs don't fit in the warehouse: upgrade the warehouse;
     *  - not enough food: upgrade the farm (if enabled);
     *  - missing requirements: try the next building of the sequence.
     *
     * @return {String|Boolean} Building to upgrade now or false to wait.
     */
    const selectBuilding = function (village, activeSequence, buildingLevels, queued) {
        const sequence = angular.copy(VILLAGE_BUILDINGS);
        const blocked = {};

        for (const buildingName of activeSequence) {
            if (++sequence[buildingName] <= buildingLevels[buildingName] || blocked[buildingName]) {
                continue;
            }

            if (!fitsInStorage(village, buildingName)) {
                return selectSupport(village, BUILDING_TYPES.WAREHOUSE, queued);
            }

            switch (checkBuildingUpgradeability(village, buildingName)) {
                case UPGRADEABILITY_STATES.POSSIBLE: {
                    return buildingName;
                }
                case UPGRADEABILITY_STATES.NOT_ENOUGH_RESOURCES: {
                    return false;
                }
                case UPGRADEABILITY_STATES.NOT_ENOUGH_FOOD: {
                    return localSettings[SETTINGS.PRIORIZE_FARM]
                        ? selectSupport(village, BUILDING_TYPES.FARM, queued)
                        : false;
                }
                default: {
                    blocked[buildingName] = true;
                }
            }
        }

        return false;
    };

    /**
     * Farm/warehouse needed to unlock the sequence. Wait if it's already being upgraded.
     */
    const selectSupport = function (village, buildingName, queued) {
        if (queued[buildingName]) {
            return false;
        }

        return checkBuildingUpgradeability(village, buildingName) === UPGRADEABILITY_STATES.POSSIBLE
            ? buildingName
            : false;
    };

    const fitsInStorage = function (village, buildingName) {
        const costs = village.getBuildingData().getDataForBuilding(buildingName).nextLevelCosts;

        resourceService.updateMaxStorage(village);
        const maxStorage = village.getResources().getMaxStorage();

        if (!costs || !maxStorage) {
            return true;
        }

        return costs.wood + localSettings[SETTINGS.PRESERVE_WOOD] <= maxStorage &&
            costs.clay + localSettings[SETTINGS.PRESERVE_CLAY] <= maxStorage &&
            costs.iron + localSettings[SETTINGS.PRESERVE_IRON] <= maxStorage;
    };

    const scheduleAnalyse = function (villageId) {
        setTimeout(function () {
            const village = $player.getVillage(villageId);

            if (running && village && getVillageIds().includes(villageId)) {
                analyseVillageBuildings(village);
            }
        }, 1000);
    };

    const upgradeBuilding = function (village, buildingName, callback) {
        socketService.emit(routeProvider.VILLAGE_UPGRADE_BUILDING, {
            building: buildingName,
            village_id: village.getId(),
            location: LOCATION_TYPES.MASS_SCREEN,
            premium: false
        }, callback);
    };

    /**
     * Can't just use the .upgradeability value because of the preserve resources setting.
     */
    const checkBuildingUpgradeability = function (village, buildingName) {
        const buildingData = village.getBuildingData().getDataForBuilding(buildingName);

        if (buildingData.upgradeability === UPGRADEABILITY_STATES.POSSIBLE) {
            const nextLevelCosts = buildingData.nextLevelCosts;
            const resources = village.getResources().getComputed();

            if (
                resources.clay.currentStock - localSettings[SETTINGS.PRESERVE_CLAY] < nextLevelCosts.clay ||
                resources.iron.currentStock - localSettings[SETTINGS.PRESERVE_IRON] < nextLevelCosts.iron ||
                resources.wood.currentStock - localSettings[SETTINGS.PRESERVE_WOOD] < nextLevelCosts.wood
            ) {
                return UPGRADEABILITY_STATES.NOT_ENOUGH_RESOURCES;
            }
        }

        return buildingData.upgradeability;
    };

    /**
     * Check if all buildings from the sequence already reached
     * the specified level.
     *
     * @param {Object} buildingLevels - Current buildings level from the village.
     * @param {Object} buildingSequenceLimit - Final levels of the sequence.
     * @return {Boolean} True if the levels already reached the limit.
     */
    const checkVillageBuildingLimit = function (buildingLevels, buildingSequenceLimit) {
        for (const buildingName in buildingLevels) {
            if (buildingLevels[buildingName] < buildingSequenceLimit[buildingName]) {
                return false;
            }
        }

        return true;
    };

    /**
     * Check if the building sequence is valid by analysing if the
     * buildings exceed the maximum level.
     *
     * @param {Array} sequence
     * @return {Boolean}
     */
    const validSequence = function (sequence) {
        const buildingData = modelDataService.getGameData().getBuildings();
        const levels = angular.copy(VILLAGE_BUILDINGS);

        for (const building of sequence) {
            if (!buildingData[building] || ++levels[building] > buildingData[building].max_level) {
                return false;
            }
        }

        return true;
    };

    /**
     * Get the level max for each building.
     *
     * @param {String} sequenceId
     * @return {Object} Maximum level for each building.
     */
    const getSequenceLimit = function (sequenceId) {
        const sequences = localSettings[SETTINGS.BUILDING_SEQUENCES];
        const sequence = sequences[sequenceId];
        const sequenceLimit = angular.copy(VILLAGE_BUILDINGS);

        sequence.forEach(function (buildingName) {
            sequenceLimit[buildingName]++;
        });

        return sequenceLimit;
    };

    const getSecondGroupVillageIds = function () {
        const groupId = localSettings[SETTINGS.SECOND_GROUP];

        return groupId ? groupList.getGroupVillageIds(groupId) : [];
    };

    /**
     * Villages from the second group follow their own sequence.
     */
    const getVillageSequenceId = function (villageId) {
        const secondSequence = localSettings[SETTINGS.SECOND_SEQUENCE];
        const roleSequence = getRoleSequence(villageId);

        if (roleSequence) {
            return roleSequence;
        }

        return secondSequence in localSettings[SETTINGS.BUILDING_SEQUENCES] && getSecondGroupVillageIds().includes(villageId)
            ? secondSequence
            : localSettings[SETTINGS.ACTIVE_SEQUENCE];
    };

    const updateSequencesAvail = function () {
        sequencesAvail = Object.keys(localSettings[SETTINGS.BUILDING_SEQUENCES]).length;
    };

    const addLog = function (villageId, jobData) {
        const data = {
            time: timeHelper.gameTime(),
            villageId: villageId,
            building: jobData.building,
            level: jobData.level
        };

        logs.unshift(data);

        if (logs.length > LOGS_LIMIT) {
            logs.splice(LOGS_LIMIT);
        }

        Lockr.set(STORAGE_KEYS.LOGS, logs);

        return true;
    };

    /**
     * Building that the village is saving resources for, even if it can't be paid now.
     */
    const getNextBuilding = function (village, sequenceId) {
        const buildingLevels = getLevelsWithQueue(village);
        const levels = angular.copy(VILLAGE_BUILDINGS);
        const blocked = {};

        buildingService.compute(village);

        for (const buildingName of localSettings[SETTINGS.BUILDING_SEQUENCES][sequenceId]) {
            if (++levels[buildingName] <= buildingLevels[buildingName] || blocked[buildingName]) {
                continue;
            }

            if (!fitsInStorage(village, buildingName)) {
                return BUILDING_TYPES.WAREHOUSE;
            }

            switch (village.getBuildingData().getDataForBuilding(buildingName).upgradeability) {
                case UPGRADEABILITY_STATES.NOT_RESEARCHED:
                case UPGRADEABILITY_STATES.MAXED: {
                    blocked[buildingName] = true;
                    break;
                }
                case UPGRADEABILITY_STATES.FARM_LEVEL_TOO_LOW:
                case UPGRADEABILITY_STATES.NOT_ENOUGH_FOOD: {
                    return localSettings[SETTINGS.PRIORIZE_FARM] ? BUILDING_TYPES.FARM : buildingName;
                }
                default: {
                    return buildingName;
                }
            }
        }

        return false;
    };

    const builderQueue = {};

    /**
     * Sequence of a village and the next step of it, used by the other modules.
     *
     * @param {Number} villageId
     * @return {Object|Boolean} False if the BuilderQueue doesn't build in the village.
     */
    builderQueue.getVillagePlan = function (villageId) {
        const village = $player && $player.getVillage(villageId);

        if (!village || !getVillageIds().includes(villageId)) {
            return false;
        }

        const readyState = village.checkReadyState();
        const sequenceId = getVillageSequenceId(villageId);
        const sequence = localSettings[SETTINGS.BUILDING_SEQUENCES][sequenceId];

        if (!sequence || !readyState.buildingQueue || !readyState.buildings) {
            return false;
        }

        const next = getNextBuilding(village, sequenceId);
        const costs = next && village.getBuildingData().getDataForBuilding(next).nextLevelCosts;

        return {
            sequenceId: sequenceId,
            sequence: sequence,
            next: next,
            costs: costs || null
        };
    };

    /**
     * What is happening in every village: sequence, why it was chosen, what is
     * being built and what comes next.
     *
     * @return {Array.<Object>}
     */
    builderQueue.getVillagesStatus = function () {
        const included = getVillageIds();

        return Object.values($player.getVillages()).map(function (village) {
            const villageId = village.getId();
            const status = {
                id: villageId,
                name: village.getName(),
                x: village.getX(),
                y: village.getY(),
                jobs: [],
                state: 'out'
            };

            if (!included.includes(villageId)) {
                return status;
            }

            const plan = builderQueue.getVillagePlan(villageId);

            status.sequenceId = getVillageSequenceId(villageId);
            status.source = getRoleSequence(villageId)
                ? 'role'
                : status.sequenceId === localSettings[SETTINGS.SECOND_SEQUENCE] && getSecondGroupVillageIds().includes(villageId)
                    ? 'second'
                    : 'main';

            if (!plan) {
                status.state = 'loading';
                return status;
            }

            const levels = village.buildingData.getBuildingLevels();
            const steps = angular.copy(VILLAGE_BUILDINGS);
            const queue = village.buildingQueue;

            status.total = plan.sequence.length;
            status.done = plan.sequence.filter((building) => ++steps[building] <= levels[building]).length;
            status.jobs = queue.getQueue().map((job) => ({
                building: job.building,
                level: job.level,
                time: job.time_completed
            }));
            status.next = plan.next;

            if (!plan.next) {
                status.state = status.done === status.total ? 'done' : status.jobs.length ? 'last' : 'blocked';
            } else if (!running) {
                status.state = 'stopped';
            } else if (queue.getAmountJobs() >= queue.getUnlockedSlots()) {
                status.state = 'building';
            } else {
                status.state = checkBuildingUpgradeability(village, plan.next) === UPGRADEABILITY_STATES.POSSIBLE ? 'starting' : 'resources';
            }

            return status;
        });
    };

    builderQueue.start = function () {
        if (!sequencesAvail) {
            eventQueue.trigger(eventTypeProvider.BUILDER_QUEUE_NO_SEQUENCES);
            return false;
        }

        running = true;
        intervalCheckId = setInterval(analyseVillages, 60000 / ANALYSES_PER_MINUTE);
        intervalInstantCheckId = setInterval(analyseVillagesInstantFinish, 60000 / ANALYSES_PER_MINUTE_INSTANT_FINISH);
        
        ready(function () {
            initializeAllVillages();
            analyseVillages();
            analyseVillagesInstantFinish();
        }, ['all_villages_ready']);

        eventQueue.trigger(eventTypeProvider.BUILDER_QUEUE_START);
    };

    builderQueue.stop = function () {
        running = false;
        clearInterval(intervalCheckId);
        clearInterval(intervalInstantCheckId);
        eventQueue.trigger(eventTypeProvider.BUILDER_QUEUE_STOP);
    };

    builderQueue.isRunning = function () {
        return running;
    };

    builderQueue.isInitialized = function () {
        return initialized;
    };

    builderQueue.getSettings = function () {
        return settings;
    };

    builderQueue.getLogs = function () {
        return logs;
    };

    builderQueue.clearLogs = function () {
        logs = [];
        Lockr.set(STORAGE_KEYS.LOGS, logs);
        eventQueue.trigger(eventTypeProvider.BUILDER_QUEUE_CLEAR_LOGS);
    };

    builderQueue.addBuildingSequence = function (id, sequence) {
        const sequences = localSettings[SETTINGS.BUILDING_SEQUENCES];

        if (id in sequences) {
            return SEQUENCE_STATUS.SEQUENCE_EXISTS;
        }

        if (!Array.isArray(sequence)) {
            return SEQUENCE_STATUS.SEQUENCE_INVALID;
        }

        sequences[id] = sequence;
        settings.set(SETTINGS.BUILDING_SEQUENCES, sequences, {
            quiet: true
        });
        eventQueue.trigger(eventTypeProvider.BUILDER_QUEUE_BUILDING_SEQUENCES_ADDED, id);

        return SEQUENCE_STATUS.SEQUENCE_SAVED;
    };

    builderQueue.updateBuildingSequence = function (id, sequence) {
        const sequences = localSettings[SETTINGS.BUILDING_SEQUENCES];

        if (!(id in sequences)) {
            return SEQUENCE_STATUS.SEQUENCE_NO_EXISTS;
        }

        if (!Array.isArray(sequence) || !validSequence(sequence)) {
            return SEQUENCE_STATUS.SEQUENCE_INVALID;
        }

        sequences[id] = sequence;
        settings.set(SETTINGS.BUILDING_SEQUENCES, sequences, {
            quiet: true
        });
        eventQueue.trigger(eventTypeProvider.BUILDER_QUEUE_BUILDING_SEQUENCES_UPDATED, id);

        return SEQUENCE_STATUS.SEQUENCE_SAVED;
    };

    builderQueue.removeSequence = function (id) {
        const sequences = localSettings[SETTINGS.BUILDING_SEQUENCES];

        if (!(id in sequences)) {
            return SEQUENCE_STATUS.SEQUENCE_NO_EXISTS;
        }

        delete sequences[id];
        settings.set(SETTINGS.BUILDING_SEQUENCES, sequences, {
            quiet: true
        });
        eventQueue.trigger(eventTypeProvider.BUILDER_QUEUE_BUILDING_SEQUENCES_REMOVED, id);
    };

    builderQueue.init = function () {
        initialized = true;
        logs = Lockr.get(STORAGE_KEYS.LOGS, [], true);
        $player = modelDataService.getSelectedCharacter();
        groupList = modelDataService.getGroupList();
        
        settings = new Settings({
            settingsMap: SETTINGS_MAP,
            storageKey: STORAGE_KEYS.SETTINGS
        });

        settings.onChange(function (changes, updates, opt) {
            localSettings = settings.getAll();
            updateSequencesAvail();

            if (running) {
                if (updates[UPDATES.ANALYSE]) {
                    analyseVillages();
                }
            }

            if (!opt.quiet) {
                eventQueue.trigger(eventTypeProvider.BUILDER_QUEUE_SETTINGS_CHANGE);
            }
        });

        localSettings = settings.getAll();

        for (const buildingName in BUILDING_TYPES) {
            VILLAGE_BUILDINGS[BUILDING_TYPES[buildingName]] = 0;
        }

        updateSequencesAvail();

        $rootScope.$on(eventTypeProvider.BUILDING_LEVEL_CHANGED, function (event, data) {
            if (!running) {
                return false;
            }

            scheduleAnalyse(data.village_id);
        });
    };

    return builderQueue;
});
