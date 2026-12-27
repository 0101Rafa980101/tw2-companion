require([
    'two/ready',
    'two/villageRoles',
    'two/villageRoles/ui',
    'two/villageRoles/events'
], function (
    ready,
    villageRoles,
    villageRolesInterface
) {
    if (villageRoles.isInitialized()) {
        return false;
    }

    ready(function () {
        villageRoles.init();
        villageRolesInterface();
    });
});
