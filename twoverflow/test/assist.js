/* Limits, next steps, scout reports and news in a simulated game: node test/assist.js */
const fs = require('fs');
const path = require('path');
const src = path.join(__dirname, '..', 'src', 'modules');
const copy = (x) => JSON.parse(JSON.stringify(x));
const EV = new Proxy({}, {get: (t, k) => String(k)});
const ROUTES = new Proxy({}, {get: (t, k) => ({type: 'route/' + String(k)})});
let failed = 0;
const limitEvents = [];
const ok = (name, pass, info) => { failed += !pass; console.log((pass ? 'ok    ' : 'FAIL  ') + name + '  ' + (info === undefined ? '' : info)); };

function load (files, deps, globals = {}, store = {}, values = {}) {
    const out = {}, listeners = {};
    const Settings = function (c) { const v = {}; for (const k in c.settingsMap) { v[k] = c.settingsMap[k].default; } Object.assign(v, values); this.get = (k) => values[k] === undefined ? v[k] : values[k]; this.getAll = () => v; this.onChange = (f) => { this.change = f; }; };
    const all = {'two/Settings': Settings, Lockr: {get: (k, d) => k in store ? copy(store[k]) : d, set: (k, v) => { store[k] = copy(v); }}, ...deps};
    const define = (id, needs, fn) => { out[id] = fn(...needs.map((n) => { if (n in out) { return out[n]; } if (!(n in all)) { throw Error('dep ' + n); } return all[n]; })); };
    const g = {$rootScope: {loc: {ale: 'x'}, $on: (e, f) => { listeners[e] = f; }}, $filter: () => (k) => k, eventTypeProvider: EV, routeProvider: ROUTES, resourceService: {updateMaxStorage () {}}, setInterval () {}, setTimeout, clearTimeout, require: (n) => { if (!(n in all)) { throw Error(n); } return all[n]; }, ...globals};
    const names = Object.keys(g);
    files.forEach((f) => new Function('define', ...names, fs.readFileSync(path.join(src, f), 'utf8').replace(/___overflow_version/g, require('../package.json').version))(define, ...names.map((n) => g[n])));
    return {out, listeners};
}

function limits (values, store = {}, ids = ['farmOverflow', 'builderQueue', 'autoCollector']) {
    let now = new Date(2027, 0, 5, 12).getTime(); const notifs = [], mods = {};
    ids.forEach((id) => { let on = false; mods['two/' + id] = {isRunning: () => on, start: () => { on = true; }, stop: () => { on = false; }}; });
    const D = function (...a) { return a.length ? new Date(...a) : new Date(now); }; D.now = () => now;
    const M = load(['limits/src/settings.js', 'limits/src/core.js'], {'queues/EventQueue': {trigger: (e) => { limitEvents.push(e); }}, 'two/ui': {getName: (x) => x}, 'two/utils': {notif: (t, m) => notifs.push(t + ' ' + m)}, ...mods}, {Date: D}, store, values);
    const mod = M.out['two/limits']; mod.init();
    return {mod, mods, notifs, store, hour: (d, h) => { now = new Date(2027, 0, d, h).getTime(); mod.check(); }, wait: (ms) => { now += ms; }, error: (route) => M.listeners.MESSAGE_ERROR({}, route ? {cause: 'route/' + route} : {message: 'x'}), on: () => Object.keys(mods).filter((k) => mods[k].isRunning()).map((k) => k.slice(4)).join()};
}

