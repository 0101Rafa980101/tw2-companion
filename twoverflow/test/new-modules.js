/* Runs the recruiter, the balancer, the alerts and the forecast against a simulated game: node test/new-modules.js */
const fs = require('fs');
const path = require('path');
const src = path.join(__dirname, '..', 'src', 'modules');
const copy = (x) => JSON.parse(JSON.stringify(x));
const EV = new Proxy({}, {get: (t, k) => String(k)});
let failed = 0;
const ok = (name, pass, info) => { failed += !pass; console.log((pass ? 'ok    ' : 'FAIL  ') + name + '  ' + (info === undefined ? '' : info)); };
const tick = () => new Promise((r) => setImmediate(r));

const game = {'conf/unitTypes': {SPEAR: 'spear', SWORD: 'sword', AXE: 'axe', ARCHER: 'archer', LIGHT_CAVALRY: 'light_cavalry', MOUNTED_ARCHER: 'mounted_archer', HEAVY_CAVALRY: 'heavy_cavalry', RAM: 'ram', CATAPULT: 'catapult', SNOB: 'snob'},
    'conf/recruitingQueueTypes': {BARRACKS: 'barracks'}, 'conf/commandTypes': {TYPES: {ATTACK: 'attack', SUPPORT: 'support'}}, 'conf/buildingTypes': {},
    'helper/math': {actualDistance: (a, b) => { const c = a.y - b.y; let d = a.x - b.x; if (c % 2) { d += a.y % 2 ? 0.5 : -0.5; } return Math.sqrt(d * d + c * c * 0.75); }},
    'two/ready': (f) => f(), 'two/utils': {each: (x, f) => Object.values(x).forEach(f), notif () {}, formatDate: String, genVillageLabel: (v) => v.name}};

function load (module, files, deps, globals, stored) {
    const out = {}, handlers = {}, triggers = [], timers = [], listeners = {};
    const base = {hasOwn: Object.prototype.hasOwnProperty, eventTypeProvider: EV, routeProvider: EV, villageService: {initializeVillage () {}}, resourceService: {updateMaxStorage () {}, compute () {}}, window: {}, document: {addEventListener () {}},
        $rootScope: {loc: {ale: 'x'}, $on: (e, f) => { listeners[e] = f; }}, $filter: () => (k) => k, setInterval: (f) => timers.push(f), clearInterval () {}, setTimeout: (f, ms) => { if (ms < 5000) { setImmediate(f); } }, clearTimeout () {}, ...globals};
    let settings;
    const Settings = function (c) { const v = {}; for (const k in c.settingsMap) { v[k] = c.settingsMap[k].default; } settings = Object.assign(v, stored); this.getAll = () => copy(settings); this.get = (k) => settings[k]; this.onChange = () => {}; };
    const all = {...game, 'two/Settings': Settings, 'helper/time': {gameTime: () => 1e12}, 'queues/EventQueue': {trigger: (e) => { triggers.push(e); (handlers[e] || []).forEach((f) => f()); }, register: (e, f) => { (handlers[e] = handlers[e] || []).push(f); }}, Lockr: {get: (a, b) => b, set () {}}, ...deps};
    const names = Object.keys(base);
    const define = (id, needs, fn) => { if (!fn) { fn = needs; needs = []; } out[id] = fn(...needs.map((n) => { if (n in out) { return out[n]; } if (!(n in all)) { throw Error('dep ' + n); } return all[n]; })); };
    base.require = (n) => { if (!(n in all)) { throw Error(n); } return all[n]; }; names.push('require');
    for (const f of files) { new Function('define', ...names, fs.readFileSync(path.join(src, module, 'src', f), 'utf8'))(define, ...names.map((n) => base[n])); }
    return {out, triggers, listeners, settings: () => settings, cycle: () => timers[timers.length - 1]()};
}

