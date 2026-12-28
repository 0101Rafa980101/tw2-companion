define('two/nextSteps', [
    'two/incomingAttacks',
    'two/villageOverview',
    'two/targetNotes',
    'two/attackPlanner',
    'two/attackAlert',
    'two/commandQueue',
    'two/builderQueue',
    'two/limits'
], function (
    incomingAttacks,
    villageOverview,
    targetNotes,
    attackPlanner,
    attackAlert,
    commandQueue,
    builderQueue,
    limits
) {
    const RESOURCES = ['wood', 'clay', 'iron'];
    const FULL = 0.98;
    const SOON_HOURS = 2;
    const LEVELS = {
        URGENT: 0,
        SOON: 1,
        INFO: 2
    };

    let initialized = false;

    /**
     * Fullest resource of a village and hours until the warehouse is full.
     */
    const getStorage = function (village) {
        resourceService.updateMaxStorage(village);

        const resources = village.getResources();
        const computed = resources.getComputed();
        const rates = resources.getProductionRates();
        const max = resources.getMaxStorage();

        if (!(max > 0)) {
            return false;
        }

        return RESOURCES.map(function (type) {
            const stock = computed[type].currentStock;
            const rate = rates[type] ? rates[type].current : 0;

            return {
                type: type,
                full: stock >= max * FULL,
                hours: rate > 0 ? Math.max(0, max - stock) / rate : Infinity
            };
        }).sort((a, b) => b.full - a.full || a.hours - b.hours)[0];
    };

    const nextSteps = {};

    nextSteps.LEVELS = LEVELS;

    nextSteps.init = function () {
        initialized = true;
        incomingAttacks.init();
    };

    /**
     * What needs the user, the most urgent on top.
     *
     * @return {Array} {level, key, village, open, ...}
     */
    nextSteps.getAll = function () {
        const steps = [];
        const add = (level, key, open, data) => steps.push(Object.assign({level: level, key: key, open: open}, data));
        const attacks = incomingAttacks.getAll();
        const targets = {};

        attacks.forEach(function (attack) {
            const target = targets[attack.targetId] = targets[attack.targetId] || {
                village: attack.target,
                amount: 0,
                time: attack.arrive,
                noble: false
            };

            target.amount++;
            target.noble = target.noble || attack.noble;
        });

        Object.values(targets).forEach(function (target) {
            add(LEVELS.URGENT, target.noble ? 'noble_attack' : 'attack', 'Alerts', target);
        });

        const waiting = commandQueue.getWaitingCommands().length;

        if (waiting && !commandQueue.isRunning()) {
            add(LEVELS.URGENT, 'commander_off', 'Commander', {amount: waiting});
        }

        limits.getStatus().stopped.forEach(function (module) {
            add(LEVELS.URGENT, 'module_stopped', 'Limits', {name: module.name});
        });

        const villages = modelDataService.getSelectedCharacter().getVillages();

        villageOverview.getVillages().forEach(function (info) {
            const village = Object.values(villages).find((village) => village.getId() === info.id);

            // without the data everything would look stopped.
            if (!village || !village.isReady()) {
                return;
            }

            const storage = getStorage(village);

            if (storage && storage.full) {
                add(LEVELS.URGENT, 'storage_full', 'Balancer', {village: info.name, resource: storage.type});
            } else if (storage && storage.hours <= SOON_HOURS) {
                add(LEVELS.SOON, 'storage_soon', 'Balancer', {
                    village: info.name,
                    resource: storage.type,
                    time: Date.now() + storage.hours * 3600000
                });
            }

            if (info.goal && info.goal.state === 'late') {
                add(LEVELS.SOON, 'goal_late', 'Overview', {village: info.name, building: info.goal.building});
            }

            if (!info.jobs.length && !info.complete) {
                if (builderQueue.isRunning() && info.missing && info.missing.length) {
                    add(LEVELS.INFO, 'queue_waiting', 'Overview', {village: info.name, building: info.next});
                } else {
                    add(LEVELS.SOON, 'queue_empty', 'Builder', {village: info.name});
                }
            }
        });

        attackPlanner.getNobleVillages().forEach(function (village) {
            add(LEVELS.INFO, 'nobles', 'Planner', {village: village.name, amount: village.nobles});
        });

        targetNotes.getReady().forEach(function (target) {
            add(LEVELS.INFO, 'target_ready', 'Targets', {village: target.name + ' (' + target.x + '|' + target.y + ')'});
        });

        if (!attackAlert.isRunning()) {
            add(LEVELS.INFO, 'alerts_off', 'Alerts', {});
        }

        return steps.sort((a, b) => a.level - b.level || (a.time || Infinity) - (b.time || Infinity) || 0);
    };

    nextSteps.isInitialized = function () {
        return initialized;
    };

    return nextSteps;
});
