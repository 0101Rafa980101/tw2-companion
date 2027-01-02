/**
 * What the desktop app (TW2 Companion) can read and ask. The browser extension doesn't use it.
 */
define('two/appBridge', [
    'two/ui',
    'two/limits',
    'two/history',
    'two/settingsBackup',
    'two/builderQueue',
    'two/farmOverflow',
    'two/incomingAttacks',
    'two/attackAlert',
    'two/attackAlert/defense',
    'two/attackAlert/fakes',
    'two/battleReports',
    'two/villageOverview',
    'two/nextSteps',
    'two/commandQueue',
    'two/utils',
    'queues/EventQueue',
    'helper/time',
    'Lockr'
], function (
    interfaceOverflow,
    limits,
    history,
    settingsBackup,
    builderQueue,
    farmOverflow,
    incomingAttacks,
    attackAlert,
    getDefense,
    guessFakes,
    battleReports,
    villageOverview,
    nextSteps,
    commandQueue,
    utils,
    eventQueue,
    timeHelper,
    Lockr
) {
    const EVENTS_LIMIT = 20;
    const DAY = 24 * 60 * 60 * 1000;
    const STORAGE_CHECK = 60 * 1000;
    // below this part of the storage a village can warn again.
    const STORAGE_FREE = 0.9;
    const FULL_KEY = 'app_full_villages';
    const STEPS_KEY = 'app_known_steps';
    // what is still loading would warn by mistake.
    const STEPS_DELAY = 2 * 60 * 1000;
    // steps of "What to do now" that are also a warning in the desktop app.
    const STEP_EVENTS = {
        storage_soon: 'soon',
        queue_empty: 'idle',
        goal_late: 'goal',
        target_ready: 'target',
        commander_off: 'commander',
        nobles: 'nobles'
    };
    const RESOURCES = ['wood', 'clay', 'iron'];
    // the phone shows the first ones and how many there are.
    const LIVE_LIMIT = 30;
    const HELP_LIMIT = 10;
    const LIVE_DAYS = 14;
    const LIVE_WEEKS = 4;

    let initialized = false;
    let events = [];
    let offlineSince = 0;
    let kicked = false;

    const getWorld = function () {
        const player = modelDataService.getSelectedCharacter();

        return {
            id: player.getWorldId(),
            name: player.data && player.data.world_name || player.getWorldId()
        };
    };

    const addEvent = function (event) {
        events = events.concat(event).slice(-EVENTS_LIMIT);
    };

    const text = function (key) {
        return $filter('i18n')(key, $rootScope.loc.ale, 'app_bridge');
    };

    /**
     * Each village warns once, and again only after there was space.
     */
    const checkStorage = function () {
        const before = Lockr.get(FULL_KEY, []);
        const full = [];
        const lines = [];

        Object.values(modelDataService.getSelectedCharacter().getVillages()).forEach(function (village) {
            const id = village.getId();

            if (!village.isReady()) {
                // still loading, keep what is known.
                if (before.includes(id)) {
                    full.push(id);
                }

                return;
            }

            const resources = village.getResources();
            const computed = resources.getComputed();
            const max = resources.getMaxStorage();
            const types = RESOURCES.filter((type) => max > 0 && computed[type].currentStock >= max);

            if (types.length && !before.includes(id)) {
                lines.push(village.getName() + ': ' + types.map((type) => text(type)).join(', '));
            }

            if (types.length || before.includes(id) && RESOURCES.some((type) => computed[type].currentStock >= max * STORAGE_FREE)) {
                full.push(id);
            }
        });

        Lockr.set(FULL_KEY, full);

        if (lines.length) {
            addEvent({
                type: 'full',
                title: text('storage_full'),
                body: lines.join('\n')
            });
        }
    };

    /**
     * Each thing warns once, and again only after it was solved.
     */
    const checkSteps = function () {
        const before = Lockr.get(STEPS_KEY, []);
        const known = [];
        const lines = {};

        nextSteps.getAll().forEach(function (step) {
            const type = STEP_EVENTS[step.key];
            const id = step.key + ':' + (step.village || '');

            if (!type) {
                return;
            }

            known.push(id);

            if (!before.includes(id)) {
                (lines[step.key] = lines[step.key] || []).push([
                    step.village,
                    step.building ? $filter('i18n')(step.building, $rootScope.loc.ale, 'building_names') : ''
                ].filter(Boolean).join(': '));
            }
        });

        Lockr.set(STEPS_KEY, known);

        for (const key in lines) {
            addEvent({
                type: STEP_EVENTS[key],
                title: $filter('i18n')(key, $rootScope.loc.ale, 'next_steps').replace(/^./, (letter) => letter.toUpperCase()),
                body: lines[key].filter(Boolean).join('\n')
            });
        }
    };

    const appBridge = {};

    /**
     * The events are delivered only once.
     */
    /**
     * @param {Boolean} quiet Hours of silence chosen in the app.
     */
    appBridge.poll = function (quiet) {
        const news = events;

        events = [];
        attackAlert.useExternalAlarm(quiet === true);

        const attacks = incomingAttacks.getAll();

        return {
            world: getWorld(),
            running: interfaceOverflow.getRunning().map((label) => ({
                label: label,
                name: interfaceOverflow.getName(label)
            })),
            paused: limits.isInitialized() ? limits.getStatus().paused.map((item) => item.label) : [],
            events: news,
            // seconds without connection. Kicked: the server closed it, maybe the game was opened in other place.
            offline: offlineSince ? Math.round((Date.now() - offlineSince) / 1000) : 0,
            kicked: kicked,
            attacks: attacks.length,
            nobles: attacks.filter((attack) => attack.noble).length,
            arrive: attacks.length ? Math.min(...attacks.map((attack) => attack.arrive)) : 0
        };
    };

    appBridge.stopAll = function () {
        interfaceOverflow.stopAll();
    };

    /**
     * Turn on what was on before the page was loaded again.
     *
     * @param {Array<String>} labels
     */
    appBridge.resume = function (labels) {
        const wanted = labels.filter((label) => !interfaceOverflow.isRunning(label));

        if (limits.isInitialized() && !limits.isWorkingTime()) {
            // the hours start the ones they control, the others don't play for the user.
            const later = limits.pauseLater(wanted);

            return wanted.filter((label) => !later.includes(label)).filter(interfaceOverflow.start);
        }

        return wanted.filter(interfaceOverflow.start);
    };

    /**
     * Turn one part on or off. Outside of the hours it waits for them.
     */
    appBridge.setModule = function (label, on) {
        if (!interfaceOverflow.getModules().some((module) => module.label === label)) {
            return false;
        }

        if (on) {
            appBridge.resume([label]);
        } else {
            if (limits.isInitialized()) {
                limits.forgetPaused(label);
            }

            interfaceOverflow.stop(label);
        }

        return true;
    };

    appBridge.backup = function () {
        return settingsBackup.create();
    };

    const gameText = function (key, group) {
        return $filter('i18n')(key, $rootScope.loc.ale, group);
    };

    const getLiveVillage = function (village) {
        const unitData = modelDataService.getGameData().getUnitsObject();
        const info = {
            name: village.getName(),
            x: village.getX(),
            y: village.getY(),
            points: village.getPoints() || 0,
            ready: village.isReady()
        };

        if (!info.ready) {
            return info;
        }

        if (!village.isInitialized()) {
            villageService.initializeVillage(village);
        }

        const resources = village.getResources();
        const computed = resources.getComputed();
        const rates = resources.getProductionRates();
        const units = village.getUnitInfo().getUnits();
        const plan = builderQueue.getVillagePlan(village.getId());

        info.storage = resources.getMaxStorage();
        info.resources = RESOURCES.map((type) => Math.floor(computed[type].currentStock));
        // until the first resource stops fitting, only with the production.
        info.full = Math.min(...RESOURCES.map(function (type) {
            const rate = rates[type] ? rates[type].current : 0;
            const space = Math.max(0, info.storage - computed[type].currentStock);

            return rate > 0 ? Math.round(space / rate * 60 * 60 * 1000) : Infinity;
        }));
        info.full = info.full === Infinity ? false : info.full;
        info.food = Math.floor(computed.food.currentStock);
        info.troops = 0;

        for (const unit in units) {
            info.troops += (units[unit].total || 0) * (unitData[unit] ? unitData[unit].food : 0);
        }

        info.jobs = village.getBuildingQueue().getQueue().map((job) => ({
            name: gameText(job.building, 'building_names'),
            level: job.level,
            time: job.completedAt - Date.now()
        }));
        info.next = plan && plan.next ? gameText(plan.next, 'building_names') : '';

        return info;
    };

    /**
     * What the phone shows. The times are how long it takes, in milliseconds: the clock of the phone can be other.
     */
    appBridge.getLive = function () {
        const attacks = incomingAttacks.getAll();
        const commands = commandQueue.getWaitingCommands().slice().sort((a, b) => a.sendTime - b.sendTime);
        const now = Date.now();
        const guesses = guessFakes(attacks);
        const paused = limits.isInitialized() ? limits.getStatus().paused.map((item) => item.label) : [];
        const weeks = history.getWeeks(LIVE_WEEKS);
        const goals = {};
        const gameNow = timeHelper.gameTime();

        villageOverview.getVillages().forEach(function (village) {
            goals[village.id] = village.goal && {
                name: gameText(village.goal.building, 'building_names'),
                level: village.goal.level,
                state: village.goal.state,
                time: village.goal.date - now
            };
        });

        return {
            modules: interfaceOverflow.getModules().map((module) => ({
                label: module.label,
                name: module.name,
                on: module.on,
                paused: paused.includes(module.label)
            })),
            days: history.getDays().slice(-LIVE_DAYS).map((day) => ({
                date: day.date,
                points: day.points,
                troops: day.troops,
                farm: day.farm
            })),
            weeks: weeks.weeks.map((week) => utils.formatDate(week, 'dd/MM')),
            growth: weeks.villages.map((village) => ({
                name: village.name,
                points: village.points,
                troops: village.troops,
                farm: village.farm
            })),
            farm: farmOverflow.getHaulStats(24).total,
            attacksTotal: attacks.length,
            attacks: attacks.slice(0, LIVE_LIMIT).map((attack, i) => ({
                noble: attack.noble,
                guess: guesses[attack.id].kind,
                help: i < HELP_LIMIT ? getDefense.getHelpers(attack).slice(0, 3).map((village) => ({
                    name: village.name,
                    food: village.food,
                    time: village.spare
                })) : [],
                unit: attack.unit ? gameText(attack.unit, 'unit_names') : '',
                player: attack.player,
                origin: attack.origin,
                target: attack.target,
                time: attack.arrive - now
            })),
            commandsRunning: commandQueue.isRunning(),
            commandsTotal: commands.length,
            commands: commands.slice(0, LIVE_LIMIT).map((command) => ({
                type: command.type,
                origin: utils.genVillageLabel(command.origin),
                target: utils.genVillageLabel(command.target),
                time: command.sendTime - gameNow,
                arrive: command.arriveTime - gameNow
            })),
            villages: Object.values(modelDataService.getSelectedCharacter().getVillages())
                .map((village) => Object.assign(getLiveVillage(village), {goal: goals[village.getId()] || false}))
                .sort((a, b) => a.name < b.name ? -1 : 1),
            logs: moduleLogs()
        };
    };

    const moduleLogs = function () {
        const take = function (name, list) {
            return (list || []).slice(0, 8).map((log) => ({
                module: name,
                time: log.time || 0,
                text: [log.type, log.villageId, log.targetId, log.building, log.unit].filter(Boolean).join(' ')
            }));
        };
        const safe = function (id) {
            try {
                return require('two/' + id);
            } catch (e) {
                return false;
            }
        };

        return []
            .concat(take('Farm', farmOverflow.getLogs && farmOverflow.getLogs()))
            .concat(take('Builder', builderQueue.getLogs && builderQueue.getLogs()))
            .concat(take('Recruiter', safe('unitRecruiter') && safe('unitRecruiter').getLogs()))
            .concat(take('Safe', safe('safeTroops') && safe('safeTroops').getLogs()))
            .concat(take('Balancer', safe('resourceBalancer') && safe('resourceBalancer').getLogs()))
            .slice(0, 24);
    };

    const getLateGoals = function () {
        return villageOverview.getVillages().filter((village) => village.goal && village.goal.state === 'late')
            .map((village) => village.name + ': ' + gameText(village.goal.building, 'building_names') + ' ' + village.goal.level);
    };

    /**
     * Numbers of the last day, for the message of the end of the day.
     */
    appBridge.getSummary = function () {
        const days = history.getDays();
        const today = days[days.length - 1];
        const before = days[days.length - 2];
        const haul = farmOverflow.getHaulStats(24);
        const since = Date.now() - DAY;

        return {
            points: today ? today.points : 0,
            pointsChange: today && before ? today.points - before.points : false,
            troopsChange: today && before ? today.troops - before.troops : false,
            farm: haul.total,
            built: builderQueue.getLogs().filter((log) => log.time > since).length,
            late: getLateGoals()
        };
    };

    /**
     * The last whole week, from Monday to Sunday. False while there is nothing about it.
     */
    appBridge.getWeekly = function () {
        const monday = new Date(Date.now());

        monday.setHours(12, 0, 0, 0);
        monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);

        const current = monday.getTime();

        monday.setDate(monday.getDate() - 7);

        const last = monday.getTime();
        const result = history.getWeeks(LIVE_WEEKS);
        const index = result.weeks.indexOf(last);

        if (index === -1) {
            return false;
        }

        const total = (key, i) => result.villages.reduce((sum, village) => sum + (village[key][i] || 0), 0);
        const own = Object.values(modelDataService.getSelectedCharacter().getVillages()).map((village) => village.getX() + '|' + village.getY());
        const battles = battleReports.getBalance(own).weeks.find((week) => week.week === last);
        const best = result.villages.slice().sort((a, b) => (b.points[index] || 0) - (a.points[index] || 0))[0];

        monday.setDate(monday.getDate() + 6);

        return {
            id: utils.formatDate(current, 'yyyy-MM-dd'),
            from: utils.formatDate(last, 'dd/MM'),
            to: utils.formatDate(monday.getTime(), 'dd/MM'),
            farm: total('farm', index),
            farmBefore: index ? total('farm', index - 1) : false,
            points: total('points', index),
            pointsBefore: index ? total('points', index - 1) : false,
            troops: total('troops', index),
            best: best && best.points[index] > 0 ? best.name : '',
            bestPoints: best ? best.points[index] || 0 : 0,
            battles: battles ? battles.battles : 0,
            killed: battles ? battles.killed : 0,
            lost: battles ? battles.lost : 0,
            late: getLateGoals()
        };
    };

    appBridge.init = function () {
        initialized = true;
        incomingAttacks.init();

        eventQueue.register(eventTypeProvider.ATTACK_ALERT_NEW, function (data) {
            addEvent({
                type: 'attack',
                noble: data.noble,
                title: data.title,
                body: data.body
            });
        });

        eventQueue.register(eventTypeProvider.LIMITS_STOPPED, function (data) {
            addEvent({
                type: 'stopped',
                title: data.name,
                body: data.reason
            });
        });

        $rootScope.$on(eventTypeProvider.SOCKET_DISCONNECTED, function (event, socket, reason) {
            offlineSince = offlineSince || Date.now();
            kicked = reason === 'io server disconnect';
        });

        $rootScope.$on(eventTypeProvider.SOCKET_CONNECTED, function () {
            offlineSince = 0;
            kicked = false;
        });

        setInterval(checkStorage, STORAGE_CHECK);
        setTimeout(function () {
            checkSteps();
            setInterval(checkSteps, STORAGE_CHECK);
        }, STEPS_DELAY);

        window.estrategaTW2 = {
            poll: appBridge.poll,
            stopAll: appBridge.stopAll,
            resume: appBridge.resume,
            backup: appBridge.backup,
            getSummary: appBridge.getSummary,
            getWeekly: appBridge.getWeekly,
            setModule: appBridge.setModule,
            getLive: appBridge.getLive
        };
    };

    appBridge.isInitialized = function () {
        return initialized;
    };

    return appBridge;
});