const COSTS = {spear: [50, 30, 20, 1], sword: [30, 30, 70, 1], axe: [60, 30, 40, 1], light_cavalry: [125, 100, 250, 4], ram: [300, 200, 200, 5]};
const four = (c) => ({wood: c[0], clay: c[1], iron: c[2], food: c[3]});

async function recruiter (o) {
    const orders = [], units = copy(o.units || {}), jobs = [], stock = o.stock || [5000, 5000, 5000, 5000];
    const village = {getId: () => 7, isReady: () => true, isInitialized: () => true, getRecruitingQueue: () => ({length: o.queue || jobs.length}), getUnitInfo: () => ({getUnits: () => units, isRecruitable: (u) => !(o.locked || []).includes(u)}),
        getResources: () => ({getComputed: () => { const c = four(stock); return Object.fromEntries(Object.keys(c).map((k) => [k, {currentStock: c[k]}])); }})};
    const builder = {isRunning: () => !!o.next, getVillagePlan: () => ({costs: four(o.next)})};
    const M = load('unit_recruiter', ['settings.js', 'core.js'], {'two/builderQueue': builder}, {
        injector: {get: () => ({updateRecruitableUnits () {}, calculateCost: (n, u) => four(COSTS[u])})},
        modelDataService: {getGroupList: () => ({getGroupVillageIds: (g) => g === 3 ? [7] : []}), getSelectedCharacter: () => ({getVillages: () => ({7: village})})},
        socketService: {emit: (r, d) => { orders.push(d); if (o.mute) { return; } setImmediate(() => { const c = COSTS[d.unit_type]; c.forEach((x, i) => { stock[i] -= x * d.amount; }); units[d.unit_type] = units[d.unit_type] || {total: 0, recruiting: 0}; units[d.unit_type].total += d.amount; M.listeners.BARRACKS_RECRUIT_JOB_CREATED({}, d); }); }}
    }, {first_group: 3, ...o.settings});
    const mod = M.out['two/unitRecruiter']; mod.init(); mod.start(); await tick(); await tick();
    for (let i = 1; i < (o.cycles || 1); i++) { M.cycle(); await tick(); await tick(); }
    return {orders, units, stock, logs: mod.getLogs()};
}

