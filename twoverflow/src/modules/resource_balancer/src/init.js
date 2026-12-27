require([
    'two/ready',
    'two/resourceBalancer',
    'two/resourceBalancer/ui',
    'two/resourceBalancer/events'
], function (
    ready,
    resourceBalancer,
    resourceBalancerInterface
) {
    if (resourceBalancer.isInitialized()) {
        return false;
    }

    ready(function () {
        resourceBalancer.init();
        resourceBalancerInterface();
    });
});
