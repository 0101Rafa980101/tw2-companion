define('two/safeTroops/events', [], function () {
    angular.extend(eventTypeProvider, {
        SAFE_TROOPS_START: 'safe_troops_start',
        SAFE_TROOPS_STOP: 'safe_troops_stop',
        SAFE_TROOPS_UPDATE: 'safe_troops_update'
    });
});