async function main () {
    let r = await recruiter({settings: {first_axe: 120, first_light_cavalry: 40}, stock: [1e5, 1e5, 1e5, 1e4], cycles: 20});
    ok('recruiter stops at the wanted number', r.units.axe.total === 120 && r.units.light_cavalry.total === 40, r.orders.length + ' pedidos');
    ok('recruiter logs', r.logs.length === r.orders.length);
    r = await recruiter({settings: {first_axe: 1000}, units: {axe: {total: 900, recruiting: 100}}});
    ok('units in training count', r.orders.length === 0);
    r = await recruiter({settings: {first_axe: 1000, first_spear: 1000}, units: {axe: {total: 500, recruiting: 0}, spear: {total: 100, recruiting: 0}}});
    ok('most delayed unit first', r.orders[0].unit_type === 'spear');
    r = await recruiter({settings: {first_axe: 1000}, next: [4000, 4000, 4900, 50], cycles: 10});
    ok('builder resources are kept', r.stock[0] >= 4000 && r.stock[1] >= 4000 && r.stock[2] >= 4900 && r.orders.length > 0, r.stock.join(' '));
    r = await recruiter({settings: {first_axe: 1000, preserve_food: 4990}, cycles: 5}); ok('provisions are kept', r.stock[3] === 4990, r.stock[3]);
    r = await recruiter({settings: {first_axe: 1000}, queue: 2}); ok('waits with a full queue', !r.orders.length);
    r = await recruiter({settings: {first_ram: 100, first_axe: 100}, locked: ['ram']}); ok('locked unit is skipped', r.orders[0].unit_type === 'axe');
    r = await recruiter({settings: {first_axe: 100, first_group: false}}); ok('village without group is not touched', !r.orders.length);
    r = await recruiter({settings: {first_axe: 100}, mute: true, cycles: 5}); ok('one order until the server answers', r.orders.length === 1, r.orders.length);

    // ---- balancer
    const V = (id, x, y, s, extra) => ({id, x, y, stock: s, storage: 10000, ...extra});
    const balance = async (list, o = {}) => {
        const sent = [], asked = [];
        const make = (v) => ({getId: () => v.id, getName: () => 'v' + v.id, getX: () => v.x, getY: () => v.y, isReady: () => true, isInitialized: () => true,
            getTradeListModel: () => v.noTrades ? undefined : {getModels: () => (v.on || []).map((t, i) => ({id: v.id * 100 + i, completedAt: Date.now() + (t.arrived ? -1000 : 1e6), returning: !!t.back, targetVillageId: t.to || v.id, data: {res_wood: t.w || 0, res_clay: 0, res_iron: 0}}))},
            getResources: () => ({getMaxStorage: () => v.storage, getComputed: () => ({wood: {currentStock: v.stock[0]}, clay: {currentStock: v.stock[1]}, iron: {currentStock: v.stock[2]}})})});
        const vs = Object.fromEntries(list.map((v) => [v.id, make(v)]));
        const M = load('resource_balancer', ['settings.js', 'core.js'], {'two/builderQueue': {isRunning: () => !!o.reserve, getVillagePlan: (id) => o.reserve[id] ? {costs: four(o.reserve[id])} : false}}, {
            modelDataService: {getSelectedCharacter: () => ({getVillages: () => vs}), getGroupList: () => ({getGroupVillageIds: () => o.group || []})},
            socketService: {emit: (route, d, cb) => { if (route === 'TRADING_GET_MERCHANT_STATUS') { asked.push(d.village_id); cb({free: o.free === undefined ? 20 : o.free, total: 20, busy: 0}); } else { sent.push(d); cb({}); } }}
        }, {minimum: 20, target: 40, keep: 60, ...o.settings});
        const mod = M.out['two/resourceBalancer']; mod.init(); mod.start(); for (let i = 0; i < 4; i++) { await tick(); }
        return {sent, asked, logs: mod.getLogs(), status: mod.getStatus()};
    };
    const rich = V(1, 500, 500, [9000, 9000, 9000]), poor = V(2, 503, 500, [500, 5000, 5000]);
    r = await balance([rich, poor]);
    ok('fills the village up to the target', r.sent.length === 1 && r.sent[0].wood === 3000 && r.sent[0].start_village === 1 && !r.sent[0].wood.clay && r.sent[0].clay === 0 && r.sent[0].wood + 6000 <= 9000, JSON.stringify(r.sent[0]));
    ok('only asks the merchants of who sends', r.asked.join() === '1');
    r = await balance([rich, {...poor, on: [{w: 3000}]}]); ok('counts what is on the way', !r.sent.length);
    r = await balance([{...rich, on: [{w: 3000, to: 2}]}, poor]); ok('counts what the sender registered', !r.sent.length && r.status.reason === 'balanced', r.status.reason);
    r = await balance([{...rich, on: [{w: 3000, to: 2, arrived: true}]}, poor]); ok('arrived transports do not count twice', r.sent.length === 1);
    r = await balance([V(1, 500, 500, [5500, 5500, 5500]), poor]); ok('explains why nothing is sent', r.status.reason === 'no_spare' && r.status.last.result === 'no_spare');
    r = await balance([V(1, 500, 500, [7000, 5500, 5500]), V(2, 503, 500, [2500, 5000, 5000])], {settings: {minimum: 30, target: 50, keep: 50}}); ok('new defaults help sooner', r.sent.length === 1 && r.sent[0].wood === 2000, JSON.stringify(r.sent[0]));
    r = await balance([rich, {...poor, on: [{w: 3000, back: true}]}]); ok('returning merchants bring nothing', r.sent.length === 1);
    r = await balance([rich, poor], {free: 2}); ok('respects the merchants', r.sent[0].wood === 2000, r.sent[0].wood);
    r = await balance([rich, poor], {free: 2, settings: {preserve_merchants: 2}}); ok('keeps merchants free', !r.sent.length);
    r = await balance([rich, V(2, 560, 500, [500, 500, 500])]); ok('respects the distance', !r.sent.length);
    r = await balance([rich, poor], {reserve: {1: [8900, 0, 0, 0]}}); ok('next building of the sender is kept', !r.sent.length);
    r = await balance([rich, {...poor, noTrades: true}]); ok('ignores villages with unknown transports', !r.sent.length);
    r = await balance([rich, poor], {group: [2], settings: {group: 5}}); ok('only the group sends and receives', !r.sent.length);
    r = await balance([V(1, 500, 500, [9000, 100, 5000]), V(2, 501, 500, [100, 9000, 5000])]); ok('two villages help each other', r.sent.length === 2 && r.sent.every((t) => t.wood * t.clay === 0));
    r = await balance([rich, V(2, 501, 500, [0, 0, 0]), V(3, 502, 500, [1900, 9000, 9000])]); const out = (id, k) => r.sent.filter((t) => t.start_village === id).reduce((a, t) => a + t[k], 0);
    ok('nobody goes below the kept part', ['wood', 'clay', 'iron'].every((k) => out(1, k) <= 3000 && out(3, k) <= 3000), r.sent.length + ' envios');

    // ---- alerts
    const spoken = []; let commands = [];
    const cmd = (id, unit, type) => ({command_id: id, unit, command_type: type || 'attack', originVillage: {name: 'o'}, targetVillage: {name: 't' + id}, originCharacter: {name: 'p'}, model: {completedAt: Date.now() + 1e6 + id}});
    const Note = function (t) { spoken.push(t); }; Note.permission = 'granted';
    const alerts = (stored) => load('attack_alert', ['settings.js', 'incoming.js', 'core.js'], {'two/attackView': {getSlowestUnit: (c) => c.unit}}, {window: {Notification: Note}, injector: {get: () => ({formatCommand () {}})}, socketService: {emit: (route, d, cb) => cb({commands: copy(commands)})}}, stored);
    let A = alerts(); let al = A.out['two/attackAlert']; commands = [cmd(1, 'ram')]; al.init(); al.start();
    ok('old attacks do not alert', !spoken.length && al.getAttacks().length === 1);
    commands.push(cmd(2, 'ram'), cmd(3, 'ram')); A.listeners.COMMAND_INCOMING(); await tick(); await tick(); ok('new attacks alert once', spoken.length === 1 && /2/.test(spoken[0]), spoken.join());
    A.listeners.COMMAND_INCOMING(); await tick(); await tick(); ok('no repeated alert', spoken.length === 1);
    commands.push(cmd(4, 'snob')); A.listeners.COMMAND_INCOMING(); await tick(); await tick(); ok('noble is highlighted', spoken[1] === 'alert_noble');
    al.stop(); commands.push(cmd(5, 'ram')); A.listeners.COMMAND_INCOMING(); await tick(); await tick(); ok('stopped: silent', spoken.length === 2);
    spoken.length = 0; commands = []; A = alerts({}); al = A.out['two/attackAlert']; al.init(); al.start(); commands = [{...cmd(10, 'ram'), units: {snob: 1, ram: 50}}]; A.listeners.COMMAND_INCOMING(); await tick(); await tick(); ok('noble with slower units is still a noble', spoken[0] === 'alert_noble');
    spoken.length = 0; commands = []; A = alerts({nobles_only: true}); al = A.out['two/attackAlert']; al.init(); al.start(); commands = [cmd(6, 'ram')]; A.listeners.COMMAND_INCOMING(); await tick(); await tick(); ok('only nobles', !spoken.length);
    A = alerts({}); al = A.out['two/attackAlert']; al.init(); al.start(); al.useExternalAlarm(true); spoken.length = 0; commands.push(cmd(7, 'ram')); A.listeners.COMMAND_INCOMING(); await tick(); await tick(); const hushed = spoken.length; commands.push(cmd(8, 'snob')); A.listeners.COMMAND_INCOMING(); await tick(); await tick(); ok('quiet hours of the app: only nobles', hushed === 0 && spoken.length === 1 && !al.isAlarmOn());
    A = alerts({}); al = A.out['two/attackAlert']; al.init(); al.start(); commands.push(cmd(9, 'snob')); A.listeners.COMMAND_INCOMING(); await tick(); await tick(); const rings = al.isAlarmOn(); al.stopAlarm(); ok('alarm of nobles without the app', rings && !al.isAlarmOn());

    // ---- forecast
    const F = load('village_overview', ['goals.js', 'core.js'], {}, {}).out['two/villageOverview/forecast'];
    const base = (o) => ({sequence: ['a', 'a', 'b'], levels: {a: 0, b: 0}, jobs: [], slots: 1, stock: {wood: 0, clay: 0, iron: 0}, loot: 0, getProduction: () => 3600, getStorage: () => 1e6, getCosts: () => ({wood: 100, clay: 50, iron: 0}), getBuildTime: () => 40, ...o});
    let f = F(base()); ok('forecast waits for resources', Math.round(f.steps.a1) === 140 && Math.round(f.steps.a2) === 240 && Math.round(f.complete) === 340, JSON.stringify(f));
    f = F(base({stock: {wood: 1e4, clay: 1e4, iron: 0}, slots: 2})); ok('forecast: one building at a time', Math.round(f.complete) === 120, f.complete);
    f = F(base({levels: {a: 1, b: 0}, jobs: [{building: 'a', end: 500}]})); ok('forecast counts the queue', f.steps.a2 === 500 && Math.round(f.complete) === 540, JSON.stringify(f));
    ok('forecast: done village', F(base({levels: {a: 2, b: 1}})).complete === 0);
    ok('forecast without production', F(base({getProduction: () => 0})).complete === false);
    if (process.argv[2]) {
        // same village of test/builder-queue.js: the dates must match the complete simulation.
        const G = JSON.parse(fs.readFileSync(process.argv[2])), key = {ACADEMY: 'ac', BARRACKS: 'bar', CLAY_PIT: 'clay', FARM: 'farm', HEADQUARTER: 'hq', HOSPITAL: 'hos', IRON_MINE: 'iron', MARKET: 'mk', PRECEPTORY: 'ord', RALLY_POINT: 'rally', STATUE: 'stat', TAVERN: 'tav', TIMBER_CAMP: 'wood', WALL: 'wall', WAREHOUSE: 'ware'};
        let orders; new Function('define', 'hasOwn', fs.readFileSync(path.join(src, 'builder_queue/src/default-orders.js'), 'utf8'))((id, n, fn) => { orders = fn(key); }, Object.prototype.hasOwnProperty);
        const levels = Object.fromEntries(Object.keys(G.B).map((k) => [k, 0])); ['hq', 'wood', 'clay', 'iron', 'farm', 'ware', 'rally'].forEach((k) => { levels[k] = 1; });
        for (const [name, day] of [['Academy Rush', 15.7], ['Full Village Optimized', 20.1]]) {
            f = F({sequence: orders[name], levels, jobs: [], slots: 1, stock: {wood: 500, clay: 500, iron: 400}, loot: 300, getProduction: (t, l) => G.PROD[l[t]], getStorage: (l) => G.CAP[l.ware], getCosts: (b, l) => four(G.B[b][l]), getBuildTime: (b, l, c) => Math.max(0, G.B[b][l][4] - 30 * c.hq)});
            ok('forecast of ' + name + ' matches the simulation', Math.abs(f.steps.ac1 / 86400 - day) < 0.4, 'Academia ' + (f.steps.ac1 / 86400).toFixed(1) + ' (simulado ' + day + '), full ' + (f.complete / 86400).toFixed(1));
        }
    }
    process.exitCode = failed ? 1 : 0;
}
main();
