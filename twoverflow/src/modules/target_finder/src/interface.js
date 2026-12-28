define('two/targetFinder/ui', [
    'two/moduleWindow',
    'two/targetFinder',
    'two/targetFinder/settings',
    'two/targetFinder/settings/map',
    'two/targetNotes',
    'two/attackPlanner',
    'two/farmOverflow',
    'two/utils',
    'two/battle'
], function (
    moduleWindow,
    targetFinder,
    SETTINGS,
    SETTINGS_MAP,
    targetNotes,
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

        const day = (time) => time ? utils.formatDate(time, 'HH:mm dd/MM') : false;

        const showNotes = function () {
            const now = Date.now();

            $scope.notes = targetNotes.getAll().map((target) => Object.assign({
                unitsDay: day(target.unitsDate),
                wallDay: day(target.wallDate),
                againDay: day(target.again),
                ready: target.again && target.again <= now
            }, target)).sort((a, b) => (a.again || Infinity) - (b.again || Infinity) || 0);
        };

        const run = function (request) {
            if ($scope.working) {
                return;
            }

            $scope.working = true;
            $scope.noteError = false;
            request().catch(function (error) {
                $scope.noteError = typeof error === 'string' && error.startsWith('error_') ? error : 'error_scout';
            }).then(function () {
                $scope.working = false;
                showNotes();
                $scope.refresh();
            });
        };

        $scope.noteForm = {coords: ''};
        $scope.addNote = (coords) => run(async function () {
            await targetNotes.add(coords);
            $scope.noteForm.coords = '';
        });
        $scope.keepTarget = function (target) {
            $scope.selectedTab = 'notes';
            $scope.addNote(target.x + '|' + target.y);
        };
        $scope.updateNote = (target) => run(() => targetNotes.update(target.id));
        $scope.saveNote = (target) => targetNotes.setNote(target.id, target.note);
        $scope.setAgain = function (target, hours) {
            targetNotes.setAgain(target.id, parseFloat(String(hours).replace(',', '.')));
            showNotes();
        };
        $scope.removeNote = function (target) {
            targetNotes.remove(target.id);
            showNotes();
        };

        showNotes();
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
