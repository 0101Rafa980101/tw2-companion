/**
 * Simulate the rest of a sequence with the numbers of the village.
 */
define('two/villageOverview/forecast', [], function () {
    const RESOURCES = [
        'wood',
        'clay',
        'iron'
    ];
    const LIMIT = 2 * 365 * 24 * 3600;

    /**
     * @param {Object} village
     * @param {Array} village.sequence
     * @param {Object} village.levels Current levels.
     * @param {Array} village.jobs {building, end} Jobs in the queue, in seconds from now.
     * @param {Number} village.slots
     * @param {Object} village.stock
     * @param {Function} village.getProduction (type, levels) per hour.
     * @param {Function} village.getStorage (levels)
     * @param {Function} village.getCosts (building, level)
     * @param {Function} village.getBuildTime (building, level, levels) in seconds.
     * @param {Number} village.loot Resources per hour, of all types.
     * @return {{steps: Object, complete: Number|Boolean}} Seconds until each building level, as "academy1".
     */
    return function (village) {
        const levels = Object.assign({}, village.levels);
        const planned = Object.assign({}, village.levels);
        const position = {};
        const stock = Object.assign({}, village.stock);
        const jobs = village.jobs.slice();
        const steps = {};
        let now = 0;

        jobs.forEach(function (job) {
            planned[job.building] = (planned[job.building] || 0) + 1;
            steps[job.building + planned[job.building]] = job.end;
        });

        const income = (type) => (village.getProduction(type, levels) + village.loot / RESOURCES.length) / 3600;

        const advance = function (time, minimum) {
            const storage = village.getStorage(levels);

            RESOURCES.forEach(function (type) {
                // the warehouse is upgraded before when a building doesn't fit.
                const limit = Math.max(storage, minimum[type], stock[type]);

                stock[type] = Math.min(limit, stock[type] + income(type) * (time - now));
            });

            now = time;
        };

        const finishJob = function (minimum) {
            const job = jobs.shift();

            advance(Math.max(now, job.end), minimum);
            levels[job.building] = (levels[job.building] || 0) + 1;
        };

        for (const building of village.sequence) {
            position[building] = (position[building] || 0) + 1;

            if (position[building] <= (planned[building] || 0)) {
                continue;
            }

            const level = position[building];
            const costs = village.getCosts(building, level);

            while (jobs.length >= village.slots) {
                finishJob(costs);
            }

            for (;;) {
                const wait = Math.max(...RESOURCES.map(function (type) {
                    const missing = costs[type] - stock[type];

                    return missing > 0 ? missing / income(type) : 0;
                }));

                if (jobs.length && now + wait > jobs[0].end) {
                    finishJob(costs);
                    continue;
                }

                if (now + wait > LIMIT) {
                    return {
                        steps: steps,
                        complete: false
                    };
                }

                advance(now + wait, costs);
                break;
            }

            RESOURCES.forEach(function (type) {
                stock[type] = Math.max(0, stock[type] - costs[type]);
            });

            const start = jobs.length ? jobs[jobs.length - 1].end : now;
            const end = start + village.getBuildTime(building, level, levels);

            jobs.push({
                building: building,
                end: end
            });

            planned[building] = level;
            steps[building + level] = end;
        }

        return {
            steps: steps,
            complete: jobs.length ? jobs[jobs.length - 1].end : 0
        };
    };
});

