/* Runs the real modules against a simulated game: node test/modules.js [src folder] */
const fs = require('fs');
const path = require('path');
const root = path.resolve(process.argv[2] || path.join(__dirname, '..', 'src'));
const HOUR = 36e5;
const copy = (x) => JSON.parse(JSON.stringify(x));
const noop = () => {};
Number.prototype.between = function (a, b) { return this >= a && this <= b; };
Number.prototype.bound = function (a, b) { return Math.max(a, Math.min(b, this)); };

function load (file, deps, globals) {
    const out = {};
    globals = {hasOwn: Object.prototype.hasOwnProperty, noop, ...globals};
    const names = Object.keys(globals);
    const define = (id, needs, fn) => { out[id] = fn(...needs.map((n) => { if (n in out) { return out[n]; } if (!(n in deps)) { throw Error('dep ' + n); } return deps[n]; })); };
    new Function('define', ...names, fs.readFileSync(path.join(root, file), 'utf8'))(define, ...names.map((n) => globals[n]));
    return out;
}

function clock () {
    const c = {now: 1e12, seq: 0, timers: []};
    c.at = (t, f, every) => { c.timers.push({id: ++c.seq, t, f, every}); return c.seq; };
    c.clear = (id) => { c.timers = c.timers.filter((t) => t.id !== id); };
    c.globals = {setTimeout: (f, ms = 0) => c.at(c.now + (ms > 0 ? ms : 0), f), setInterval: (f, ms) => c.at(c.now + ms, f, ms), clearTimeout: c.clear, clearInterval: c.clear, Date: {now: () => c.now}};
    c.run = async (ms) => {
        const end = c.now + ms;
        for (;;) {
            await new Promise((r) => setImmediate(r));
            let n = null; for (const t of c.timers) { if (!n || t.t < n.t) { n = t; } }
            if (!n || n.t > end) { c.now = end; return; }
            c.now = Math.max(c.now, n.t);
            if (n.every) { n.t += n.every; } else { c.clear(n.id); }
            n.f();
        }
    };
    return c;
}
const rnd = (s) => () => { s = s * 16807 % 2147483647; return s / 2147483647; };
const UTILS = {each: (x, f) => { for (const k in x) { if (f(x[k], Array.isArray(x) ? +k : k) === false) { return false; } } return true; }};
const angular = {copy, extend: Object.assign, isObject: (x) => !!x && typeof x === 'object', equals: (a, b) => JSON.stringify(a) === JSON.stringify(b)};
const bus = () => { const h = {}; return {$on: (e, f) => { (h[e] = h[e] || []).push(f); }, $broadcast: (e, d) => (h[e] || []).forEach((f) => f({}, d))}; };
const EV = new Proxy({}, {get: (t, k) => String(k)});

