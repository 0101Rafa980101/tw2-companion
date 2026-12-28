define('two/whatsNew', [
    'Lockr'
], function (
    Lockr
) {
    const SEEN_KEY = 'whats_new_seen';
    const VERSION = '___overflow_version'.replace('-dev', '');
    // the newest on top. Each item is a translation.
    const CHANGES = [
        {
            version: '2.9.0',
            items: ['defense_plan', 'noble_alarm', 'target_notes', 'templates', 'balance', 'goals', 'phone_more']
        },
        {
            version: '2.8.0',
            items: ['phone']
        },
        {
            version: '2.7.0',
            items: ['weeks', 'discord_choice']
        },
        {
            version: '2.6.0',
            items: ['strategies']
        },
        {
            version: '2.5.0',
            items: ['villages', 'reports', 'analysis']
        },
        {
            version: '2.4.1',
            items: ['battle_bonus']
        },
        {
            version: '2.4.0',
            items: ['app', 'plan_code']
        },
        {
            version: '2.3.0',
            items: ['now', 'scout', 'farm_losses', 'farm_yield', 'limits', 'news']
        }
    ];

    let initialized = false;

    const isNewer = function (a, b) {
        const left = String(a).split('.').map(Number);
        const right = String(b).split('.').map(Number);

        for (let i = 0; i < 3; i++) {
            if ((left[i] || 0) !== (right[i] || 0)) {
                return (left[i] || 0) > (right[i] || 0);
            }
        }

        return false;
    };

    const whatsNew = {};

    whatsNew.init = function () {
        initialized = true;
    };

    whatsNew.getVersion = function () {
        return VERSION;
    };

    whatsNew.getChanges = function () {
        return CHANGES;
    };

    /**
     * There is something to show since the last version used here.
     */
    whatsNew.hasNews = function () {
        const seen = Lockr.get(SEEN_KEY, '0', true);

        return CHANGES.some((change) => isNewer(change.version, seen));
    };

    whatsNew.setSeen = function () {
        Lockr.set(SEEN_KEY, VERSION);
    };

    whatsNew.isInitialized = function () {
        return initialized;
    };

    return whatsNew;
});