define('two/villageOverview', [
    'two/villageOverview/forecast',
    'two/villageGoals',
    'conf/buildingTypes'
], function (
    createForecast,
    villageGoals,
    BUILDING_TYPES
) {
    const RESOURCES = [
        'wood',
        'clay',
        'iron'
    ];
    const MINES = {
        wood: BUILDING_TYPES.TIMBER_CAMP,
        clay: BUILDING_TYPES.CLAY_PIT,
        iron: BUILDING_TYPES.IRON_MINE
    };
    const HOURS = 24;

    let initialized = false;

    const getModule = function (id) {
        try {
            return require(id);
        } catch (e) {
            return false;
        }
    };

    /**
     * Growth of a building effect between two levels.
     */
    const getGrowth = function (building, from, to) {
        const factor = modelDataService.getGameData().getBuildingDataForBuilding(building).function_factor;

        return factor > 0 ? Math.pow(factor, to - from) : 1;
    };

    const getForecast = function (village, plan, loot) {
        const buildings = modelDataService.getGameData().getBuildings();
        const levels = village.getBuildingData().getBuildingLevels();
        const production = village.getResources().getProductionRates();
        const computed = village.getResources().getComputed();
        const queue = village.getBuildingQueue();
        const stock = {};

        RESOURCES.forEach(function (type) {
            stock[type] = computed[type].currentStock;
        });

        return createForecast({
            sequence: plan.sequence,
            levels: levels,
            stock: stock,
            loot: loot,
            slots: queue.getUnlockedSlots(),
            jobs: queue.getQueue().map(function (job) {
                return {
                    building: job.building,
                    end: Math.max(0, (job.completedAt - Date.now()) / 1000)
                };
            }),
            getProduction: function (type, current) {
                const rate = production[type] ? production[type].current : 0;

                return rate * getGrowth(MINES[type], levels[MINES[type]], current[MINES[type]]);
            },
            getStorage: function (current) {
                const building = BUILDING_TYPES.WAREHOUSE;

                return village.getResources().getMaxStorage() * getGrowth(building, levels[building], current[building]);
            },
            getCosts: function (building, level) {
                const costs = buildings[building].individual_level_costs[level];

                return {
                    wood: parseInt(costs.wood, 10),
                    clay: parseInt(costs.clay, 10),
                    iron: parseInt(costs.iron, 10)
                };
            },
            getBuildTime: function (building, level, current) {
                const headquarter = BUILDING_TYPES.HEADQUARTER;
                const time = buildingService.getBuildTime(village, building, level);

                return time * getGrowth(headquarter, levels[headquarter], current[headquarter]);
            }
        });
    };

    const getVillage = function (village, haul, goal) {
        const villageId = village.getId();
        const loot = (haul.villages[villageId] || 0) / HOURS;
        const info = {
            id: villageId,
            name: village.getName(),
            x: village.getX(),
            y: village.getY(),
            loot: Math.round(loot),
            jobs: [],
            next: false
        };

        if (!village.isReady()) {
            return info;
        }

        if (!village.isInitialized()) {
            villageService.initializeVillage(village);
        }

        info.jobs = village.getBuildingQueue().getQueue().map(function (job) {
            return {
                building: job.building,
                level: job.level,
                end: job.completedAt
            };
        });

        const builderQueue = getModule('two/builderQueue');
        const plan = builderQueue ? builderQueue.getVillagePlan(villageId) : false;
        const levels = village.getBuildingData().getBuildingLevels();

        if (goal) {
            const job = info.jobs.find((job) => job.building === goal.building && job.level >= goal.level);

            info.goal = villageGoals.getStatus(goal, levels[goal.building] || 0, job ? job.end : false);
        }

        if (!plan) {
            return info;
        }

        const now = Date.now();
        const forecast = getForecast(village, plan, loot);
        const computed = village.getResources().getComputed();

        if (goal && !info.goal.expected && forecast.steps[goal.building + goal.level] >= 0) {
            info.goal = villageGoals.getStatus(goal, levels[goal.building] || 0, now + forecast.steps[goal.building + goal.level] * 1000);
        }

        info.sequenceId = plan.sequenceId;
        info.next = plan.next;
        info.academy = levels[BUILDING_TYPES.ACADEMY] > 0;
        info.academyDate = forecast.steps[BUILDING_TYPES.ACADEMY + '1'] >= 0
            ? now + forecast.steps[BUILDING_TYPES.ACADEMY + '1'] * 1000
            : false;
        info.completeDate = forecast.complete ? now + forecast.complete * 1000 : false;
        info.complete = forecast.complete === 0;
        info.missing = RESOURCES.map(function (type) {
            return {
                type: type,
                amount: plan.costs ? Math.max(0, Math.ceil(plan.costs[type] - computed[type].currentStock)) : 0
            };
        }).filter((resource) => resource.amount > 0);

        return info;
    };

    const villageOverview = {};

    villageOverview.init = function () {
        initialized = true;
    };

    /**
     * Resources brought by the farm in the last 24 hours.
     */
    villageOverview.getHaul = function () {
        const farmOverflow = getModule('two/farmOverflow');

        return farmOverflow
            ? farmOverflow.getHaulStats(HOURS)
            : {full: 0, partial: 0, none: 0, total: 0, villages: {}};
    };

    villageOverview.getVillages = function () {
        const haul = villageOverview.getHaul();
        const goals = villageGoals.getAll();

        return Object.values(modelDataService.getSelectedCharacter().getVillages()).map(function (village) {
            return getVillage(village, haul, goals[village.getId()]);
        }).sort(function (a, b) {
            return a.name < b.name ? -1 : 1;
        });
    };

    villageOverview.getRunning = function () {
        const builderQueue = getModule('two/builderQueue');

        return {
            builder: !!builderQueue && builderQueue.isRunning()
        };
    };

    villageOverview.isInitialized = function () {
        return initialized;
    };

    return villageOverview;
});
