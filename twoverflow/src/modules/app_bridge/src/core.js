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
    const RESOURCES = ['wood', 'clay', 'iron'];
    // the phone shows the first ones and how many there are.
    const LIVE_LIMIT = 30;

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

    const appBridge = {};

    /**
     * The events are delivered only once.
     */
    appBridge.poll = function () {
        const news = events;

        events = [];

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
            kicked: kicked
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
        const units = village.getUnitInfo().getUnits();
        const plan = builderQueue.getVillagePlan(village.getId());

        info.storage = resources.getMaxStorage();
        info.resources = RESOURCES.map((type) => Math.floor(computed[type].currentStock));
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
        const gameNow = timeHelper.gameTime();

        return {
            farm: farmOverflow.getHaulStats(24).total,
            attacksTotal: attacks.length,
            attacks: attacks.slice(0, LIVE_LIMIT).map((attack) => ({
                noble: attack.noble,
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
                .map(getLiveVillage)
                .sort((a, b) => a.name < b.name ? -1 : 1)
        };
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
            built: builderQueue.getLogs().filter((log) => log.time > since).length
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

        window.estrategaTW2 = {
            poll: appBridge.poll,
            stopAll: appBridge.stopAll,
            resume: appBridge.resume,
            backup: appBridge.backup,
            getSummary: appBridge.getSummary,
            getLive: appBridge.getLive
        };
    };

    appBridge.isInitialized = function () {
        return initialized;
    };

    return appBridge;
});
