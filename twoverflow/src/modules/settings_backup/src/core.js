define('two/settingsBackup', [
    'two/Settings',
    'two/villageRoles'
], function (
    Settings,
    villageRoles
) {
    const APP = 'TW2Overflow';
    const VERSION = 1;

    let initialized = false;

    const getWorldId = function () {
        return modelDataService.getSelectedCharacter().getWorldId();
    };

    const isSequence = function (sequence) {
        return Array.isArray(sequence) && sequence.every((building) => typeof building === 'string');
    };

    /**
     * Only accepts values that the module understands.
     */
    const isValid = function (instance, id, value, sameWorld) {
        const map = instance.settingsMap[id];
        const known = {
            groups: () => modelDataService.getGroupList().getGroups(),
            presets: () => modelDataService.getPresetList().getPresets()
        };

        switch (map.inputType) {
            case 'number': {
                return Number.isFinite(value);
            }
            case 'checkbox': {
                return typeof value === 'boolean';
            }
            case 'readable_time': {
                return instance.valid('readable_time', value);
            }
            case 'select': {
                if (known[map.type]) {
                    const list = known[map.type]();
                    const values = map.multiSelect ? value : [value];

                    // groups and presets have other ids in the other worlds.
                    return sameWorld && Array.isArray(values) && (value === false || values.every((item) => list[item]));
                }

                return map.multiSelect ? Array.isArray(value) : typeof value === typeof map.default || value === false && !!map.disabledOption;
            }
        }

        if (map.default && typeof map.default === 'object' && !Array.isArray(map.default)) {
            const isMap = !!value && typeof value === 'object' && !Array.isArray(value);

            return isMap && (!Object.values(map.default).some(isSequence) || Object.values(value).every(isSequence));
        }

        return typeof value === typeof map.default && Array.isArray(value) === Array.isArray(map.default);
    };

    const settingsBackup = {};

    settingsBackup.create = function () {
        const data = {
            app: APP,
            version: VERSION,
            world: getWorldId(),
            settings: {},
            roles: villageRoles.getAll()
        };

        for (const key in Settings.instances) {
            const instance = Settings.instances[key];

            data.settings[key] = {};

            for (const id in instance.settingsMap) {
                data.settings[key][id] = instance.getRaw(id);
            }
        }

        return JSON.stringify(data);
    };

    /**
     * @param {String} text
     * @return {{applied: Number, skipped: Number, sameWorld: Boolean}}
     */
    settingsBackup.restore = function (text) {
        let data;

        try {
            data = JSON.parse(text);
        } catch (e) {
            throw 'error_text';
        }

        if (!data || data.app !== APP || data.version !== VERSION || !data.settings || typeof data.settings !== 'object') {
            throw 'error_text';
        }

        const sameWorld = data.world === getWorldId();
        const player = modelDataService.getSelectedCharacter();
        let applied = 0;
        let skipped = 0;

        for (const key in Settings.instances) {
            const instance = Settings.instances[key];
            const values = hasOwn.call(data.settings, key) ? data.settings[key] : {};
            const accepted = {};

            for (const id in instance.settingsMap) {
                if (!values || !hasOwn.call(values, id)) {
                    continue;
                }

                if (isValid(instance, id, values[id], sameWorld)) {
                    accepted[id] = values[id];
                    applied++;
                } else {
                    skipped++;
                }
            }

            instance.setAll(accepted);
        }

        if (sameWorld && data.roles && typeof data.roles === 'object') {
            Object.keys(data.roles).filter((id) => player.getVillage(id)).forEach(function (id) {
                villageRoles.setRole(id, data.roles[id]);
            });
        }

        return {
            applied: applied,
            skipped: skipped,
            sameWorld: sameWorld
        };
    };

    settingsBackup.init = function () {
        initialized = true;
    };

    settingsBackup.isInitialized = function () {
        return initialized;
    };

    return settingsBackup;
});
