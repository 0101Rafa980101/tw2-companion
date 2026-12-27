define('two/villageRoles', [
    'two/Settings',
    'two/villageRoles/settings',
    'two/villageRoles/settings/map',
    'Lockr'
], function (
    Settings,
    SETTINGS,
    SETTINGS_MAP,
    Lockr
) {
    const STORAGE_KEY = 'village_roles';
    const ROLES = [
        'attack',
        'defense'
    ];
    // orders of the Builder for each role.
    const SEQUENCES = {
        attack: 'Full Recruitment',
        defense: 'Full Defense'
    };
    // columns of the Recruiter for each role.
    const PROFILES = {
        attack: 'first_',
        defense: 'second_'
    };

    let initialized = false;
    let settings;
    let roles = {};

    const villageRoles = {};

    villageRoles.getRole = function (villageId) {
        return roles[villageId] || false;
    };

    villageRoles.setRole = function (villageId, role) {
        if (ROLES.includes(role)) {
            roles[villageId] = role;
        } else {
            delete roles[villageId];
        }

        Lockr.set(STORAGE_KEY, roles);
    };

    villageRoles.getAll = function () {
        return Object.assign({}, roles);
    };

    /**
     * Sequence of the Builder for the village, false to use the normal one.
     */
    villageRoles.getSequence = function (villageId) {
        return initialized && settings.get(SETTINGS.BUILDER) && SEQUENCES[roles[villageId]] || false;
    };

    /**
     * Prefix of the settings of the Recruiter, false to use the groups.
     */
    villageRoles.getProfile = function (villageId) {
        return initialized && settings.get(SETTINGS.RECRUITER) && PROFILES[roles[villageId]] || false;
    };

    villageRoles.init = function () {
        initialized = true;
        roles = Lockr.get(STORAGE_KEY, {});

        settings = new Settings({
            settingsMap: SETTINGS_MAP,
            storageKey: 'village_roles_settings'
        });
    };

    villageRoles.getSettings = function () {
        return settings;
    };

    villageRoles.isInitialized = function () {
        return initialized;
    };

    return villageRoles;
});
