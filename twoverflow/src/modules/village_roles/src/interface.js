define('two/villageRoles/ui', [
    'two/moduleWindow',
    'two/villageRoles',
    'two/villageRoles/settings',
    'two/villageRoles/settings/map'
], function (
    moduleWindow,
    villageRoles,
    SETTINGS,
    SETTINGS_MAP
) {
    const update = function ($scope) {
        $scope.villages = Object.values(modelDataService.getSelectedCharacter().getVillages()).map(function (village) {
            return {
                id: village.getId(),
                name: village.getName(),
                x: village.getX(),
                y: village.getY(),
                role: villageRoles.getRole(village.getId())
            };
        }).sort((a, b) => a.name.localeCompare(b.name));
    };

    return function () {
        moduleWindow({
            id: 'village_roles',
            title: 'Roles',
            order: 90,
            module: villageRoles,
            SETTINGS: SETTINGS,
            SETTINGS_MAP: SETTINGS_MAP,
            template: `___village_roles_html_main`,
            style: '___village_roles_css_style',
            extend: function ($scope) {
                $scope.roles = [
                    'attack',
                    'defense',
                    false
                ];
                $scope.setRole = function (village, role) {
                    villageRoles.setRole(village.id, role);
                    update($scope);
                };

                update($scope);
            }
        });
    };
});