async function main () {
    // ---- limits
    let values = {hours: true, start_hour: 8, end_hour: 23}, L = limits(values);
    L.mods['two/farmOverflow'].start(); L.mods['two/autoCollector'].start(); L.hour(5, 22); ok('limits: works during the hours', L.on() === 'farmOverflow,autoCollector');
    L.hour(5, 23); ok('limits: pauses at the end', L.on() === '' && L.mod.getStatus().paused.length === 2 && L.notifs.length === 1, L.notifs.join());
    L.hour(6, 3); ok('limits: tells it only once', L.notifs.length === 1);
    L.hour(6, 8); ok('limits: comes back with the same modules', L.on() === 'farmOverflow,autoCollector' && !L.mod.getStatus().paused.length);
    L.hour(6, 23); L.mod.forgetPaused(); L.hour(7, 9); ok('limits: stop all also forgets the pause', L.on() === '');
    L.mods['two/builderQueue'].start(); L.hour(7, 23); values.hours = false; L.hour(7, 23); ok('limits: turning the hours off comes back', L.on() === 'builderQueue');
    L = limits({hours: true, start_hour: 22, end_hour: 6}); const hours = [21, 22, 23, 0, 5, 6, 12].map((h) => { L.hour(5, h); return +L.mod.isWorkingTime(); }); ok('limits: hours over midnight', hours.join('') === '0111100', hours.join(''));
    L = limits({hours: true, start_hour: 5, end_hour: 5}); ok('limits: same hour is the whole day', L.mod.isWorkingTime());
    const store = {}; L = limits({hours: true, start_hour: 8, end_hour: 23}, store); L.mods['two/autoCollector'].start(); L.mods['two/farmOverflow'].start(); L.hour(5, 23); L = limits({hours: true, start_hour: 8, end_hour: 23}, store); L.hour(6, 9); ok('limits: after a refresh every paused module comes back', L.on() === 'farmOverflow,autoCollector');

    L = limits({attacks: 3}); for (let i = 0; i < 3; i++) { L.mod.addAttack(); L.wait(60000); } ok('limits: attacks per hour', !L.mod.canAttack() && L.mod.getStatus().attacks === 3); L.wait(57.5 * 60000); ok('limits: free one hour later', L.mod.canAttack() && L.mod.getStatus().attacks === 2);
    L = limits({}); for (let i = 0; i < 500; i++) { L.mod.addAttack(); } ok('limits: without limit by default', L.mod.canAttack());

    L = limits({errors: 5}); L.mods['two/farmOverflow'].start(); L.mods['two/builderQueue'].start();
    for (let i = 0; i < 4; i++) { L.error('SEND_PRESET'); } ok('limits: four errors are accepted', L.on() === 'farmOverflow,builderQueue'); L.error('SEND_PRESET');
    ok('limits: the fifth stops only that module', L.on() === 'builderQueue' && L.mod.getStatus().stopped[0].name === 'Farmer', L.notifs.join());
    L.mods['two/farmOverflow'].start(); ok('limits: started again, no longer stopped', !L.mod.getStatus().stopped.length); for (let i = 0; i < 4; i++) { L.error('SEND_PRESET'); } L.mod.addAttack(); for (let i = 0; i < 4; i++) { L.error('SEND_PRESET'); } ok('limits: an attack sent clears the errors', L.on() === 'farmOverflow,builderQueue');
    for (let i = 0; i < 20; i++) { L.error('VILLAGE_UPGRADE_BUILDING'); L.wait(3 * 60000); } ok('limits: errors far apart do not count', L.on().includes('builderQueue'));
    for (let i = 0; i < 20; i++) { L.error(); L.error('SOMETHING_ELSE'); } ok('limits: other messages do not count', L.on() === 'farmOverflow,builderQueue');
    L = limits({errors: 0}); L.mods['two/farmOverflow'].start(); for (let i = 0; i < 50; i++) { L.error('SEND_PRESET'); } ok('limits: zero never stops', L.on() === 'farmOverflow');

    // ---- shared plan and desktop app
    const plan = load(['attack_planner/src/share.js'], {}).out['two/planCode']; const p1 = {world: 'pt99', x: 5, y: 498, arrive: 1799182800123, type: 'support'}, code = plan.encode(p1);
    ok('plan code: goes and comes back', JSON.stringify(plan.decode('olha: ' + code + ' ok?')) === JSON.stringify(p1), code);
    const bad = [code.slice(0, -1), code.replace('498', '499'), '', undefined, 'TW2-x'].filter((c) => { try { plan.decode(c); return true; } catch (e) { return e !== 'error_code'; } }); ok('plan code: wrong codes are refused', !bad.length, bad.join());
    const events = {}, on = {Farmer: true}, win = {}, sockets = {}; let tickStorage, wood = 5; const stored = {};
    const appVillage = {getId: () => 1, getName: () => 'R1', isReady: () => true, getResources: () => ({getProductionRates: () => ({wood: {current: 10}, clay: {current: 99}, iron: {current: 0}}), getMaxStorage: () => 100, getComputed: () => ({wood: {currentStock: wood}, clay: {currentStock: 1}, iron: {currentStock: 1}})})};
    const LABELS = ['Farmer', 'Builder', 'Alerts']; let working = true, later = [];
    let nowSteps = [], tickSteps; const quiet = {getWeeks: () => ({weeks: [], villages: []})}, external = [];
    const app = load(['app_bridge/src/core.js'], {'two/attackAlert': {useExternalAlarm: () => external.push(1)}, 'two/attackAlert/defense': {getHelpers: () => [{name: 'h', food: 5, spare: 9, units: {}}]}, 'two/attackAlert/fakes': (l) => Object.fromEntries(l.map((a) => [a.id, {kind: 'real'}])), 'two/battleReports': {getBalance: () => ({weeks: []})}, 'two/villageOverview': {getVillages: () => [{id: 1, name: 'R1', goal: {building: 'wall', level: 5, state: 'late', date: Date.now() + 99}}]}, 'two/nextSteps': {getAll: () => nowSteps}, 'two/ui': {getModules: () => LABELS.map((l) => ({label: l, name: 'n' + l, on: !!on[l]})), stop: (l) => { on[l] = false; return true; }, getRunning: () => LABELS.filter((l) => on[l]), isRunning: (l) => !!on[l], getName: (l) => 'n' + l, start: (l) => { on[l] = true; return true; }, stopAll: () => { on.Farmer = on.Builder = false; }}, 'two/limits': {isInitialized: () => true, isWorkingTime: () => working, forgetPaused: (l) => { later = l ? later.filter((x) => x !== l) : []; }, getStatus: () => ({paused: later.map((label) => ({label}))}), pauseLater: (l) => { later = l.filter((x) => x !== 'Alerts'); return later; }}, 'two/history': {getDays: () => [{points: 10, troops: 5}, {points: 30, troops: 4}], getWeeks: (n) => quiet.getWeeks(n)}, 'two/incomingAttacks': {init () {}, getAll: () => [{noble: true, unit: 'snob', player: 'X', origin: 'a', target: 'b', arrive: Date.now() + 5000}]}, 'two/commandQueue': {isRunning: () => true, getWaitingCommands: () => Array.from({length: 40}, (_, i) => ({type: 'attack', origin: {n: 'o'}, target: {n: 't'}, sendTime: 1000000 + (40 - i) * 1000, arriveTime: 2000000}))}, 'two/settingsBackup': {create: () => '{}'}, 'two/builderQueue': {getVillagePlan: () => ({next: 'farm'}), getLogs: () => [{time: Date.now()}, {time: 1}]}, 'two/farmOverflow': {getHaulStats: () => ({total: 7})}, 'two/utils': {formatDate: (ms, f) => { const d = new Date(ms), t = (n) => String(n).padStart(2, '0'); return f === 'dd/MM' ? t(d.getDate()) + '/' + t(d.getMonth() + 1) : d.toISOString().slice(0, 10); }, genVillageLabel: (v) => v.n}, 'helper/time': {gameTime: () => 1000000}, 'queues/EventQueue': {register: (e, f) => { events[e] = f; }}},
        {window: win, setTimeout: (f) => { tickSteps = f; }, setInterval: (f) => { tickStorage = tickStorage || f; }, $rootScope: {loc: {ale: 'x'}, $on: (e, f) => { sockets[e] = f; }}, modelDataService: {getSelectedCharacter: () => ({getWorldId: () => 'pt99', getVillages: () => ({1: appVillage}), data: {world_name: 'Mundo'}}), getGameData: () => ({getUnitsObject: () => ({axe: {food: 1}, snob: {food: 100}})})}}, stored).out['two/appBridge']; app.init();
    events.ATTACK_ALERT_NEW({noble: true, title: 'a', body: 'b', other: 1}); const poll = win.estrategaTW2.poll(); ok('app: status and events', poll.world.name === 'Mundo' && poll.running[0].name === 'nFarmer' && poll.events.length === 1 && !win.estrategaTW2.poll().events.length, JSON.stringify(poll));
    { const full = () => { tickStorage(); return win.estrategaTW2.poll().events.filter((e) => e.type === 'full').length; }, seen = [full()]; wood = 100; seen.push(full(), full()); wood = 95; seen.push(full()); wood = 100; seen.push(full()); wood = 50; seen.push(full()); wood = 100; seen.push(full());
        ok('app: full storage warns once until there is space', seen.join() === '0,1,0,0,0,0,1', seen.join()); }
    events.LIMITS_STOPPED({name: 'Farm', reason: 'r'}); ok('app: a part that stopped', win.estrategaTW2.poll().events[0].type === 'stopped');
    { const before = win.estrategaTW2.poll().offline; sockets.SOCKET_DISCONNECTED({}, {}, 'transport close'); const r = win.estrategaTW2.poll(); sockets.SOCKET_DISCONNECTED({}, {}, 'io server disconnect'); const k = win.estrategaTW2.poll().kicked; sockets.SOCKET_CONNECTED({}); const c = win.estrategaTW2.poll();
        ok('app: connection', before === 0 && r.offline >= 0 && !r.kicked && k && c.offline === 0 && !c.kicked); }
    { Object.assign(appVillage, {getX: () => 1, getY: () => 2, getPoints: () => 9, isInitialized: () => true, getUnitInfo: () => ({getUnits: () => ({axe: {total: 5}, snob: {total: 1}})}), getBuildingQueue: () => ({getQueue: () => [{building: 'wall', level: 3, completedAt: Date.now() + 1000}]}), getResources: () => ({getProductionRates: () => ({wood: {current: 10}, clay: {current: 99}, iron: {current: 0}}), getMaxStorage: () => 100, getComputed: () => ({wood: {currentStock: 9.7}, clay: {currentStock: 1}, iron: {currentStock: 1}, food: {currentStock: 7}})})});
        const live = win.estrategaTW2.getLive(), v = live.villages[0], a = live.attacks[0];
        ok('app: phone, village', v.troops === 105 && v.resources.join() === '9,1,1' && v.food === 7 && v.full === 3600000 && v.goal.name === 'wall' && v.goal.state === 'late' && v.storage === 100 && v.jobs[0].time > 900 && v.jobs[0].time <= 1000 && !!v.next, JSON.stringify(v));
        ok('app: phone, modules and charts', live.modules.some((m) => m.on) && live.days.length === 2 && Array.isArray(live.growth), JSON.stringify(live.modules.slice(0, 2))); ok('app: phone, attacks and commands', a.guess === 'real' && a.help[0].time === 9 && a.noble && a.time > 4900 && a.time <= 5000 && live.attacksTotal === 1 && live.commandsTotal === 40 && live.commands.length === 30 && live.commands[0].time === 1000 && live.commands[1].time === 2000 && live.commands[0].origin === 'o' && live.farm === 7, JSON.stringify(live.commands[0]));
        appVillage.isReady = () => false; ok('app: phone, village still loading', win.estrategaTW2.getLive().villages[0].ready === false); appVillage.isReady = () => true; }
    ok('app: resume only what is off', win.estrategaTW2.resume(['Farmer', 'Builder']).join() === 'Builder'); win.estrategaTW2.stopAll(); working = false;
    ok('app: outside of the hours they wait', win.estrategaTW2.resume(['Farmer', 'Alerts']).join() === 'Alerts' && later.join() === 'Farmer' && !on.Farmer);
    ok('app: summary', JSON.stringify(win.estrategaTW2.getSummary()) === '{"points":30,"pointsChange":20,"troopsChange":-1,"farm":7,"built":1,"late":["R1: wall 5"]}');

    { const types = () => { tickSteps(); return win.estrategaTW2.poll().events.map((e) => e.type + ':' + e.body); }; const step = (key, village) => ({key, village});
        nowSteps = [step('queue_empty', 'A'), step('queue_empty', 'B'), step('goal_late', 'A'), step('alerts_off')]; const a = types(), b = types(); nowSteps = [step('queue_empty', 'A')]; types(); nowSteps.push(step('goal_late', 'A')); const c = types();
        ok('app: warnings of what to do now, once', a.join('|') === 'idle:A\nB|goal:A' && !b.length && c.join() === 'goal:A', JSON.stringify([a, b, c])); ok('app: gives the alarm itself', external.length > 3); }
    working = true; ok('app: turn a part on and off', win.estrategaTW2.setModule('Builder', true) && on.Builder && win.estrategaTW2.setModule('Builder', false) && !on.Builder && win.estrategaTW2.setModule('Nope', true) === false);
    ok('app: no weekly report without data', win.estrategaTW2.getWeekly() === false);
    { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7); const m = d.getTime(); d.setDate(d.getDate() - 7); const l = d.getTime(); d.setDate(d.getDate() - 7);
        quiet.getWeeks = () => ({weeks: [d.getTime(), l, m], villages: [{id: 1, name: 'A', points: [1, 10, 99], troops: [0, 5, 9], farm: [100, 300, 9]}, {id: 2, name: 'B', points: [null, 40, 1], troops: [null, 1, 1], farm: [null, 50, 1]}]}); const w = win.estrategaTW2.getWeekly();
        ok('app: weekly report of the last whole week', w.farm === 350 && w.farmBefore === 100 && w.points === 50 && w.pointsBefore === 1 && w.troops === 6 && w.best === 'B' && w.bestPoints === 40 && w.late.length === 1, JSON.stringify(w)); }

    // ---- next steps
    const steps = (o = {}) => {
        const vs = (o.villages || [{}]).map((v, i) => ({getId: () => i + 1, isReady: () => !v.loading, getResources: () => ({getMaxStorage: () => 1000, getProductionRates: () => ({wood: {current: v.rate || 10}, clay: {current: 10}, iron: {current: 10}}), getComputed: () => ({wood: {currentStock: v.wood || 0}, clay: {currentStock: 0}, iron: {currentStock: 0}})})}));
        const M = load(['next_steps/src/core.js'], {'two/incomingAttacks': {init () {}, getAll: () => o.attacks || []}, 'two/villageOverview': {getVillages: () => (o.villages || [{}]).map((v, i) => ({id: i + 1, name: 'v' + (i + 1), jobs: v.jobs || [{}], complete: v.complete, missing: v.missing, goal: v.goal, next: 'farm'}))},
            'two/targetNotes': {getReady: () => o.ready || []}, 'two/attackPlanner': {getNobleVillages: () => o.nobles || []}, 'two/attackAlert': {isRunning: () => !o.alertsOff}, 'two/commandQueue': {getWaitingCommands: () => o.waiting || [], isRunning: () => !!o.commander}, 'two/builderQueue': {isRunning: () => !!o.builder}, 'two/limits': {getStatus: () => ({stopped: o.stopped || []})}},
        {modelDataService: {getSelectedCharacter: () => ({getVillages: () => vs})}});
        const mod = M.out['two/nextSteps']; mod.init(); return mod.getAll();
    };
    const keys = (o) => steps(o).map((s) => s.key).join();
    ok('now: nothing when all is fine', keys() === '');
    let r = steps({attacks: [{targetId: 1, target: 'v1', arrive: 5e12, noble: false}, {targetId: 1, target: 'v1', arrive: 6e12, noble: true}, {targetId: 2, target: 'v2', arrive: 4e12}]});
    ok('now: one line by attacked village, first to arrive on top', r.length === 2 && r[0].village === 'v2' && r[1].key === 'noble_attack' && r[1].amount === 2 && r[1].time === 5e12);
    ok('now: full and almost full warehouse', keys({villages: [{wood: 990}, {wood: 900, rate: 100}, {wood: 500}]}) === 'storage_full,storage_soon');
    ok('now: empty queue', keys({villages: [{jobs: []}, {jobs: [], complete: true}]}) === 'queue_empty');
    ok('now: queue waiting for resources', keys({builder: true, villages: [{jobs: [], missing: [{type: 'wood'}]}]}) === 'queue_waiting');
    ok('now: villages still loading are not judged', keys({villages: [{loading: true, jobs: []}]}) === '');
    ok('now: commands that will not leave', keys({waiting: [1]}) === 'commander_off' && keys({waiting: [1], commander: true}) === '');
    ok('now: order by urgency', keys({alertsOff: true, nobles: [{name: 'a', nobles: 2}], villages: [{jobs: []}], stopped: [{name: 'Farm'}]}) === 'module_stopped,queue_empty,nobles,alerts_off', keys({alertsOff: true, nobles: [{name: 'a', nobles: 2}], villages: [{jobs: []}], stopped: [{name: 'Farm'}]}));

    ok('now: late goals and targets to attack again', keys({villages: [{goal: {state: 'late', building: 'wall'}}, {goal: {state: 'ontime'}}], ready: [{name: 'a', x: 1, y: 2}]}) === 'goal_late,target_ready');

    // ---- scout reports
    const scout = (details, reports, mute) => {
        const asked = [];
        const M = load(['attack_planner/src/scout.js'], {'helper/time': {server2ClientTime: (t) => t * 1000}}, {modelDataService: {getSelectedVillage: () => ({getId: () => 1})}, setTimeout: (f) => mute ? setImmediate(f) : 0, clearTimeout () {},
            socketService: {emit: (route, d, cb) => { asked.push(route.type); if (!mute) { cb(route.type.endsWith('DETAILS') ? details : reports[d.id]); } }}});
        return M.out['two/scoutReports'].get(50).then((x) => ({x, asked}), (e) => ({e, asked}));
    };
    const units = {type: 'scouting', scouting: {defUnitsVillage: {spear: 100, sword: '20', axe: 0}, defUnitsAway: {light_cavalry: 30}}}, wall = {type: 'scouting', scouting: {defBuildings: {wall: 7, farm: 9}}}, old = {type: 'scouting', scouting: {defUnitsVillage: {spear: 999}, defBuildings: {wall: 1}}};
    r = await scout({scouting_reports: [{id: 3, time_created: 10}, {id: 1, time_created: 30}, {id: 2, time_created: 20}]}, {1: wall, 2: units, 3: old});
    ok('scout: newest troops and newest wall', JSON.stringify(r.x.units) === '{"spear":100,"sword":20}' && r.x.away === 30 && r.x.wall === 7 && r.x.wallDate === 30000 && r.x.unitsDate === 20000 && r.asked.length === 3);
    r = await scout({last_reports: [{id: 1, type: 'attack', time_created: 9}, {id: 2, type: 'scouting', time_created: 5}]}, {1: {}, 2: units}); ok('scout: only spy reports are read', r.x.units.spear === 100 && r.x.wall === undefined && r.asked.length === 2);
    r = await scout({}, {}); ok('scout: without reports', r.x === false);
    r = await scout({scouting_reports: [{id: 1, time_created: 1}]}, {1: {type: 'scouting', scouting: {}}}); ok('scout: failed mission', r.x === false);
    r = await scout({scouting_reports: [{id: 1, time_created: 1}]}, {1: {type: 'scouting', scouting: {defUnitsVillage: {spear: 0}}}}); ok('scout: empty village', JSON.stringify(r.x.units) === '{}');
    r = await scout({}, {}, true); ok('scout: the game does not answer', r.e === 'error_scout');

    // ---- news
    const news = (store) => load(['whats_new/src/core.js'], {}, {}, store).out['two/whatsNew'];
    const seen = {}; let N = news(seen); ok('news: shown after the update', N.hasNews()); N.setSeen(); ok('news: only once', !news(seen).hasNews() && seen.whats_new_seen === require('../package.json').version);
    ok('news: older and newer versions', news({whats_new_seen: '2.2.9'}).hasNews() && !news({whats_new_seen: '2.10.0'}).hasNews());
    for (const l of ['en_us', 'pt_br', 'pt_pt']) { const t = JSON.parse(fs.readFileSync(path.join(src, '..', 'i18n', l, 'whats_new.json'), 'utf8')).whats_new; ok('news: texts in ' + l, N.getChanges().every((c) => c.items.every((i) => t[i]))); }
    console.log(failed ? failed + ' FAILED' : 'all ok'); process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.log('FAIL', e); process.exit(1); });
