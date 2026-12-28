/**
 * Plans saved to use again with other targets. Never the target nor the time.
 */
define('two/planTemplates', [
    'Lockr'
], function (
    Lockr
) {
    const STORAGE_KEY = 'attack_planner_templates';
    const LIMIT = 20;
    const NAME_LIMIT = 30;
    const FIELDS = ['type', 'strategy', 'units', 'gap', 'demolish', 'nobles', 'escort', 'clear'];
    const FAKE_FIELDS = ['units', 'each', 'train', 'spread', 'amount'];

    const copy = (value) => JSON.parse(JSON.stringify(value));

    const pick = function (source, fields) {
        const result = {};

        fields.forEach(function (field) {
            if (source && source[field] !== undefined) {
                result[field] = copy(source[field]);
            }
        });

        return result;
    };

    const getAll = () => Lockr.get(STORAGE_KEY, []);

    return {
        getAll: getAll,
        /**
         * The same name replaces the old one.
         */
        save: function (name, form) {
            name = String(name || '').trim().slice(0, NAME_LIMIT);

            if (!name) {
                throw 'error_template_name';
            }

            const others = getAll().filter((template) => template.name !== name);

            if (others.length >= LIMIT) {
                throw 'error_template_limit';
            }

            Lockr.set(STORAGE_KEY, others.concat({
                name: name,
                form: pick(form, FIELDS),
                fake: pick(form.fake, FAKE_FIELDS)
            }).sort((a, b) => a.name < b.name ? -1 : 1));
        },
        remove: function (name) {
            Lockr.set(STORAGE_KEY, getAll().filter((template) => template.name !== name));
        },
        /**
         * The target, the time and the villages of the fakes stay as they are.
         */
        apply: function (name, form) {
            const template = getAll().find((template) => template.name === name);

            if (!template) {
                return false;
            }

            Object.assign(form, pick(template.form, FIELDS));
            Object.assign(form.fake, pick(template.fake, FAKE_FIELDS));

            return true;
        }
    };
});
