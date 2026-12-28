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
    'two/utils',
    'queues/EventQueue',
    'Lockr'
], function (
    interfaceOverflow,
    limits,
    history,
    settingsBackup,
    builderQueue,
    farmOverflow,
    utils,
    eventQueue,
    Lockr
) {
    const EVENTS_LIMIT = 20;
    const DAY = 24 * 60 * 60 * 1000;
    const STORAGE_CHECK = 60 * 1000;
    // below this part of the storage a village can warn again.
    const STORAGE_FREE = 0.9;
    const FULL_KEY = 'app_full_villages';
    const RESOURCES = ['wood', 'clay', 'iron'];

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
            getSummary: appBridge.getSummary
        };
    };

    appBridge.isInitialized = function () {
        return initialized;
    };

    return appBridge;
});
