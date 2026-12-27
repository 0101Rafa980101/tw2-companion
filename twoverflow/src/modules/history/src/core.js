define('two/history', [
    'two/farmOverflow',
    'two/ready',
    'two/utils',
    'Lockr'
], function (
    farmOverflow,
    ready,
    utils,
    Lockr
) {
    const STORAGE_KEY = 'history_days';
    const DAYS_LIMIT = 60;
    const INTERVAL = 10 * 60 * 1000;
    const RESOURCES = [
        'wood',
        'clay',
        'iron'
    ];

    let initialized = false;
    // the last values of each day.
    let days = [];

    const takeSnapshot = function () {
        const player = modelDataService.getSelectedCharacter();
        const unitData = modelDataService.getGameData().getUnitsObject();
        const date = utils.formatDate(Date.now(), 'dd/MM/yyyy');
        const day = {
            date: date,
            resources: 0,
            troops: 0,
            points: player.getPoints(),
            farm: farmOverflow.getHaulStats(24).total
        };

        Object.values(player.getVillages()).forEach(function (village) {
            if (!village.isReady()) {
                return;
            }

            const computed = village.getResources().getComputed();
            const units = village.getUnitInfo().getUnits();

            RESOURCES.forEach(function (type) {
                day.resources += Math.floor(computed[type].currentStock);
            });

            for (const unit in units) {
                day.troops += (units[unit].total || 0) * (unitData[unit] ? unitData[unit].food : 0);
            }
        });

        if (days.length && days[days.length - 1].date === date) {
            days.pop();
        }

        days.push(day);
        days = days.slice(-DAYS_LIMIT);
        Lockr.set(STORAGE_KEY, days);
    };

    return {
        METRICS: [
            'points',
            'troops',
            'resources',
            'farm'
        ],
        init: function () {
            initialized = true;
            days = Lockr.get(STORAGE_KEY, []);

            ready(function () {
                takeSnapshot();
                setInterval(takeSnapshot, INTERVAL);
            }, ['all_villages_ready']);
        },
        getDays: () => days,
        isInitialized: () => initialized
    };
});
