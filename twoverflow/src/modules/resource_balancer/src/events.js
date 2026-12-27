define('two/resourceBalancer/events', [], function () {
    angular.extend(eventTypeProvider, {
        RESOURCE_BALANCER_START: 'resource_balancer_start',
        RESOURCE_BALANCER_STOP: 'resource_balancer_stop',
        RESOURCE_BALANCER_SENT: 'resource_balancer_sent'
    });
});
