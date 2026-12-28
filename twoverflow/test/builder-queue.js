/* Runs the real BuilderQueue core against a simulated village.
   node test/builder-queue.js <costs.json> [core.js] [default-orders.js] */
const fs = require('fs');
const path = require('path');
const G = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const root = path.join(__dirname, '..', 'src');
const coreFile = process.argv[3] || root + '/modules/builder_queue/src/core.js';
const orderFile = process.argv[4] || root + '/modules/builder_queue/src/default-orders.js';
const day = 864e5;
const copy = (x) => JSON.parse(JSON.stringify(x));
const TYPES = {ACADEMY: 'ac', BARRACKS: 'bar', CLAY_PIT: 'clay', FARM: 'farm', HEADQUARTER: 'hq', HOSPITAL: 'hos', IRON_MINE: 'iron', MARKET: 'mk', PRECEPTORY: 'ord', RALLY_POINT: 'rally', STATUE: 'stat', TAVERN: 'tav', TIMBER_CAMP: 'wood', WALL: 'wall', WAREHOUSE: 'ware'};
const STATES = {POSSIBLE: 'possible', NOT_ENOUGH_RESOURCES: 'res', NOT_ENOUGH_FOOD: 'food'};

function load (file, deps, globals) {
    let out;
    globals = {hasOwn: Object.prototype.hasOwnProperty, ...globals};
    const names = Object.keys(globals);
    const define = (id, needs, fn) => { out = fn(...needs.map((n) => { if (!(n in deps)) { throw Error('dep ' + n); } return deps[n]; })); };
    new Function('define', ...names, fs.readFileSync(file, 'utf8'))(define, ...names.map((n) => globals[n]));
    return out;
}

const orders = () => load(orderFile, {'conf/buildingTypes': TYPES}, {});

