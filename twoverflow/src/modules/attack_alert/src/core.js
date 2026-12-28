define('two/attackAlert', [
    'two/Settings',
    'two/attackAlert/settings',
    'two/attackAlert/settings/map',
    'two/incomingAttacks',
    'two/utils',
    'queues/EventQueue',
    'Lockr'
], function (
    Settings,
    SETTINGS,
    SETTINGS_MAP,
    incomingAttacks,
    utils,
    eventQueue,
    Lockr
) {
    const STORAGE_KEYS = {
        SETTINGS: 'attack_alert_settings',
        RUNNING: 'attack_alert_running'
    };

    let initialized = false;
    let running = false;
    let settings;
    let localSettings;
    let audioContext;
    let knownIds = null;
    let alarmTimer = null;
    let alarmStart = 0;
    let externalAlarm = 0;
    let externalQuiet = false;

    const ALARM_REPEAT = 4000;
    const ALARM_LIMIT = 10 * 60 * 1000;
    // the clicks right after the first sound can be of what the player was doing.
    const ALARM_MINIMUM = 3000;
    const EXTERNAL_LIMIT = 30000;

    const text = function (key) {
        return $filter('i18n')(key, $rootScope.loc.ale, 'attack_alert');
    };

    /**
     * Beeps made by the browser, no sound file needed.
     */
    const playSound = function (noble) {
        const AudioContext = window.AudioContext || window.webkitAudioContext;

        if (!localSettings[SETTINGS.SOUND] || !AudioContext) {
            return;
        }

        audioContext = audioContext || new AudioContext();
        audioContext.resume();

        const beeps = noble ? 6 : 2;

        for (let i = 0; i < beeps; i++) {
            const start = audioContext.currentTime + i * 0.3;
            const oscillator = audioContext.createOscillator();
            const gain = audioContext.createGain();

            oscillator.frequency.value = noble && i % 2 ? 1200 : 800;
            gain.gain.setValueAtTime(localSettings[SETTINGS.VOLUME] / 100, start);
            gain.gain.exponentialRampToValueAtTime(0.001, start + 0.25);
            oscillator.connect(gain);
            gain.connect(audioContext.destination);
            oscillator.start(start);
            oscillator.stop(start + 0.25);
        }
    };

    const stopAlarm = function () {
        clearInterval(alarmTimer);
        alarmTimer = null;
    };

    /**
     * Repeats until the player shows up. The desktop app has its own alarm.
     */
    const startAlarm = function () {
        if (!localSettings[SETTINGS.NOBLE_ALARM] || Date.now() - externalAlarm < EXTERNAL_LIMIT) {
            return;
        }

        stopAlarm();
        alarmStart = Date.now();
        alarmTimer = setInterval(function () {
            if (Date.now() - alarmStart > ALARM_LIMIT) {
                return stopAlarm();
            }

            playSound(true);
        }, ALARM_REPEAT);
    };

    const onPlayerActive = function () {
        if (alarmTimer && Date.now() - alarmStart > ALARM_MINIMUM) {
            stopAlarm();
        }
    };

    const showNotification = function (title, body) {
        if (!localSettings[SETTINGS.NOTIFICATION] || !window.Notification || window.Notification.permission !== 'granted') {
            return;
        }

        const notification = new window.Notification(title, {
            body: body,
            tag: 'two-attack-alert'
        });

        notification.onclick = function () {
            window.focus();
            notification.close();
        };
    };

    const requestPermission = function () {
        if (localSettings[SETTINGS.NOTIFICATION] && window.Notification && window.Notification.permission === 'default') {
            window.Notification.requestPermission();
        }
    };

    const alertAttacks = function (newAttacks) {
        const nobles = newAttacks.filter((attack) => attack.noble);
        const relevant = localSettings[SETTINGS.NOBLES_ONLY] ? nobles : newAttacks;

        if (!relevant.length) {
            return;
        }

        const first = relevant.reduce((a, b) => a.arrive < b.arrive ? a : b);
        const title = nobles.length
            ? text('alert_noble')
            : relevant.length > 1 ? relevant.length + ' ' + text('alert_many') : text('alert_one');
        const body = first.target + ' ← ' + first.origin + ' (' + first.player + ')\n' + utils.formatDate(first.arrive);

        const silent = !nobles.length && externalQuiet && Date.now() - externalAlarm < EXTERNAL_LIMIT;

        if (!silent) {
            playSound(nobles.length > 0);
            showNotification(title, body);
        }

        if (nobles.length) {
            startAlarm();
        }

        utils.notif('error', title + ': ' + first.target);
        eventQueue.trigger(eventTypeProvider.ATTACK_ALERT_NEW, {
            title: title,
            body: body,
            noble: nobles.length > 0
        });
    };

    const onAttacksUpdate = function () {
        const attacks = incomingAttacks.getAll();
        // the ones already on the way when the alerts start are not news.
        const news = knownIds ? attacks.filter((attack) => !knownIds.includes(attack.id)) : [];

        knownIds = attacks.map((attack) => attack.id);

        if (running) {
            alertAttacks(news);
        }

        eventQueue.trigger(eventTypeProvider.ATTACK_ALERT_UPDATE);
    };

    const attackAlert = {};

    attackAlert.init = function () {
        initialized = true;

        settings = new Settings({
            settingsMap: SETTINGS_MAP,
            storageKey: STORAGE_KEYS.SETTINGS
        });

        settings.onChange(function () {
            localSettings = settings.getAll();
            requestPermission();
        });

        localSettings = settings.getAll();

        // only shows information, so it comes back by itself with the game.
        running = Lockr.get(STORAGE_KEYS.RUNNING, false);

        eventQueue.register(eventTypeProvider.INCOMING_ATTACKS_UPDATE, onAttacksUpdate);
        incomingAttacks.init();

        document.addEventListener('mousedown', onPlayerActive, true);
        document.addEventListener('keydown', onPlayerActive, true);
    };

    attackAlert.start = function () {
        running = true;
        knownIds = null;
        Lockr.set(STORAGE_KEYS.RUNNING, true);
        requestPermission();
        incomingAttacks.load();
        eventQueue.trigger(eventTypeProvider.ATTACK_ALERT_START);
    };

    attackAlert.stop = function () {
        running = false;
        stopAlarm();
        Lockr.set(STORAGE_KEYS.RUNNING, false);
        eventQueue.trigger(eventTypeProvider.ATTACK_ALERT_STOP);
    };

    /**
     * Same alert of a real attack, to check the sound and the permission.
     */
    attackAlert.test = function () {
        requestPermission();
        playSound(true);
        showNotification(text('alert_test'), text('alert_test_body'));
    };

    /**
     * The desktop app is open and gives the alarm itself.
     *
     * @param {Boolean} quiet Only the nobles make noise.
     */
    attackAlert.useExternalAlarm = function (quiet) {
        externalAlarm = Date.now();
        externalQuiet = quiet;
    };

    attackAlert.isAlarmOn = () => alarmTimer !== null;
    attackAlert.stopAlarm = stopAlarm;

    attackAlert.getAttacks = incomingAttacks.getAll;

    attackAlert.getSettings = function () {
        return settings;
    };

    attackAlert.isInitialized = function () {
        return initialized;
    };

    attackAlert.isRunning = function () {
        return running;
    };

    return attackAlert;
});
