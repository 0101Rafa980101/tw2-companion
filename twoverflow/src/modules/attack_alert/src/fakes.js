/**
 * Which attacks look like fakes. Only a guess: the game never shows the troops.
 */
define('two/attackAlert/fakes', [
    'conf/unitTypes'
], function (
    UNIT_TYPES
) {
    // what arrives this close before a noble is clearing the way for it.
    const CLEARING = 60 * 1000;
    const MANY_TARGETS = 3;
    const FAKE = 2;
    const REAL = -2;

    const SLOW_UNITS = [
        UNIT_TYPES.RAM,
        UNIT_TYPES.CATAPULT
    ];

    /**
     * @param {Array} attacks
     * @return {Object} By attack id: {kind: 'real'|'unknown'|'fake', reasons: Array<String>}
     */
    return function (attacks) {
        const targets = {};
        const nobles = {};
        const result = {};

        attacks.forEach(function (attack) {
            targets[attack.origin] = targets[attack.origin] || {};
            targets[attack.origin][attack.targetId] = true;

            if (attack.noble) {
                (nobles[attack.targetId] = nobles[attack.targetId] || []).push(attack.arrive);
            }
        });

        attacks.forEach(function (attack) {
            const amount = Object.keys(targets[attack.origin]).length;
            const reasons = [];
            let score = 0;

            if (attack.noble) {
                score = REAL;
                reasons.push('noble');
            } else {
                // a village has only one army.
                if (amount >= MANY_TARGETS) {
                    score += 2;
                    reasons.push('many_targets');
                } else if (amount > 1 && SLOW_UNITS.includes(attack.unit)) {
                    score += 1;
                    reasons.push('two_targets');
                }

                if ((nobles[attack.targetId] || []).some((arrive) => arrive >= attack.arrive && arrive - attack.arrive <= CLEARING)) {
                    score -= 4;
                    reasons.push('before_noble');
                }
            }

            result[attack.id] = {
                kind: score >= FAKE ? 'fake' : score <= REAL ? 'real' : 'unknown',
                reasons: reasons
            };
        });

        return result;
    };
});