async function farm (o) {
    const c = clock(), R = rnd(o.seed || 7), root$ = bus(), P = 1;
    const U = {spear: {load: 25, s: 1080}, lc: {load: 80, s: 480}};
    const presets = {1: {id: 1, units: {lc: 10}}, 2: {id: 2, units: {lc: 40}}, 3: {id: 3, units: {spear: 60}}};
    const barbs = o.barbs || Array.from({length: 40}, (_, i) => ({id: 100 + i, x: 500 + Math.round(R() * 24 - 12), y: 500 + Math.round(R() * 24 - 12), rate: 30 + R() * R() * 900, stock: 1500 * R(), t: c.now}));
    const homes = o.homes || [{id: 1, x: 500, y: 500}, {id: 2, x: 506, y: 503}];
    const all = [...homes.map((h) => ({...h, character_id: P, points: 1000})), ...barbs.map((b) => ({id: b.id, x: b.x, y: b.y, character_id: null, points: 300}))];
    let trapped = 0, times = [], most = 0, linked = false, haul = 0, sent = 0, late = 0; const cmds = [], hit = {};
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const speed = (p) => Math.max(...Object.keys(p.units).map((k) => U[k].s)) / 2;
    const vs = {}; homes.forEach((h) => { const units = {spear: {in_town: h.spear === undefined ? 600 : h.spear}, lc: {in_town: h.lc === undefined ? 300 : h.lc}}; vs[h.id] = {units, getId: () => h.id, getPosition: () => h, readyState: {own: true}, getUnitInfo: () => ({getUnits: () => units}), getCommandListModel: () => ({getOutgoingCommands: () => cmds.filter((x) => x.home === h.id)}), getResources: () => ({getComputed: () => ({wood: {currentStock: o.stock || 1}, clay: {currentStock: o.stock || 1}, iron: {currentStock: o.stock || 1}}), getMaxStorage: () => o.stock ? 1000 : 9e9})}; });
    const S = {presets: [1, 2, 3], group_ignore: o.ignore ? 5 : false, group_include: [], group_only: [], attack_interval: 2000, farmer_cycle_interval: 3e5, multiple_attacks_interval: 3e5, preserve_command_slots: 5, ignore_on_loss: true, avoid_loss: o.avoid === undefined ? 24 : o.avoid, ignore_full_storage: true, storage_limit: 90, min_distance: 0, max_distance: 15, min_points: 0, max_points: 3600, max_travel_time: o.maxTravel || 54e5, logs_limit: o.logs || 500, target_limit: 25};
    const names = fs.readFileSync(path.join(root, 'modules/farm_overflow/src/settings.js'), 'utf8');
    const SET = {}; for (const m of names.matchAll(/([A-Z_]+): '([a-z_]+)'/g)) { SET[m[1]] = SET[m[1]] || m[2]; }
    const Settings = function () { this.getAll = () => Object.assign({[SET.FARMER_BEHAVIOR]: 'multi', [SET.TARGET_BEHAVIOR]: 'multi'}, copy(S)); this.onChange = noop; this.setAll = noop; this.getDefault = () => false; };
    const player = {getId: () => P, getVillage: (id) => vs[id], getVillages: () => vs};
    const socketService = {emit: (route, d, cb) => {
        if (route.type !== 'send') { return cb && cb({commands: {own: []}}); }
        const p = presets[d.army_preset_id], b = barbs.find((x) => x.id === d.target_village), h = homes.find((x) => x.id === d.start_village), trip = speed(p) * dist(h, b) * 1000, un = vs[h.id].units;
        for (const k in p.units) { un[k].in_town -= p.units[k]; }
        sent++; hit[h.id] = (hit[h.id] || 0) + 1; if (trip > S.max_travel_time) { late++; }
        const cmd = {home: h.id, target: b.id, startCharacterId: P, startVillageId: h.id, data: {direction: 'forward'}, time_completed: (c.now + trip) / 1000}; cmds.push(cmd);
        if (!o.silent || sent % o.silent) { c.at(c.now + 200, () => root$.$broadcast('COMMAND_SENT', {origin: {id: h.id}, target: {id: b.id}, direction: 'forward', type: 'attack'})); }
        c.at(c.now + trip, () => {
            const load = Object.keys(p.units).reduce((a, k) => a + U[k].load * p.units[k], 0); b.stock = Math.min(b.cap || 8000, b.stock + b.rate * (c.now - b.t) / HOUR); b.t = c.now;
            const got = b.trap ? 0 : Math.min(load, b.stock); if (b.trap) { trapped++; } if (o.mercy && c.now - 1e12 > o.mercy) { b.trap = false; } b.stock -= got; cmd.data.direction = 'backward';
            root$.$broadcast('REPORT_NEW', {type: 'attack', result: b.trap ? 3 : 1, target_village_id: b.id, haul: b.trap ? null : got >= load ? 'full' : got > 1 ? 'partial' : 'none'});
            c.at(c.now + trip, () => { haul += got; cmds.splice(cmds.indexOf(cmd), 1); for (const k in p.units) { un[k].in_town += p.units[k]; } });
        });
    }};
    const T = (x) => ({[x]: x}); const enumOf = new Proxy({}, {get: (t, k) => typeof k === 'string' ? k.toLowerCase() : undefined});
    const G = {...c.globals, angular, $rootScope: root$, eventTypeProvider: EV, routeProvider: {SEND_PRESET: {type: 'send'}, MAP_GET_VILLAGE_DETAILS: {}, ASSIGN_PRESETS: {}}, socketService, villageService: {ensureVillageDataLoaded: (id, f) => f()}, resourceService: {updateMaxStorage: noop}, injector: {get: () => ({})},
        armyService: {calculateTravelTime: speed, getTravelTimeForDistance: (p, t, d) => t * d}, villageInfoService: {getCommands: (id) => cmds.filter((x) => x.target === id && x.data.direction === 'forward')},
        modelDataService: {getSelectedCharacter: () => player, getVillages: () => vs, getGameData: () => ({getUnitsObject: () => U}), getGroupList: () => ({getGroups: () => ({}), getGroupVillageIds: (g) => g === 5 && linked ? [2] : []}), getPresetList: () => ({getPresets: () => presets, getPresetsByVillageId: () => presets})}};
    const mod = load('modules/farm_overflow/src/core.js', {
        'two/Settings': Settings, 'two/farmOverflow/types/errors': enumOf, 'two/farmOverflow/types/status': enumOf, 'two/farmOverflow/settings': SET, 'two/farmOverflow/settings/map': {}, 'two/farmOverflow/settings/updates': enumOf,
        'two/farmOverflow/types/farmerBehavior': {ALLOW_MULTIPLE_ATTACK_EACH_TARGET: 'multi'}, 'two/farmOverflow/types/targetBehavior': {TARGETS_ALLOW_MULTIPLE_FARMERS: 'multi'}, 'two/farmOverflow/types/logs': enumOf,
        'two/mapData': {load: (f) => f(all), isLoaded: () => true}, 'two/utils': UTILS, 'two/ready': (f) => f(), 'helper/math': {actualDistance: dist}, 'helper/time': {gameTime: () => c.now}, 'queues/EventQueue': {trigger: noop},
        'conf/commandTypes': {TYPES: {ATTACK: 'attack'}}, 'conf/village': {READY_STATES: {OWN_COMMANDS: 'own'}}, 'conf/resourceTypes': {WOOD: 'wood', CLAY: 'clay', IRON: 'iron'},
        'struct/MapData': {getTownAt: (x, y) => all.find((v) => v.x === x && v.y === y && v.character_id !== P) || all[0], loadTownData: noop}, 'two/limits': {canAttack: () => !o.attacks || (times = times.filter((t) => t > c.now - HOUR)).length < o.attacks, addAttack: () => { times.push(c.now); most = Math.max(most, times.filter((t) => t > c.now - HOUR).length); }}, Lockr: {get: (a, b) => b, set: noop}, 'two/debug': () => noop, ...T('x')
    }, G)['two/farmOverflow'];
    mod.init(); mod.start(); if (o.ignore) { c.at(c.now + HOUR, () => { linked = true; root$.$broadcast('GROUPS_VILLAGE_LINKED', {group_id: 5, village_id: 2});  }); }
    await c.run((o.hours || 48) * HOUR);
    return {perHour: Math.round(haul / (o.hours || 48)), sent, late, hit, mod, most, trapped};
}

