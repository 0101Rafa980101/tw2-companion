define('two/attackPlanner/ui', [
    'two/moduleWindow',
    'two/attackPlanner',
    'two/attackPlanner/settings',
    'two/attackPlanner/settings/map',
    'two/battle',
    'two/attackStrategies',
    'two/scoutReports',
    'two/battleReports',
    'two/battleAnalysis',
    'two/planCode',
    'two/planTemplates',
    'two/commandQueue',
    'two/utils',
    'conf/unitTypes',
    'helper/time'
], function (
    moduleWindow,
    attackPlanner,
    SETTINGS,
    SETTINGS_MAP,
    battle,
    strategies,
    scoutReports,
    battleReports,
    battleAnalysis,
    planCode,
    planTemplates,
    commandQueue,
    utils,
    UNIT_TYPES,
    timeHelper
) {
    const HOUR = 60 * 60 * 1000;
    const DEFENSIVE_UNITS = [
        UNIT_TYPES.SPEAR,
        UNIT_TYPES.SWORD,
        UNIT_TYPES.ARCHER,
        UNIT_TYPES.HEAVY_CAVALRY
    ];
    // kept while the game is open, the window can be closed.
    let form = false;

    const text = function (key) {
        return $filter('i18n')(key, $rootScope.loc.ale, 'attack_planner');
    };

    const createForm = function () {
        const date = attackPlanner.formatTime(Math.ceil((attackPlanner.getNow() + 8 * HOUR) / HOUR) * HOUR);

        return {
            coords: '',
            date: date.replace(/:\d{3} /, ' '),
            type: 'attack',
            units: {},
            rows: [],
            train: [],
            villageId: false,
            nobles: 4,
            escort: {
                [UNIT_TYPES.AXE]: 100,
                [UNIT_TYPES.LIGHT_CAVALRY]: 0
            },
            code: '',
            template: '',
            strategy: 'together',
            gap: 500,
            fake: {
                targets: '',
                units: {
                    [UNIT_TYPES.RAM]: 1
                },
                each: 1,
                train: 1,
                spread: 0,
                amount: 10
            },
            demolish: {
                building: 'headquarter',
                catapults: 50,
                escort: 100,
                waves: 4,
                clear: true
            },
            notes: false,
            clear: true,
            loyalty: 100,
            bonusOpen: false,
            bonus: {
                attackPaladin: false,
                attackWeapon: '',
                attackWeaponLevel: '1',
                defensePaladin: false,
                defenseWeapon: '',
                defenseWeaponLevel: '1',
                faithAttack: '100',
                faithDefense: '100',
                tribe: '0',
                grandmaster: false,
                night: false
            },
            attack: {},
            reportId: false,
            section: false,
            targetId: false,
            scout: false,
            defense: {
                units: {},
                wall: 0,
                morale: 100
            }
        };
    };

    const useDefaultUnits = function () {
        const chosen = form.type === 'attack' ? attackPlanner.OFFENSIVE_UNITS : DEFENSIVE_UNITS;

        form.units = {};
        chosen.forEach(function (unit) {
            form.units[unit] = true;
        });
    };

    /**
     * The attack typed by hand counts as a row of its own.
     */
    const getRows = function (tab) {
        if (tab === 'nobles') {
            return form.train;
        }

        if (tab !== 'battle') {
            return form.rows;
        }

        const units = {};

        for (const unit in form.attack) {
            const amount = parseInt(form.attack[unit], 10) || 0;

            if (amount > 0) {
                units[unit] = amount;
            }
        }

        return Object.keys(units).length ? [{
            use: true,
            type: 'attack',
            kind: 'simulated',
            units: units
        }] : [];
    };

    const getLosses = function (attacks, result) {
        const sum = (unit) => attacks.reduce((total, army) => total + (army[unit] || 0), 0);

        return {
            attacker: Object.keys(battle.UNITS).filter(sum).map((unit) => ({
                unit: unit,
                sent: sum(unit),
                lost: result.normal.attackerLost[unit]
            })),
            defender: Object.keys(battle.UNITS).filter((unit) => result.input.units[unit]).map((unit) => ({
                unit: unit,
                sent: result.input.units[unit],
                lost: result.normal.defenderLost[unit]
            }))
        };
    };

    let analysisKey;

    /**
     * The window updates every second: only calculate again when something changed.
     */
    const updateAnalysis = function ($scope) {
        const input = form.section && $scope.battle && $scope.battle.input;
        const key = input ? form.section + JSON.stringify(input) : '';

        if (key === analysisKey && ($scope.analysis || !key)) {
            return;
        }

        analysisKey = key;
        $scope.analysis = !input ? false : form.section === 'units'
            ? getLosses(input.attacks, $scope.battle)
            : form.section === 'steps' ? $scope.battle.normal.steps : battleAnalysis.get(form.section, input);
    };

    const update = function ($scope) {
        const now = attackPlanner.getNow();

        form.rows.concat(form.train).forEach(function (row) {
            row.late = row.send <= now;
            row.use = row.use && !row.late;
            row.eta = timeHelper.readableSeconds(Math.max(0, Math.round((row.send - now) / 1000)));
        });

        $scope.commanderRunning = commandQueue.isRunning();
        $scope.battle = attackPlanner.getBattle(getRows($scope.selectedTab), form.defense, form.bonus);
        updateAnalysis($scope);
        $scope.odds = battle.getNobleOdds(Math.max(1, Math.min(100, parseInt(form.loyalty, 10) || 100)), 6).map((odd) => Math.round(odd * 100));
    };

    const setup = function ($scope) {
        const settings = attackPlanner.getSettings();
        const units = modelDataService.getGameData().getUnitsObject();

        if (!form) {
            form = createForm();
            useDefaultUnits();
        }

        $scope.form = form;
        $scope.unitList = attackPlanner.OFFENSIVE_UNITS.concat(DEFENSIVE_UNITS).filter((unit) => units[unit]);
        $scope.nobleVillages = attackPlanner.getNobleVillages();
        $scope.weapons = battle.WEAPONS.filter((unit) => units[unit]);
        $scope.message = false;
        $scope.strategies = strategies.LIST;
        $scope.buildings = Object.keys(modelDataService.getGameData().getAttackableBuildings());

        if (!$scope.buildings.includes(form.demolish.building)) {
            form.demolish.building = $scope.buildings[0];
        }

        if (!$scope.nobleVillages.some((village) => village.id === form.villageId)) {
            form.villageId = $scope.nobleVillages.length ? $scope.nobleVillages[0].id : false;
        }

        const run = function (promise, onSuccess) {
            $scope.message = false;

            promise.then(onSuccess, function (error) {
                $scope.message = typeof error === 'string' ? error : 'error_schedule';
            }).then(function () {
                update($scope);
                $scope.refresh();
            });
        };

        const showReports = function () {
            $scope.reports = battleReports.getSaved();
            $scope.accuracy = battleReports.getAccuracy($scope.reports);
            $scope.reports.forEach(function (report) {
                report.day = utils.formatDate(report.date, 'HH:mm dd/MM');
            });
        };

        showReports();
        $scope.sections = ['units', 'luck', 'help', 'min', 'rams', 'wall', 'steps'];
        $scope.attackList = Object.keys(battle.UNITS).filter((unit) => units[unit] && unit !== UNIT_TYPES.KNIGHT && unit !== UNIT_TYPES.SNOB);

        $scope.toggleSection = function (section) {
            form.section = form.section === section ? false : section;
            update($scope);
        };

        $scope.loadReports = function () {
            if ($scope.readingReports) {
                return;
            }

            $scope.readingReports = true;
            $scope.reportsNews = false;
            run(battleReports.load().then(function (amount) {
                $scope.reportsNews = amount ? String(amount) : 'none';
            }).finally(function () {
                $scope.readingReports = false;
                showReports();
            }), function () {});
        };

        /**
         * Copy a battle that happened to the simulator.
         */
        $scope.useReport = function (report) {
            const options = report.options;
            const guess = report.comparison ? report.comparison.calculated : {};

            form.reportId = report.id;
            form.attack = Object.assign({}, report.attacker.units);
            form.defense.units = Object.assign({}, report.defender.units);
            form.defense.wall = options.wall;
            form.defense.morale = options.morale;
            // another target was in the fields until now.
            form.targetId = false;
            form.scout = false;
            form.bonus = {
                attackPaladin: !!form.attack[UNIT_TYPES.KNIGHT],
                attackWeapon: guess.attackWeapon || '',
                attackWeaponLevel: String(guess.attackWeaponLevel || 1),
                defensePaladin: !!form.defense.units[UNIT_TYPES.KNIGHT],
                defenseWeapon: guess.defenseWeapon || '',
                defenseWeaponLevel: String(guess.defenseWeaponLevel || 1),
                faithAttack: String(options.faithAttack),
                faithDefense: String(options.faithDefense),
                tribe: String(options.tribe),
                grandmaster: options.grandmaster,
                night: options.night
            };
            delete form.attack[UNIT_TYPES.KNIGHT];
            delete form.defense.units[UNIT_TYPES.KNIGHT];
            showDefense();
            update($scope);
        };

        const showDefense = function () {
            // the reports can bring units that aren't in the usual list.
            $scope.defenseList = DEFENSIVE_UNITS.concat(UNIT_TYPES.AXE, Object.keys(form.defense.units)).filter(function (unit, i, list) {
                return units[unit] && list.indexOf(unit) === i;
            });
        };

        $scope.loadScout = function () {
            const targetId = form.targetId;

            form.scout = {
                loading: true
            };

            scoutReports.get(targetId).catch(() => ({error: true})).then(function (result) {
                // another target was chosen meanwhile.
                if (form.targetId !== targetId) {
                    return;
                }

                form.scout = result || {
                    empty: true
                };

                if (form.scout.units) {
                    form.defense.units = Object.assign({}, form.scout.units);
                    form.scout.unitsDay = utils.formatDate(form.scout.unitsDate, 'HH:mm dd/MM');
                }

                if (form.scout.wallDate) {
                    form.defense.wall = form.scout.wall;
                    form.scout.wallDay = utils.formatDate(form.scout.wallDate, 'HH:mm dd/MM');
                }

                showDefense();
                update($scope);
                $scope.refresh();
            });
        };

        const setTarget = function (rows) {
            const main = rows.find((row) => row.kind !== 'fake');
            const targetId = main ? main.target.id : false;

            if (targetId && targetId !== form.targetId) {
                // the defense typed for the other village doesn't count here.
                if (form.targetId) {
                    form.defense.units = {};
                    form.defense.wall = 0;
                }

                form.targetId = targetId;
                $scope.loadScout();
            }
        };

        showDefense();

        $scope.setType = function (type) {
            form.type = type;
            form.strategy = 'together';
            form.rows = [];
            form.notes = false;
            useDefaultUnits();
        };

        $scope.toggleUnit = function (unit) {
            form.units[unit] = !form.units[unit];
        };

        $scope.setStrategy = function (strategy) {
            form.strategy = strategy;
            form.rows = [];
            form.notes = false;
            $scope.message = false;
            update($scope);
        };

        $scope.findFakes = function (type) {
            if ($scope.findingFakes) {
                return;
            }

            $scope.findingFakes = true;
            run(attackPlanner.findFakeTargets(form.coords, type, form.fake.amount).finally(function () {
                $scope.findingFakes = false;
            }), function (coords) {
                form.fake.targets = coords.join(' ');
            });
        };

        $scope.templates = planTemplates.getAll();

        const changeTemplates = function (change) {
            $scope.message = false;

            try {
                change();
            } catch (error) {
                $scope.message = typeof error === 'string' ? error : 'error_template_name';
            }

            $scope.templates = planTemplates.getAll();
        };

        $scope.saveTemplate = () => changeTemplates(() => planTemplates.save(form.template, form));
        $scope.removeTemplate = (name) => changeTemplates(() => planTemplates.remove(name));
        $scope.useTemplate = function (name) {
            planTemplates.apply(name, form);
            form.template = name;
            form.rows = [];
            form.train = [];
            form.notes = false;
            $scope.message = false;
            update($scope);
        };

        const getWorldId = () => modelDataService.getSelectedCharacter().getWorldId();

        /**
         * The time goes without the offset of this computer.
         */
        $scope.shareCode = function () {
            $scope.message = false;

            try {
                const target = attackPlanner.parseTarget(form.coords);

                form.code = planCode.encode({
                    world: getWorldId(),
                    x: target.x,
                    y: target.y,
                    arrive: attackPlanner.parseArrive(form.date) - utils.getTimeOffset(),
                    type: $scope.selectedTab === 'nobles' ? 'attack' : form.type
                });
            } catch (error) {
                $scope.message = typeof error === 'string' ? error : 'error_code';
            }
        };

        $scope.useCode = function () {
            $scope.message = false;

            try {
                const plan = planCode.decode(form.code);

                if (plan.world !== getWorldId()) {
                    throw 'error_world';
                }

                if ($scope.selectedTab === 'plan' && plan.type !== form.type) {
                    $scope.setType(plan.type);
                }

                form.coords = plan.x + '|' + plan.y;
                form.date = attackPlanner.formatTime(plan.arrive + utils.getTimeOffset());
                $scope.calculate();
            } catch (error) {
                $scope.message = typeof error === 'string' ? error : 'error_code';
            }
        };

        $scope.calculate = function () {
            const nobles = $scope.selectedTab === 'nobles';

            settings.setAll(settings.decode($scope.settings));

            if (nobles) {
                form.train = [];
                run(attackPlanner.getNobleTrain(form), function (rows) {
                    form.train = rows;
                    setTarget(rows);
                });
            } else {
                const units = Object.keys(form.units).filter((unit) => form.units[unit]);

                form.rows = [];
                form.notes = false;

                if (form.type === 'attack' && form.strategy !== 'together') {
                    run(attackPlanner.getStrategy(Object.assign({}, form, {
                        units: units
                    })), function (result) {
                        form.rows = result.rows;
                        form.notes = {
                            missing: result.missing,
                            ignored: result.ignored
                        };
                        setTarget(result.rows);
                    });

                    return;
                }

                run(attackPlanner.getPlan({
                    coords: form.coords,
                    date: form.date,
                    type: form.type,
                    units: units
                }), function (rows) {
                    form.rows = rows;
                    setTarget(rows);
                });
            }
        };

        $scope.schedule = function () {
            run(attackPlanner.schedule($scope.selectedTab === 'nobles' ? form.train : form.rows), function (amount) {
                utils.notif('success', amount + ' ' + text('scheduled_notif'));
            });
        };

        $scope.startCommander = function () {
            commandQueue.start();
            update($scope);
        };
    };

    return function () {
        const openWindow = moduleWindow({
            id: 'attack_planner',
            title: 'Planner',
            order: 35,
            tab: 'plan',
            module: attackPlanner,
            SETTINGS: SETTINGS,
            SETTINGS_MAP: SETTINGS_MAP,
            template: `___attack_planner_html_main`,
            style: '___attack_planner_css_style',
            refresh: 1000,
            extend: function ($scope) {
                if (!$scope.form) {
                    setup($scope);
                }

                update($scope);
            }
        });

        attackPlanner.openWith = function (target) {
            if (!form) {
                form = createForm();
                useDefaultUnits();
            }

            form.coords = target.x + '|' + target.y;
            form.rows = [];
            form.train = [];
            openWindow();
        };
    };
});
