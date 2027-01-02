/**
 * Attacks on the way to the player villages, shared by the alerts and the safe troops.
 */
define('two/incomingAttacks', [
    'two/attackView',
    'two/ready',
    'two/utils',
    'conf/unitTypes',
    'conf/commandTypes',
    'queues/EventQueue'
], function (
    attackView,
    ready,
    utils,
    UNIT_TYPES,
    COMMAND_TYPES,
    eventQueue
) {
    // big attacks arrive as many commands at once.
    const REQUEST_DELAY = 500;
    const REQUEST_LIMIT = 100;
    const REQUEST_PAGES = 10;
    const overviewService = injector.get('overviewService');

    let initialized = false;
    let requestTimer;
    let attacks = [];
    let loading = [];

    const readAttack = function (command) {
        overviewService.formatCommand(command);

        const unit = attackView.getSlowestUnit(command);
        const units = command.units || command.unit_info || {};
        const hasNoble = !!(units.snob || units[UNIT_TYPES.SNOB] || (command.unit_types && command.unit_types.indexOf(UNIT_TYPES.SNOB) >= 0));

        return {
            id: command.command_id,
            unit: unit,
            // the slowest unit can hide a noble that travels with slower troops.
            noble: hasNoble || unit === UNIT_TYPES.SNOB,
            player: command.originCharacter ? command.originCharacter.name : '',
            origin: utils.genVillageLabel(command.originVillage),
            target: utils.genVillageLabel(command.targetVillage),
            targetId: command.targetVillage.id,
            arrive: command.model.completedAt
        };
    };

    const incomingAttacks = {};

    incomingAttacks.load = function (offset) {
        offset = offset || 0;

        if (!offset) {
            loading = [];
        }

        socketService.emit(routeProvider.OVERVIEW_GET_INCOMING, {
            count: REQUEST_LIMIT,
            offset: offset,
            sorting: 'time_completed',
            reverse: 0,
            groups: [],
            command_types: [
                COMMAND_TYPES.TYPES.ATTACK
            ],
            villages: []
        }, function (data) {
            const page = data.commands || [];

            loading = loading.concat(page.filter(function (command) {
                return command.command_type === COMMAND_TYPES.TYPES.ATTACK;
            }).map(readAttack));

            if (page.length >= REQUEST_LIMIT && offset + REQUEST_LIMIT < REQUEST_LIMIT * REQUEST_PAGES) {
                incomingAttacks.load(offset + REQUEST_LIMIT);
                return;
            }

            attacks = loading;
            eventQueue.trigger(eventTypeProvider.INCOMING_ATTACKS_UPDATE);
        });
    };

    const requestAttacks = function () {
        clearTimeout(requestTimer);
        requestTimer = setTimeout(incomingAttacks.load, REQUEST_DELAY);
    };

    incomingAttacks.init = function () {
        if (initialized) {
            return;
        }

        initialized = true;

        $rootScope.$on(eventTypeProvider.COMMAND_INCOMING, requestAttacks);
        $rootScope.$on(eventTypeProvider.COMMAND_CANCELLED, requestAttacks);
        ready(incomingAttacks.load, ['initial_village']);
    };

    /**
     * Attacks still on the way, the first to arrive on top.
     */
    incomingAttacks.getAll = function () {
        const now = Date.now();

        return attacks.filter((attack) => attack.arrive > now).sort((a, b) => a.arrive - b.arrive);
    };

    return incomingAttacks;
});
