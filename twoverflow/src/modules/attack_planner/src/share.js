/**
 * A plan as a text, to arrive together with another player. Only the target and the time.
 */
define('two/planCode', [], function () {
    const PREFIX = 'TW2-';

    const checksum = function (text) {
        let sum = 7;

        for (let i = 0; i < text.length; i++) {
            sum = (sum * 31 + text.charCodeAt(i)) % 46656;
        }

        return ('00' + sum.toString(36)).slice(-3);
    };

    return {
        /**
         * @param {Object} plan {world, x, y, arrive, type}
         */
        encode: function (plan) {
            const text = [plan.world, plan.x, plan.y, plan.arrive.toString(36), plan.type === 'support' ? 's' : 'a'].join('.');

            return PREFIX + text + '.' + checksum(text);
        },
        /**
         * The code can come with other words around it.
         */
        decode: function (code) {
            const match = /TW2-(([a-z0-9_]{2,12})\.(\d{1,3})\.(\d{1,3})\.([0-9a-z]{7,9})\.([as]))\.([0-9a-z]{3})(?![0-9a-z])/i.exec(code || '');

            if (!match || checksum(match[1]) !== match[7]) {
                throw 'error_code';
            }

            return {
                world: match[2],
                x: parseInt(match[3], 10),
                y: parseInt(match[4], 10),
                arrive: parseInt(match[5], 36),
                type: match[6] === 's' ? 'support' : 'attack'
            };
        }
    };
});