function run (o) {
    let now = 0, seq = 0, timers = [], sent = 0, rejected = 0, maxed = 0;
    const at = (t, f, every) => { const id = ++seq; timers.push({id, t, f, every}); return id; };
    const L = {}; let pop = 0;
    for (const k in G.B) { L[k] = 0; }
    for (const k of ['hq', 'wood', 'clay', 'iron', 'farm', 'ware', 'rally']) { L[k] = 1; pop += G.B[k][1][3]; }
    Object.assign(L, o.levels);
    const st = o.stock || [500, 500, 400], jobs = [], reached = {}; let last = 0;
    const cap = () => G.CAP[L.ware];
    const grow = (t) => { const h = (t - last) / 36e5; ['wood', 'clay', 'iron'].forEach((k, i) => { st[i] = Math.min(cap(), st[i] + (G.PROD[L[k]] + (o.loot === undefined ? 100 : o.loot / 3)) * h); }); last = t; };
    const next = (k) => L[k] + jobs.filter((j) => j.building === k).length + 1;
    const state = (k) => { const c = G.B[k][next(k)]; return !c ? 'max' : (G.REQ[k] || 0) > L.hq ? 'missing' : k !== 'farm' && pop + c[3] > G.FARM[L.farm] ? 'food' : c.slice(0, 3).some((x, i) => x > st[i]) ? 'res' : 'possible'; };
    const data = (k) => { const c = G.B[k][next(k)]; return {level: L[k], upgradeability: state(k), nextLevelCosts: c && {wood: c[0], clay: c[1], iron: c[2]}}; };
    const queue = {getAmountJobs: () => jobs.length, getUnlockedSlots: () => o.slots || 1, getQueue: () => jobs};
    const bd = {getBuildingLevels: () => L, getDataForBuilding: data};
    const res = {getMaxStorage: cap, getComputed: () => ({wood: {currentStock: st[0]}, clay: {currentStock: st[1]}, iron: {currentStock: st[2]}})};
    const village = {getName: () => 'V', getX: () => 1, getY: () => 2, getId: () => 7, checkReadyState: () => ({buildingQueue: true, buildings: true}), buildingQueue: queue, buildingData: bd, getBuildingData: () => bd, getResources: () => res, isInitialized: () => true};
    let changed;
    const emit = (route, d, cb) => { sent++; at(now + (o.lag || 300), () => {
        if (state(d.building) !== 'possible' || jobs.length >= queue.getUnlockedSlots()) { rejected++; return cb({}); }
        const c = G.B[d.building][next(d.building)], job = {building: d.building, level: next(d.building)};
        [0, 1, 2].forEach((i) => { st[i] -= c[i]; }); pop += c[3]; jobs.push(job); maxed = Math.max(maxed, jobs.length);
        const start = Math.max(now, job.after || 0);
        at(start + Math.max(0, c[4] - 30 * L.hq) * 1000, () => { jobs.splice(jobs.indexOf(job), 1); L[d.building]++; reached[d.building + L[d.building]] = now; changed(null, {village_id: 7}); });
        cb({job});
    }); };
    const S = {building_orders: copy(o.orders), building_sequence: o.active, group_villages: o.group || false, second_group: o.second || false, second_sequence: 'S', preserve_wood: 0, preserve_clay: 0, preserve_iron: 0, priorize_farm: true};
    let onChange;
    const Settings = function () { this.getAll = () => copy(S); this.onChange = (f) => { onChange = f; }; this.set = (k, v, q) => { S[k] = v; onChange({}, {analyse: true}, q || {}); }; };
    const angular = {copy, equals: (a, b) => JSON.stringify(a) === JSON.stringify(b)};
    const FakeDate = {now: () => now};
    const core = load(coreFile, {
        'two/ready': (f) => f(), 'two/utils': {each: (x, f) => Object.keys(x).forEach((k) => f(x[k], k))}, 'two/Settings': Settings,
        'two/builderQueue/settings': {GROUP_VILLAGES: 'group_villages', ACTIVE_SEQUENCE: 'building_sequence', BUILDING_SEQUENCES: 'building_orders', PRESERVE_WOOD: 'preserve_wood', PRESERVE_CLAY: 'preserve_clay', PRESERVE_IRON: 'preserve_iron', PRIORIZE_FARM: 'priorize_farm', SECOND_GROUP: 'second_group', SECOND_SEQUENCE: 'second_sequence'},
        'two/builderQueue/settings/map': {}, 'two/builderQueue/settings/updates': {ANALYSE: 'analyse'},
        'two/builderQueue/sequenceStatus': {SEQUENCE_SAVED: 'saved', SEQUENCE_INVALID: 'invalid', SEQUENCE_EXISTS: 'exists', SEQUENCE_NO_EXISTS: 'no'},
        'conf/upgradeabilityStates': STATES, 'conf/buildingTypes': TYPES, 'conf/locationTypes': {}, 'queues/EventQueue': {trigger () {}}, Lockr: {get: (a, b) => b, set () {}}, 'helper/time': {gameTime: () => now}
    }, {
        angular, Date: FakeDate, $rootScope: {$on: (e, f) => { changed = f; }}, eventTypeProvider: {}, routeProvider: {}, socketService: {emit},
        injector: {get: () => ({compute () {}, canBeFinishedForFree: () => false})}, resourceService: {updateMaxStorage () {}}, villageService: {},
        modelDataService: {getSelectedCharacter: () => ({getVillage: () => village, getVillages: () => ({7: village})}), getGroupList: () => ({getGroupVillageIds: (g) => g === o.second ? [7] : o.groupIds || []}), getGameData: () => ({getBuildings: () => Object.fromEntries(Object.keys(G.B).map((k) => [k, {max_level: G.B[k].length - 1}]))})},
        setTimeout: (f, ms) => at(now + ms, f), setInterval: (f, ms) => at(now + ms, f, ms), clearInterval: (id) => { timers = timers.filter((t) => t.id !== id); }
    });
    core.init();
    core.start();
    if (o.during) { at(o.duringAt, () => o.during(core, S, changed)); }
    const goal = o.goal || o.orders[o.active].length;
    const built = () => Object.values(L).reduce((a, b) => a + b, 0);
    while (now < (o.days || 250) * day && built() < goal) {
        let i = 0; for (let j = 1; j < timers.length; j++) { if (timers[j].t < timers[i].t) { i = j; } }
        const t = timers[i]; grow(t.t); now = t.t;
        if (t.every) { t.t += t.every; } else { timers.splice(i, 1); }
        t.f();
    }
    return {days: +(now / day).toFixed(1), built: built(), goal, academy: reached.ac1 && +(reached.ac1 / day).toFixed(1), sent, rejected, maxed, L, core, at: reached};
}

module.exports = {run, orders};

