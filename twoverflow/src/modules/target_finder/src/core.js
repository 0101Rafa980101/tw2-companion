define('two/targetFinder', [
    'two/Settings',
    'two/targetFinder/settings',
    'two/targetFinder/settings/map',
    'two/farmOverflow',
    'two/mapData',
    'helper/math',
    'struct/MapData'
], function (
    Settings,
    SETTINGS,
    SETTINGS_MAP,
    farmOverflow,
    twoMapData,
    math,
    gameMapData
) {
    // each one may need a request to the server.
    const LOAD_LIMIT = 40;
    const RESPONSE_TIMEOUT = 15000;

    let initialized = false;
    let settings;

    const getOwnVillages = function () {
        return Object.values(modelDataService.getSelectedCharacter().getVillages()).map(function (village) {
            return {
                name: village.getName(),
                x: village.getX(),
                y: village.getY()
            };
        });
    };

    const getNearest = function (target, villages) {
        return villages.map(function (village) {
            return {
                name: village.name,
                distance: math.actualDistance(village, target)
            };
        }).reduce((a, b) => b.distance < a.distance ? b : a);
    };

    const loadMap = function () {
        return new Promise((resolve) => twoMapData.load(resolve));
    };

    const loadVillage = function (target) {
        return new Promise(function (resolve) {
            setTimeout(() => resolve(false), RESPONSE_TIMEOUT);
            gameMapData.loadTownDataAsync(target.x, target.y, 1, 1, resolve);
        });
    };

    const targetFinder = {};

    /**
     * Villages attacked by the farm, the ones that give more on top.
     */
    targetFinder.getFarmTargets = function () {
        const stats = farmOverflow.getTargetStats();
        const villages = getOwnVillages();

        return loadMap().then(function (map) {
            return map.filter((target) => stats[target.id]).map(function (target) {
                const nearest = getNearest(target, villages);

                return Object.assign({}, stats[target.id], {
                    id: target.id,
                    x: target.x,
                    y: target.y,
                    nearest: nearest.name,
                    distance: nearest.distance
                });
            }).sort((a, b) => (b.perHour || 0) - (a.perHour || 0) || b.production - a.production || a.distance - b.distance);
        });
    };

    /**
     * Villages near to conquer: many points and a small distance come first.
     */
    targetFinder.getConquerTargets = function () {
        const player = modelDataService.getSelectedCharacter();
        const villages = getOwnVillages();
        const options = settings.getAll();

        return loadMap().then(function (map) {
            const near = map.filter(function (target) {
                if (!target.character_id) {
                    return true;
                }

                return options[SETTINGS.PLAYERS] && target.character_id !== player.getId() &&
                    (!target.tribe_id || target.tribe_id !== player.getTribeId());
            }).map(function (target) {
                const nearest = getNearest(target, villages);

                return {
                    id: target.id,
                    x: target.x,
                    y: target.y,
                    nearest: nearest.name,
                    distance: nearest.distance
                };
            }).filter(function (target) {
                return target.distance <= options[SETTINGS.MAX_DISTANCE];
            }).sort((a, b) => a.distance - b.distance).slice(0, LOAD_LIMIT);

            return Promise.all(near.map(loadVillage)).then(function (loaded) {
                return near.map(function (target, i) {
                    return loaded[i] && loaded[i].id && Object.assign(target, {
                        name: loaded[i].name,
                        points: loaded[i].points || 0,
                        player: loaded[i].character_name || ''
                    });
                }).filter((target) => target && target.points >= options[SETTINGS.MIN_POINTS]).sort(function (a, b) {
                    return b.points / (b.distance + 10) - a.points / (a.distance + 10);
                });
            });
        });
    };

    targetFinder.init = function () {
        initialized = true;

        settings = new Settings({
            settingsMap: SETTINGS_MAP,
            storageKey: 'target_finder_settings'
        });
    };

    targetFinder.getSettings = function () {
        return settings;
    };

    targetFinder.isInitialized = function () {
        return initialized;
    };

    return targetFinder;
});
