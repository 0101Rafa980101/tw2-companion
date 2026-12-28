/**
 * Targets chosen by the player: what the spies saw, a note and when to come back.
 */
define('two/targetNotes', [
    'two/scoutReports',
    'two/attackPlanner',
    'struct/MapData',
    'Lockr'
], function (
    scoutReports,
    attackPlanner,
    mapData,
    Lockr
) {
    const STORAGE_KEY = 'target_notes';
    const LIMIT = 100;
    const NOTE_LIMIT = 200;
    const TIMEOUT = 15000;
    const HOUR = 60 * 60 * 1000;

    const getKey = () => STORAGE_KEY + '_' + modelDataService.getSelectedCharacter().getWorldId();
    const getAll = () => Lockr.get(getKey(), []);

    const change = function (id, values) {
        const all = getAll();
        const target = all.find((target) => target.id === id);

        if (target) {
            Object.assign(target, values);
            Lockr.set(getKey(), all);
        }

        return target;
    };

    const loadVillage = function (position) {
        return new Promise(function (resolve, reject) {
            const timer = setTimeout(() => reject('error_target'), TIMEOUT);

            mapData.loadTownDataAsync(position.x, position.y, 1, 1, function (village) {
                clearTimeout(timer);

                if (village && village.id > 0) {
                    resolve(village);
                } else {
                    reject('error_target');
                }
            });
        });
    };

    const notes = {};

    notes.getAll = getAll;

    /**
     * Newest thing seen by the spies. What was known stays if there is nothing new.
     */
    notes.update = async function (id) {
        const target = getAll().find((target) => target.id === id);
        const village = await loadVillage(target);
        const seen = await scoutReports.get(id);
        const values = {
            name: village.name,
            player: village.character_name || '',
            points: village.points || 0
        };

        if (seen && seen.units) {
            values.units = seen.units;
            values.away = seen.away;
            values.unitsDate = seen.unitsDate;
        }

        if (seen && seen.wallDate) {
            values.wall = seen.wall;
            values.wallDate = seen.wallDate;
        }

        return change(id, values);
    };

    /**
     * @param {String} coords
     */
    notes.add = async function (coords) {
        const position = attackPlanner.parseTarget(coords);
        const village = await loadVillage(position);
        const all = getAll();

        if (all.some((target) => target.id === village.id)) {
            throw 'error_repeated';
        }

        if (all.length >= LIMIT) {
            throw 'error_limit';
        }

        Lockr.set(getKey(), all.concat({
            id: village.id,
            x: position.x,
            y: position.y,
            name: village.name,
            player: village.character_name || '',
            points: village.points || 0,
            note: '',
            again: false
        }));

        return notes.update(village.id).catch(() => change(village.id, {}));
    };

    notes.setNote = function (id, note) {
        change(id, {note: String(note || '').slice(0, NOTE_LIMIT)});
    };

    /**
     * @param {Number|Boolean} hours False to forget.
     */
    notes.setAgain = function (id, hours) {
        change(id, {again: hours > 0 ? Date.now() + hours * HOUR : false});
    };

    notes.remove = function (id) {
        Lockr.set(getKey(), getAll().filter((target) => target.id !== id));
    };

    /**
     * Time to attack them again.
     */
    notes.getReady = function () {
        return getAll().filter((target) => target.again && target.again <= Date.now());
    };

    return notes;
});