if (require.main === module) {
    let bad = 0;
    const ok = (n, c, x) => { console.log((c ? 'ok    ' : 'FAIL  ') + n + (x ? '  ' + x : '')); if (!c) { bad++; } };
    const show = (r) => `${r.built}/${r.goal} em ${r.days} d, Academia ${r.academy}, pedidos recusados ${r.rejected}`;
    const O = orders(), N = 'Full Village Optimized';
    if (O[N]) {
        for (const slots of [1, 2]) { const r = run({orders: O, active: N, slots}); ok(`optimized, ${slots} slot`, r.built === 296 && r.days < 80 && !r.rejected && r.maxed === slots, show(r)); }
    }
    const GOALS = {'Academy Rush': ['ac1', 17], 'Full Defense': ['wall20', 14], 'Full Recruitment': ['bar25', 21], 'Full Economy': ['iron30', 21]};
    for (const n in GOALS) {
        const [key, limit] = GOALS[n];
        if (O[n]) { const x = run({orders: O, active: n, loot: 300}), d = +(x.at[key] / day).toFixed(1); ok(n, x.built === 296 && d < limit && !x.rejected, `${key} em ${d} d, ${show(x)}`); }
    }
    let r = run({orders: O, active: 'Full Village', slots: 1}); ok('Full Village ends', r.built === r.goal, show(r));
    r = run({orders: O, active: 'Essential', slots: 1}); ok('Essential ends', r.built === r.goal, show(r));
    r = run({orders: {A: [...Array(6).fill('farm'), 'hq', 'wood', 'clay', 'iron', 'ware', 'rally', ...Array(4).fill('wood')], B: [...Array(6).fill('farm'), 'hq', 'wood', 'clay', 'iron', 'ware', 'rally', ...Array(4).fill('wood'), ...Array(3).fill('clay')]}, active: 'A', goal: 19, days: 5, duringAt: 3 * day, during: (c) => c.getSettings().set('building_sequence', 'B')}); ok('switching sequence works without reload', r.built === 19, show(r));
    r = run({orders: {A: ['hq', 'wood', 'clay', 'iron', 'farm', 'ware', 'rally', 'bar', 'hq', 'wood', 'wood']}, active: 'A', days: 5}); ok('missing requirement does not stall', r.built === 11, show(r));
    r = run({orders: {A: ['hq', 'wood', 'clay', 'iron', 'farm', 'ware', 'rally', ...Array(4).fill('farm'), ...Array(24).fill('wood')]}, active: 'A', days: 60, goal: 999}); ok('small warehouse does not stall', r.L.wood === 25, 'Bosque ' + r.L.wood + ', Armazém ' + r.L.ware);
    r = run({orders: {A: ['hq', 'wood', 'clay', 'iron', 'farm', 'ware', 'rally', 'wood', 'wood']}, active: 'A', days: 1, group: 5, groupIds: [], duringAt: 36e5, during: (c, S, changed) => changed(null, {village_id: 7})}); ok('village out of the group is left alone', r.sent === 0);
    for (const group of [false, 5]) { r = run({orders: {A: ['hq', 'wood', 'clay', 'iron', 'farm', 'ware', 'rally', 'wood', 'wood'], S: ['hq', 'wood', 'clay', 'iron', 'farm', 'ware', 'rally', 'clay', 'clay']}, active: 'A', days: 1, second: 6, group, goal: 9}); ok('second group follows its own sequence' + (group ? ', also outside of the main group' : ''), r.L.clay === 3 && r.L.wood === 1, 'Poço ' + r.L.clay + ', Bosque ' + r.L.wood); }
    r = run({orders: {A: ['hq']}, active: 'A', goal: 1, days: 1}); ok('impossible sequence is refused', r.core.updateBuildingSequence('A', Array(31).fill('hq')) === 'invalid' && r.core.updateBuildingSequence('A', Array(30).fill('hq')) === 'saved');
    let seen;
    const start = ['hq', 'wood', 'clay', 'iron', 'farm', 'ware', 'rally', 'wood', 'clay'];
    const look = (o) => { seen = null; run({orders: {A: start, S: start.concat('iron')}, active: 'A', days: 0.01, goal: 99, duringAt: 500, during: (c) => { seen = c.getVillagesStatus()[0]; }, ...o}); return seen; };
    let v = look({}); ok('village status: building now and what is next', v.state === 'building' && v.source === 'main' && v.sequenceId === 'A' && v.jobs[0].building === 'wood' && v.jobs[0].level === 2 && v.next === 'clay' && v.done === 7 && v.total === 9, JSON.stringify(v));
    v = look({second: 6}); ok('village status: second group', v.source === 'second' && v.sequenceId === 'S');
    v = look({group: 5}); ok('village status: out of the groups', v.state === 'out' && !v.sequenceId);
    v = look({stock: [0, 0, 0]}); ok('village status: waiting for resources', v.state === 'resources' && !v.jobs.length, v.state);
    v = look({during: (c) => { c.stop(); seen = c.getVillagesStatus()[0]; c.start(); }}); ok('village status: stopped', v.state === 'stopped');
    v = look({levels: {wood: 2, clay: 2}}); ok('village status: done', v.state === 'done' && v.done === v.total, v.state);
    process.exit(bad ? 1 : 0);
}
