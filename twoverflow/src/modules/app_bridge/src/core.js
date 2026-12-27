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
    'queues/EventQueue'
], function (
    interfaceOverflow,
    limits,
    history,
    settingsBackup,
    builderQueue,
    farmOverflow,
    utils,
    eventQueue
) {
    const EVENTS_LIMIT = 20;
    const DAY = 24 * 60 * 60 * 1000;

    let initialized = false;
    let events = [];

    const getWorld = function () {
        const player = modelDataService.getSelectedCharacter();

        return {
            id: player.getWorldId(),
            name: player.data && player.data.world_name || player.getWorldId()
        };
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
            events: news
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
            events = events.concat({
                type: 'attack',
                noble: data.noble,
                title: data.title,
                body: data.body
            }).slice(-EVENTS_LIMIT);
        });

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
