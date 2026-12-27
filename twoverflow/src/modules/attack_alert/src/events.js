define('two/attackAlert/events', [], function () {
    angular.extend(eventTypeProvider, {
        ATTACK_ALERT_START: 'attack_alert_start',
        ATTACK_ALERT_NEW: 'attack_alert_new',
        ATTACK_ALERT_STOP: 'attack_alert_stop',
        ATTACK_ALERT_UPDATE: 'attack_alert_update',
        INCOMING_ATTACKS_UPDATE: 'incoming_attacks_update'
    });
});
