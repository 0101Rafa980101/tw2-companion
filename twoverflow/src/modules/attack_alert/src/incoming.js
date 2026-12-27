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
    const overviewService = injector.get('overviewService');

    let initialized = false;
    let requestTimer;
    let attacks = [];

    const onAttacksLoaded = function (data) {
        attacks = data.commands.filter(function (command) {
            return command.command_type === COMMAND_TYPES.TYPES.ATTACK;
        }).map(function (command) {
            overviewService.formatCommand(command);

            const unit = attackView.getSlowestUnit(command);

            return {
                id: command.command_id,
                unit: unit,
                // only by the travel time: trebuchets and nobles have close speeds.
                noble: unit === UNIT_TYPES.SNOB,
                player: command.originCharacter ? command.originCharacter.name : '',
                origin: utils.genVillageLabel(command.originVillage),
                target: utils.genVillageLabel(command.targetVillage),
                targetId: command.targetVillage.id,
                arrive: command.model.completedAt
            };
        });

        eventQueue.trigger(eventTypeProvider.INCOMING_ATTACKS_UPDATE);
    };

    const incomingAttacks = {};

    incomingAttacks.load = function () {
        socketService.emit(routeProvider.OVERVIEW_GET_INCOMING, {
            count: REQUEST_LIMIT,
            offset: 0,
            sorting: 'time_completed',
            reverse: 0,
            groups: [],
            command_types: [
                COMMAND_TYPES.TYPES.ATTACK
            ],
            villages: []
        }, onAttacksLoaded);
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
