/**
 * One goal by village: a building at a level until a day.
 */
define('two/villageGoals', [
    'Lockr'
], function (
    Lockr
) {
    const STORAGE_KEY = 'village_goals';

    const getKey = () => STORAGE_KEY + '_' + modelDataService.getSelectedCharacter().getWorldId();
    const getAll = () => Lockr.get(getKey(), {});

    /**
     * @param {String} text dd/mm/yyyy
     * @return {Number} The end of that day.
     */
    const parseDay = function (text) {
        const match = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s*$/.exec(text || '');
        const date = match && new Date(match[3], match[2] - 1, match[1], 23, 59, 59);

        if (!date || date.getDate() !== Number(match[1]) || date.getMonth() !== match[2] - 1) {
            throw 'error_day';
        }

        return date.getTime();
    };

    return {
        getAll: getAll,
        parseDay: parseDay,
        set: function (villageId, building, level, day) {
            const max = modelDataService.getGameData().getBuildingDataForBuilding(building).max_level;
            const date = parseDay(day);

            level = parseInt(level, 10);

            if (!(level >= 1 && level <= max)) {
                throw 'error_level';
            }

            if (date < Date.now()) {
                throw 'error_day';
            }

            const goals = getAll();

            goals[villageId] = {
                building: building,
                level: level,
                date: date
            };
            Lockr.set(getKey(), goals);
        },
        remove: function (villageId) {
            const goals = getAll();

            delete goals[villageId];
            Lockr.set(getKey(), goals);
        },
        /**
         * @param {Object} goal
         * @param {Number} level Current level of the building.
         * @param {Number|Boolean} expected When it will be ready, false if nothing will build it.
         */
        getStatus: function (goal, level, expected) {
            const state = level >= goal.level ? 'done'
                : goal.date < Date.now() || expected && expected > goal.date ? 'late'
                    : expected ? 'ontime' : 'unknown';

            return Object.assign({
                state: state,
                expected: expected || false
            }, goal);
        }
    };
});