function mapData () {
    const calls = []; const m = load('map-data.js', {'conf/conf': {MAP_SIZE: 300}}, {...clock().globals, angular, console: {error: noop}, $rootScope: bus(), eventTypeProvider: {}, routeProvider: {}, socketService: {emit: (r, d, cb) => { calls.push(cb); }}})['two/mapData'];
    return {m, calls};
}

function commands () {
    const c = clock(), out = [], store = {};
    const E = new Proxy({}, {get: (t, k) => typeof k === 'string' ? k.toLowerCase() : undefined, ownKeys: () => []});
    const head = fs.readFileSync(path.join(root, 'modules/command_queue/src/core.js'), 'utf8').match(/define\('[^']+', \[([\s\S]*?)\]/)[1].match(/'[^']+'/g).map((x) => x.slice(1, -1));
    const deps = {}; head.forEach((n) => { deps[n] = E; });
    Object.assign(deps, {'two/utils': {...UTILS, getTimeOffset: () => 0}, 'queues/EventQueue': {trigger: noop}, 'helper/time': {gameTime: () => c.now}, Lockr: {get: (k, d) => store[k] ? copy(store[k]) : d, set: (k, v) => { store[k] = copy(v); }}});
    const mk = () => Object.values(load('modules/command_queue/src/core.js', deps, {...c.globals, angular, window: {addEventListener: noop}, eventTypeProvider: EV, routeProvider: {SEND_CUSTOM_ARMY: {type: 'send'}}, $rootScope: bus(), socketService: {emit: (r, d, cb) => { out.push([d.start_village, c.now]); if (cb) { cb({ok: true}); } }}, modelDataService: {getVillages: () => ({1: {unitInfo: {units: {axe: {available: 9}}}}})}}))[0];
    return {c, out, store, mk};
}

(async () => {
    let bad = 0; const ok = (n, x, i = '') => { console.log((x ? 'ok    ' : 'FAIL  ') + n + '  ' + i); if (!x) { bad++; } };
    const TROOPS = {'many troops': [300, 600], 'some troops': [80, 120], 'few troops': [40, 60]};
    for (const n in TROOPS) {
        let sum = 0, sent = 0; const [lc, spear] = TROOPS[n];
        for (const seed of [7, 21, 99, 1234, 4242]) { const x = await farm({seed, homes: [{id: 1, x: 500, y: 500, lc, spear}, {id: 2, x: 506, y: 503, lc, spear}]}); sum += x.perHour; sent += x.sent; }
        console.log(`      farm, ${n}: ${Math.round(sum / 5)}/h, ${Math.round(sent / 5)} attacks`);
    }
    let r = await farm({hours: 6}); ok('max travel time is respected', r.late === 0, `${r.late} de ${r.sent} acima do limite`);
    r = await farm({hours: 6, homes: [{id: 1, x: 900, y: 900}, {id: 2, x: 500, y: 500}]}); ok('village without targets does not stop the farm', r.hit[2] > 20, JSON.stringify(r.hit));
    r = await farm({hours: 3, homes: [1, 2, 3, 4].map((i) => ({id: i, x: 498 + i, y: 500}))}); const F = r.mod.getFarmers(); ok('four farmers', F.length === 4);
    r = await farm({hours: 6, silent: 5}); ok('keeps going when the server does not answer', r.sent > 60, `${r.sent} ataques`);
    r = await farm({hours: 3, homes: [1, 2, 3, 4].map((i) => ({id: i, x: 498 + i, y: 500})), ignore: true}); ok('removing a village keeps the others', r.mod.getFarmers().map((x) => x.getId()).join() === '1,3,4', r.mod.getFarmers().map((x) => x.getId()).join());
    r = await farm({hours: 1, stock: 910}); ok('stops with the warehouse almost full', r.sent === 0, r.sent + ' ataques'); r = await farm({hours: 1, stock: 880}); ok('keeps going below the limit', r.sent > 0, r.sent + ' ataques');
    const traps = () => [{id: 100, x: 502, y: 500, rate: 900, stock: 900, t: 1e12, trap: true}, {id: 101, x: 506, y: 500, rate: 500, stock: 900, t: 1e12}];
    r = await farm({hours: 48, barbs: traps(), avoid: 0}); const reckless = r.trapped; r = await farm({hours: 48, barbs: traps(), avoid: 24}); let T1 = r.mod.getTargetStats();
    ok('villages with losses are avoided', r.trapped < reckless / 4 && T1[100].losses === r.trapped && T1[100].avoidUntil > 0 && T1[101].avoidUntil === false && T1[101].reports > 10, `${r.trapped} perdas, antes ${reckless}`);
    r.mod.allowTarget(100); ok('an avoided village can be allowed again', r.mod.getTargetStats()[100].avoidUntil === false);
    r = await farm({hours: 96, barbs: traps(), avoid: 24, mercy: 1}); T1 = r.mod.getTargetStats(); ok('after a clean attack the village is normal again', T1[100].avoidUntil === false && T1[100].hauled > 0, JSON.stringify(T1[100]));
    ok('yield per hour of a village', Math.abs(T1[101].perHour - T1[101].hauled / 96) < 3 && T1[101].perHour > 50, T1[101].perHour + '/h');
    r = await farm({hours: 5, attacks: 20}); ok('limit of attacks per hour', r.most === 20 && r.sent > 60 && r.sent <= 100, r.sent + ' em 5 h');
    r = await farm({hours: 6, logs: 30}); ok('logs keep the last ones', r.mod.getLogs().length === 30, r.mod.getLogs().length + ' de 30');
    { const {m, calls} = mapData(); let got; m.load((v) => { got = v; }); calls.splice(0).forEach((f) => f({villages: [{id: 1}, {id: 2}]})); await new Promise((x) => setImmediate(x)); m.load((v) => { got = v; }, true); calls.splice(0).forEach((f) => f({villages: [{id: 1}, {id: 2}]})); await new Promise((x) => setImmediate(x)); ok('map reload does not duplicate villages', got.length === 2, got.length + ' aldeias'); }
    { const {c, out, store, mk} = commands(); const cmd = (id, t) => ({id, sendTime: t, origin: {id: 1}, target: {id: 9}, units: {axe: 1}, officers: {}, type: 'attack'}); const key = 'queue_commands'; store[key] = [cmd('old', c.now - 10000), cmd('soon', c.now - 5), ...[1, 2, 3, 4].map((i) => cmd('n' + i, c.now + 1003))]; const at = c.now + 1003, q = mk(); q.init(); q.start(); const left = store[key].length; await c.run(3000); const late = out.filter((x) => x[1] >= at).map((x) => x[1] - at); ok('simultaneous commands leave together', out.length === 5 && Math.max(...late) <= 20, 'atraso ' + late.join(' ') + ' ms'); ok('commands inside the lateness window still leave, older ones expire', left === 5, left); }
    { const {c, out, store, mk} = commands(); const cmd = {id: 'r1', sendTime: c.now + 10, origin: {id: 1}, target: {id: 9}, units: {axe: 1}, officers: {}, type: 'attack'}; store.command_queue_commands = [cmd]; const root$ = bus(); let refuse = true; const q = Object.values(load('modules/command_queue/src/core.js', {'two/utils': {...UTILS, getTimeOffset: () => 0}, 'queues/EventQueue': {trigger: noop}, 'helper/time': {gameTime: () => c.now}, Lockr: {get: (k, d) => store[k] ? copy(store[k]) : d, set: (k, v) => { store[k] = copy(v); }}, 'two/commandQueue/types/dates': {ARRIVE: 'date_type_arrive', OUT: 'date_type_out'}, 'two/commandQueue/types/events': {COMMAND_SENT: 'command_sent', COMMAND_FAILED: 'command_failed', COMMAND_LATE: 'command_late', TIME_LIMIT: 'time_limit', COMMAND_REMOVED: 'command_removed'}, 'two/commandQueue/storageKeys': {QUEUE_COMMANDS: 'command_queue_commands', QUEUE_SENT: 'command_queue_sent', QUEUE_EXPIRED: 'command_queue_expired', LATENESS: 'command_queue_lateness'}, 'two/commandQueue/types/filters': {}, 'two/commandQueue/types/commands': {ATTACK: 'attack'}, 'two/commandQueue/errorCodes': {}, 'helper/math': {}, 'struct/MapData': {}, 'conf/buildingTypes': {}, 'conf/officerTypes': {}, 'conf/unitTypes': {}}, {...c.globals, angular, window: {addEventListener: noop}, eventTypeProvider: EV, routeProvider: {SEND_CUSTOM_ARMY: {type: 'send'}}, $rootScope: root$, socketService: {emit: (r, d, cb) => { out.push(d); if (refuse) { refuse = false; root$.$broadcast('MESSAGE_ERROR', {cause: 'send'}); } else if (cb) { cb({ok: true}); } }}, modelDataService: {getVillages: () => ({1: {unitInfo: {units: {axe: {available: 9}}}}})}}))[0]; q.init(); q.start(); await c.run(50); ok('a refused command is tried again after the server answers', out.length === 2 && q.getSentCommands().length === 1, out.length); }
    { const {c, out, store, mk} = commands(); store.lateness = 100; store.queue_commands = [{id: 'late', sendTime: c.now - 500, origin: {id: 1}, target: {id: 9}, units: {axe: 1}, officers: {}, type: 'attack'}]; const q = mk(); q.init(); q.start(); await c.run(50); ok('a command later than the tolerance does not leave', out.length === 0 && q.getExpiredCommands().length === 1); }
    process.exit(bad ? 1 : 0);
})();
