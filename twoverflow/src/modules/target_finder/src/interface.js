define('two/targetFinder/ui', [
    'two/moduleWindow',
    'two/targetFinder',
    'two/targetFinder/settings',
    'two/targetFinder/settings/map',
    'two/attackPlanner',
    'two/farmOverflow',
    'two/utils',
    'two/battle'
], function (
    moduleWindow,
    targetFinder,
    SETTINGS,
    SETTINGS_MAP,
    attackPlanner,
    farmOverflow,
    utils,
    battle
) {
    const mapService = injector.get('mapService');
    const FULL_LOYALTY = 100;
    const NOBLES = 5;

    const setup = function ($scope) {
        const settings = targetFinder.getSettings();

        $scope.odds = battle.getNobleOdds(FULL_LOYALTY, NOBLES).map((odd) => Math.round(odd * 100));
        $scope.jumpToVillage = mapService.jumpToVillage;
        $scope.plan = (target) => attackPlanner.openWith(target);

        const load = function (key, request) {
            $scope.loading = true;

            request.then(function (targets) {
                targets.forEach(function (target) {
                    target.avoidDay = target.avoidUntil ? utils.formatDate(target.avoidUntil, 'HH:mm dd/MM') : false;
                });
                $scope[key] = targets;
            }).catch(function () {
                $scope[key] = [];
            }).then(function () {
                $scope.loading = false;
                $scope.refresh();
            });
        };

        $scope.allow = function (target) {
            farmOverflow.allowTarget(target.id);
            target.avoidDay = false;
        };

        $scope.search = function () {
            settings.setAll(settings.decode($scope.settings));
            load('conquer', targetFinder.getConquerTargets());
        };

        load('farm', targetFinder.getFarmTargets());
    };

    return function () {
        moduleWindow({
            id: 'target_finder',
            title: 'Targets',
            order: 6,
            tab: 'farm',
            module: targetFinder,
            SETTINGS: SETTINGS,
            SETTINGS_MAP: SETTINGS_MAP,
            template: `___target_finder_html_main`,
            style: '___target_finder_css_style',
            extend: setup
        });
    };
});
