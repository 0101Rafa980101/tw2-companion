/**
 * Limits of the modules that play for the user: hours, attacks per hour
 * and a stop when the game keeps refusing the orders.
 */
define('two/limits', [
    'two/Settings',
    'two/limits/settings',
    'two/limits/settings/map',
    'two/ui',
    'two/utils',
    'queues/EventQueue',
    'Lockr'
], function (
    Settings,
    SETTINGS,
    SETTINGS_MAP,
    interfaceOverflow,
    utils,
    eventQueue,
    Lockr
) {
    const HOUR = 60 * 60 * 1000;
    const CHECK_INTERVAL = 15 * 1000;
    const ERROR_TIME = 10 * 60 * 1000;
    const COLLECTOR = 'autoCollector';
    const STORAGE_KEYS = {
        SETTINGS: 'limits_settings',
        ATTACKS: 'limits_attacks',
        COLLECTOR: 'limits_collector_paused',
        PAUSED: 'limits_paused'
    };
    const MODULES = {
        farmOverflow: {
            label: 'Farmer',
            routes: ['SEND_PRESET', 'ASSIGN_PRESETS']
        },
        builderQueue: {
            label: 'Builder',
            routes: ['VILLAGE_UPGRADE_BUILDING']
        },
        unitRecruiter: {
            label: 'Recruiter',
            routes: ['BARRACKS_RECRUIT']
        },
        resourceBalancer: {
            label: 'Balancer',
            routes: ['TRADING_SEND_RESOURCES']
        },
        autoCollector: {
            label: 'Collector',
            routes: ['RESOURCE_DEPOSIT_START_JOB', 'RESOURCE_DEPOSIT_COLLECT']
        },
        autoMinter: {
            label: 'AutoMinter',
            routes: ['MASS_MINT_COINS']
        },
        ___spy_recruiter_id: {
            label: '___spy_recruiter_title',
            routes: ['SCOUTING_RECRUIT']
        }
    };

    let initialized = false;
    let settings;
    let attacks = [];
    let paused = [];
    const errors = {};
    const stopped = {};

    const text = function (key) {
        return $filter('i18n')(key, $rootScope.loc.ale, 'limits');
    };

    const getModule = function (id) {
        try {
            return require('two/' + id);
        } catch (e) {
            return false;
        }
    };

    const isRunning = function (id) {
        const module = getModule(id);

        return !!module && module.isRunning();
    };

    const switchModule = function (id, start) {
        const module = getModule(id);

        if (!module || module.isRunning() === start) {
            return;
        }

        start ? module.start() : module.stop();

        if (module.secondVillage) {
            start ? module.secondVillage.start() : module.secondVillage.stop();
        }
    };

    /**
     * Hours pause is stored for every module, so a refresh does not start them again.
     */
    const setPaused = function (ids) {
        paused = ids;
        Lockr.set(STORAGE_KEYS.PAUSED, paused);
        Lockr.set(STORAGE_KEYS.COLLECTOR, paused.includes(COLLECTOR));
    };

    const cleanAttacks = function () {
        const since = Date.now() - HOUR;

        attacks = attacks.filter((time) => time > since);
    };

    const limits = {};

    /**
     * Hours of the computer. The end can be on the next day.
     */
    limits.isWorkingTime = function () {
        const start = settings.get(SETTINGS.START_HOUR);
        const end = settings.get(SETTINGS.END_HOUR);
        const hour = new Date().getHours();

        if (!settings.get(SETTINGS.HOURS) || start === end) {
            return true;
        }

        return start < end ? hour >= start && hour < end : hour >= start || hour < end;
    };

    limits.check = function () {
        if (limits.isWorkingTime()) {
            const resume = paused;

            if (resume.length) {
                setPaused([]);
                resume.forEach((id) => switchModule(id, true));
            }

            return;
        }

        const running = Object.keys(MODULES).filter(isRunning);

        if (running.length) {
            running.forEach((id) => switchModule(id, false));
            setPaused(paused.concat(running.filter((id) => !paused.includes(id))));
            utils.notif('success', text('paused_until') + ' ' + settings.get(SETTINGS.START_HOUR) + ':00');
        }
    };

    /**
     * Don't start again what was paused by the hours.
     */
    limits.forgetPaused = function (label) {
        setPaused(label ? paused.filter((id) => !MODULES[id] || MODULES[id].label !== label) : []);
    };

    /**
     * Modules that have to wait for the hours.
     *
     * @return {Array<String>} Labels of the ones that are controlled by the hours.
     */
    limits.pauseLater = function (labels) {
        const ids = Object.keys(MODULES).filter((id) => labels.includes(MODULES[id].label));

        setPaused(paused.concat(ids.filter((id) => !paused.includes(id))));

        return ids.map((id) => MODULES[id].label);
    };

    limits.canAttack = function () {
        const limit = settings ? settings.get(SETTINGS.ATTACKS) : 0;

        cleanAttacks();

        return !limit || attacks.length < limit;
    };

    limits.addAttack = function () {
        cleanAttacks();
        attacks.push(Date.now());
        errors.farmOverflow = [];
        Lockr.set(STORAGE_KEYS.ATTACKS, attacks);
    };

    limits.getStatus = function () {
        cleanAttacks();

        const getLabels = (ids) => ids.map((id) => ({
            label: MODULES[id].label,
            name: interfaceOverflow.getName(MODULES[id].label),
            date: stopped[id]
        }));

        return {
            attacks: attacks.length,
            startHour: settings.get(SETTINGS.START_HOUR),
            paused: getLabels(paused),
            stopped: getLabels(Object.keys(stopped).filter((id) => !isRunning(id)))
        };
    };

    const errorListener = function (event, data) {
        // the messages of the extension don't have a cause.
        const cause = data && data.cause;
        const limit = settings.get(SETTINGS.ERRORS);

        if (!cause || !limit) {
            return;
        }

        const id = Object.keys(MODULES).find(function (id) {
            return MODULES[id].routes.some((route) => routeProvider[route] && routeProvider[route].type === cause);
        });

        if (!id || !isRunning(id)) {
            return;
        }

        const now = Date.now();

        errors[id] = (errors[id] || []).filter((time) => time > now - ERROR_TIME).concat(now);

        if (errors[id].length < limit) {
            return;
        }

        errors[id] = [];
        stopped[id] = now;
        switchModule(id, false);
        utils.notif('error', interfaceOverflow.getName(MODULES[id].label) + ': ' + text('stopped_errors'));
        eventQueue.trigger(eventTypeProvider.LIMITS_STOPPED, {
            name: interfaceOverflow.getName(MODULES[id].label),
            reason: text('stopped_errors')
        });
    };

    limits.init = function () {
        initialized = true;

        settings = new Settings({
            settingsMap: SETTINGS_MAP,
            storageKey: STORAGE_KEYS.SETTINGS
        });

        attacks = Lockr.get(STORAGE_KEYS.ATTACKS, [], true);
        paused = Lockr.get(STORAGE_KEYS.PAUSED, null, true);
        if (!Array.isArray(paused)) {
            paused = Lockr.get(STORAGE_KEYS.COLLECTOR, false, true) ? [COLLECTOR] : [];
        }
        paused = paused.filter((id) => MODULES[id]);

        settings.onChange(limits.check);
        setInterval(limits.check, CHECK_INTERVAL);
        $rootScope.$on(eventTypeProvider.MESSAGE_ERROR, errorListener);
    };

    limits.getSettings = function () {
        return settings;
    };

    limits.isInitialized = function () {
        return initialized;
    };

    return limits;
});
