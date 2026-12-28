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
            farm: farmOverflow.getHaulStats(24).total,
            // by village: points, troops and what the farm brought since midnight.
            villages: {}
        };
        const today = farmOverflow.getHaulStats(new Date(Date.now()).getHours() + 1).villages || {};

        Object.values(player.getVillages()).forEach(function (village) {
            if (!village.isReady()) {
                return;
            }

            const computed = village.getResources().getComputed();
            const units = village.getUnitInfo().getUnits();

            RESOURCES.forEach(function (type) {
                day.resources += Math.floor(computed[type].currentStock);
            });

            let troops = 0;

            for (const unit in units) {
                troops += (units[unit].total || 0) * (unitData[unit] ? unitData[unit].food : 0);
            }

            day.troops += troops;
            day.villages[village.getId()] = [village.getPoints() || 0, troops, today[village.getId()] || 0];
        });

        if (days.length && days[days.length - 1].date === date) {
            days.pop();
        }

        days.push(day);
        days = days.slice(-DAYS_LIMIT);
        Lockr.set(STORAGE_KEY, days);
    };

    /**
     * Monday of the week, at noon because of the change of hour.
     */
    const getWeekStart = function (date) {
        const parts = date.split('/').map(Number);
        const day = new Date(parts[2], parts[1] - 1, parts[0], 12);

        day.setDate(day.getDate() - (day.getDay() + 6) % 7);

        return day.getTime();
    };

    /**
     * Farm of each week and how much the points and the troops changed in it.
     *
     * @param {Number} limit How many weeks.
     * @return {Object} {weeks, villages}, the last week is the current one.
     */
    const getWeeks = function (limit) {
        const saved = days.filter((day) => day.villages).map((day) => ({
            week: getWeekStart(day.date),
            villages: day.villages
        }));
        const weeks = saved.map((day) => day.week).filter((week, i, all) => all.indexOf(week) === i).slice(-limit);
        const villages = Object.values(modelDataService.getSelectedCharacter().getVillages()).map(function (village) {
            const id = village.getId();
            const known = saved.filter((day) => day.villages[id]);
            const result = {
                id: id,
                name: village.getName(),
                points: [],
                troops: [],
                farm: [],
                now: known.length ? known[known.length - 1].villages[id] : false
            };

            weeks.forEach(function (week) {
                const inside = known.filter((day) => day.week === week);
                const before = known.filter((day) => day.week < week).pop() || inside[0];
                const last = inside[inside.length - 1];

                result.points.push(last ? last.villages[id][0] - before.villages[id][0] : null);
                result.troops.push(last ? last.villages[id][1] - before.villages[id][1] : null);
                result.farm.push(last ? inside.reduce((sum, day) => sum + day.villages[id][2], 0) : null);
            });

            return result;
        });

        return {
            weeks: weeks,
            villages: villages.filter((village) => village.now)
        };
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
        getWeeks: getWeeks,
        isInitialized: () => initialized
    };
});
