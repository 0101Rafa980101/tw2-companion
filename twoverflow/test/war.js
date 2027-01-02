/* Battle, planner, safe troops, targets, history, roles and backup in a simulated game: node test/war.js */
const fs = require('fs');
const path = require('path');
const src = path.join(__dirname, '..', 'src');
const copy = (x) => JSON.parse(JSON.stringify(x));
const EV = new Proxy({}, {get: (t, k) => String(k)});
let failed = 0;
const ok = (name, pass, info) => { failed += !pass; console.log((pass ? 'ok    ' : 'FAIL  ') + name + '  ' + (info === undefined ? '' : info)); };
const fails = async (promise) => { try { await promise; return false; } catch (e) { return e; } };
const UNIT = {SPEAR: 'spear', SWORD: 'sword', AXE: 'axe', ARCHER: 'archer', LIGHT_CAVALRY: 'light_cavalry', MOUNTED_ARCHER: 'mounted_archer', HEAVY_CAVALRY: 'heavy_cavalry', RAM: 'ram', CATAPULT: 'catapult', SNOB: 'snob', KNIGHT: 'knight'};
const SPEED = {spear: 14, sword: 18, axe: 14, archer: 14, light_cavalry: 8, mounted_archer: 8, heavy_cavalry: 9, ram: 24, catapult: 24, snob: 35, knight: 8};
const math = {actualDistance: (a, b) => { const c = a.y - b.y; let d = a.x - b.x; if (c % 2) { d += a.y % 2 ? 0.5 : -0.5; } return Math.sqrt(d * d + c * c * 0.75); }};
const travel = (a, b, units) => Math.round(math.actualDistance(a, b) * Math.max(...Object.keys(units).map((u) => SPEED[u])) * 60000);
const fromString = (s) => { const [, h, m, sec, , ms, d, mo, y] = /^(\d+):(\d+):(\d+)(:(\d+))? (\d+)\/(\d+)\/(\d+)$/.exec(s); return new Date(y, mo - 1, d, h, m, sec, ms || 0).getTime(); };

function load (files, deps, globals = {}, store = {}) {
    const out = {};
    const base = {hasOwn: Object.prototype.hasOwnProperty, noop () {}, eventTypeProvider: EV, routeProvider: EV, $rootScope: {loc: {ale: 'x'}}, $filter: () => (k) => k, setInterval: () => 0, clearInterval () {}, ...globals};
    const merge = (a, ...rest) => { rest.forEach((b) => { for (const k in b) { a[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) ? merge(a[k] && typeof a[k] === 'object' ? a[k] : {}, b[k]) : b[k]; } }); return a; };
    const angular = {merge, extend: Object.assign, copy: (x) => x === undefined ? x : copy(x), equals: (a, b) => JSON.stringify(a) === JSON.stringify(b)};
    const all = {'conf/unitTypes': UNIT, 'helper/math': math, 'helper/time': {gameTime: () => base.Date ? base.Date.now() : Date.now()}, 'two/ready': (f) => f(), 'queues/EventQueue': {trigger () {}, register () {}},
        humanInterval: (v) => /^\d+ (minute|hour|day)s?$/.test(v) ? parseInt(v, 10) * 60000 : NaN,
        Lockr: {get: (k, d) => k in store ? copy(store[k]) : d, set: (k, v) => { store[k] = copy(v); }},
        'two/utils': {each: (x, f) => { for (const k in x) { f(x[k], k); } }, notif () {}, getTravelTime: travel, getTimeOffset: () => 0, getTimeFromString: fromString, isValidDateTime: (s) => /^\d+:\d+:\d+(:\d+)? \d+\/\d+\/\d+$/.test(s.trim()), formatDate: (t) => new Date(t).toISOString().slice(0, 10)}, ...deps};
    const define = (id, needs, fn) => { if (!fn) { fn = needs; needs = []; } out[id] = fn(...needs.map((n) => { if (n in out) { return out[n]; } if (!(n in all)) { throw Error('dep ' + n); } return all[n]; })); };
    const g = {angular, ...base, require: (n) => { if (n in out) { return out[n]; } throw Error(n); }}, names = Object.keys(g);
    ['settings.js', ...files].forEach((f) => new Function('define', ...names, fs.readFileSync(path.join(src, f), 'utf8'))(define, ...names.map((n) => g[n])));
    return {out, store};
}
const units = (u, away = {}) => Object.fromEntries(Object.keys({...u, ...away}).map((k) => [k, {available: u[k] || 0, total: (u[k] || 0) + (away[k] || 0)}]));
const village = (id, x, y, u, extra = {}) => ({getId: () => id, getName: () => 'V' + id, getX: () => x, getY: () => y, isReady: () => true, getUnitInfo: () => ({getUnits: () => units(u, extra.away)}), getBuildingData: () => ({getBuildingLevels: () => ({wall: extra.wall || 0})}), ...extra});
const model = (vs, groups = {}, more = {}) => ({getSelectedCharacter: () => ({getId: () => 9, getTribeId: () => 5, getPoints: () => 1234, getWorldId: () => more.world || 'pt1', getVillage: (id) => vs[id], getVillages: () => vs}),
    getGroupList: () => ({getGroups: () => groups, getGroupVillageIds: (g) => groups[g] || []}), getPresetList: () => ({getPresets: () => ({})}),
    getGameData: () => ({getBaseData: () => ({cancel_command_duration: 600}), getUnitsObject: () => ({axe: {food: 1}, light_cavalry: {food: 4}})})});

async function main () {
    // ---- battle
    const B = load(['battle.js'], {}).out['two/battle'];
    ok('nobody at home: the attacker wins without losses', B.simulateAll([{axe: 100}], {}, {wall: 0}).attackerLoss === 0);
    const alone = B.simulateAll([{axe: 3000, ram: 200}], {spear: 6000}, {wall: 15}), twice = B.simulateAll([{axe: 3000, ram: 200}, {axe: 3000}], {spear: 3000}, {wall: 15});
    ok('strong wall holds, two waves clear', !alone.win && twice.win, JSON.stringify([alone, twice]));
    const nearby = (left, sent, real) => Object.keys(real).every((k) => Math.abs(sent[k] - left[k] - real[k]) <= Math.max(2, real[k] * 0.03));
    const real = [
        [{axe: 5479, light_cavalry: 1919, mounted_archer: 1620, ram: 300, knight: 1}, {spear: 3000, sword: 3000, archer: 1327}, {wall: 20, luck: -7, morale: 63, faithAttack: 110, tribe: 4, grandmaster: true, attackWeapon: 'light_cavalry', attackWeaponLevel: 2}, {axe: 2929, light_cavalry: 579, mounted_archer: 781, ram: 161}, 7],
        [{axe: 13469, light_cavalry: 1645, mounted_archer: 1021, knight: 1}, {spear: 2000, sword: 2000, axe: 4300, archer: 2000, light_cavalry: 45, mounted_archer: 1, ram: 300, catapult: 10, knight: 1}, {wall: 20, luck: 13, morale: 62, faithAttack: 110, tribe: 4, grandmaster: true, attackWeapon: 'axe', attackWeaponLevel: 2}, {axe: 3131, light_cavalry: 654, mounted_archer: 654}, 20]
    ];
    real.forEach(([a, d, o, losses, wall], i) => { const r = B.simulate(a, d, o); ok('real battle ' + (i + 1), r.win && r.wall === wall && nearby(r.attacker, a, losses), JSON.stringify([r.attacker, r.wall])); });
    const third = B.simulate({axe: 2550, light_cavalry: 1124, mounted_archer: 200, ram: 224}, {axe: 37, heavy_cavalry: 4300}, {luck: 11, wall: 8}); ok('real battle 3', !third.win && third.wall === 2 && nearby(third.defender, {axe: 37, heavy_cavalry: 4300}, {axe: 9, heavy_cavalry: 1047}));
    ok('weapon needs the paladin', JSON.stringify(B.simulate({axe: 3000}, {spear: 3000}, {attackWeapon: 'axe', attackWeaponLevel: 3})) === JSON.stringify(B.simulate({axe: 3000}, {spear: 3000}, {})));
    const hold = B.getResistance({spear: 2000, sword: 2000}, {wall: 10});
    ok('resistance is the exact limit', !B.simulate({axe: hold - Math.floor(hold * 0.015) * 5, ram: Math.floor(hold * 0.015)}, {spear: 2000, sword: 2000}, {wall: 10}).win, hold);
    ok('noble odds', JSON.stringify(B.getNobleOdds(100, 6).map((x) => Math.round(x * 100))) === '[0,0,1,84,100,100]');

    // ---- planner
    const own = {1: village(1, 500, 500, {axe: 4000, ram: 200, spear: 50, snob: 4}), 2: village(2, 510, 500, {light_cavalry: 900}, {away: {axe: 500}}), 3: village(3, 505, 505, {spear: 10})};
    const towns = [[520, 500, 3, 4], [530, 500, 3, 4], [523, 500, 3, 4], [540, 500, 8, 4], [521, 500, 9, 4], [560, 500, null, null]].map(([x, y, c, t]) => ({id: x === 520 ? 77 : x * 1000 + y, x, y, character_id: c, tribe_id: t, name: 'T' + x}));
    const town = (x, y) => x === 510 && y === 500 ? {id: 2, x, y, character_id: 9} : towns.find((v) => v.x === x && v.y === y) || null;
    const planner = (stored, reject, vs = own, waiting = []) => {
        const added = [], removed = [];
        const M = load(['battle.js', 'modules/attack_planner/src/strategies.js', 'modules/attack_planner/src/settings.js', 'modules/attack_planner/src/core.js'], {
            'struct/MapData': {loadTownDataAsync: (x, y, w, h, cb) => cb(town(x, y))}, 'two/mapData': {load: (f) => f(towns)}, 'two/commandQueue/types/dates': {ARRIVE: 'arrive'}, 'two/commandQueue/types/events': {COMMAND_REMOVED: 'removed'},
            'two/commandQueue': {getWaitingCommands: () => waiting, addCommand: async (...a) => { if (reject && added.length === reject) { throw 'x'; } added.push(a); return a; }, removeCommand: (c) => removed.push(c)}
        }, {modelDataService: model(vs, {g: [2]})}, {attack_planner_settings: stored || {}});
        const mod = M.out['two/attackPlanner']; mod.init(); return {mod, added, removed};
    };
    const vs = own;
    let L = planner(), arrive = Math.ceil(Date.now() / 1000) * 1000 + 20 * 3600000, date = L.mod.formatTime(arrive);
    let rows = await L.mod.getPlan({coords: '(520|500)', date, type: 'attack', units: L.mod.OFFENSIVE_UNITS});
    ok('planner: each one leaves in time to arrive together', rows.length === 2 && rows.every((r) => r.send + travel(r.origin, r.target, r.units) === arrive) && rows[0].origin.id === 1, rows.map((r) => r.sendDate).join(' '));
    ok('planner: sends the date with the format of the Commander', fromString(rows[0].sendDate) === rows[0].send);
    ok('planner: what is outside is not used', !rows[1].units.axe && (await planner({count_away: true}).mod.getPlan({coords: '520|500', date, type: 'attack', units: ['axe']})).find((r) => r.origin.id === 2).units.axe === 500);
    ok('planner: only the group', (await planner({group: 'g'}).mod.getPlan({coords: '520|500', date, type: 'attack', units: L.mod.OFFENSIVE_UNITS})).length === 1);
    ok('planner: site calculator gives the same travel', travel({x: 500, y: 500}, {x: 520, y: 500}, {ram: 1}) === 20 * 24 * 60000);
    const soon = await L.mod.getPlan({coords: '520|500', date: L.mod.formatTime(Date.now() + 2 * 3600000), type: 'attack', units: L.mod.OFFENSIVE_UNITS}); ok('planner: late villages are not chosen', soon.find((r) => r.origin.id === 1).late && !soon.find((r) => r.origin.id === 1).use);
    ok('planner: errors', await fails(L.mod.getPlan({coords: '1', date, units: []})) === 'error_target' && await fails(L.mod.getPlan({coords: '521|1', date, units: []})) === 'error_target' && await fails(L.mod.getPlan({coords: '520|500', date: 'x', units: []})) === 'error_date' && await fails(L.mod.getPlan({coords: '520|500', date: '10:00:00 01/01/2020', units: []})) === 'error_past');
    await L.mod.schedule(rows); ok('planner: schedules once', L.added.length === 2 && await fails(L.mod.schedule(rows)) === 'error_none' && L.added[0][2] === date && L.added[0][6] === 'attack', L.added[0][2]);
    { const attack = [{use: true, type: 'attack', kind: 'attack', units: {axe: 5000}}], home = {units: {spear: '2500', sword: '800'}, wall: '5', morale: '100'}, loss = (b) => L.mod.getBattle(attack, home, b).normal, plain = loss();
        ok('planner: bonus of the attacker', [{attackPaladin: true, attackWeapon: 'axe', attackWeaponLevel: '3'}, {grandmaster: true}, {tribe: '10'}, {faithAttack: '110'}].every((b) => loss(b).attackerLoss < plain.attackerLoss), JSON.stringify(plain));
        ok('planner: bonus of the defender', [{defensePaladin: true, defenseWeapon: 'spear', defenseWeaponLevel: '3'}, {night: true}, {faithDefense: '110'}].every((b) => loss(b).attackerLoss > plain.attackerLoss)); ok('planner: the rows stay as they are', !attack[0].units.knight && JSON.stringify(loss({})) === JSON.stringify(plain)); }
    ok('planner: battle forecast', L.mod.getBattle(rows, {units: {spear: '10'}, wall: '0', morale: '100'}).verdict === 'win' && L.mod.getBattle(rows, {units: {spear: '90000'}, wall: '20', morale: '100'}).verdict === 'lose');
    // ---- strategies
    { const OFF = L.mod.OFFENSIVE_UNITS, sum = (list, id, u) => list.filter((x) => x.origin.id === id).reduce((n, x) => n + (x.units[u] || 0), 0);
        const st = (strategy, o = {}, l = planner()) => l.mod.getStrategy({strategy, coords: '520|500', date, units: OFF, gap: '500', ...o, fake: {targets: '530|500, 523|500 530|500\n(540|500) 510|500 1|1 520|500', units: {ram: '1', axe: ''}, each: '1', train: '1', spread: '0', ...o.fake}, demolish: {building: 'wall', catapults: '50', escort: '100', waves: '4', clear: false, ...o.demolish}});
        let s = await st('fakes'); ok('fakes: one for each village, without the wrong ones', s.rows.length === 4 && s.rows.every((x) => x.kind === 'fake' && x.arrive === arrive && x.units.ram === 1 && Object.keys(x.units).length === 1 && x.send + travel(x.origin, x.target, x.units) === arrive) && s.ignored === 2, s.rows.map((x) => x.target.x).join() + ' ignored ' + s.ignored);
        s = await st('disguise', {fake: {each: '2', train: '4', units: {ram: '2', axe: '10'}}}); let real = s.rows.filter((x) => x.kind === 'real'), fk = s.rows.filter((x) => x.kind === 'fake');
        ok('disguise: no soldier goes twice', fk.length === 24 && real.length === 2 && sum(s.rows, 1, 'ram') === 200 && sum(s.rows, 1, 'axe') === 4000 && !fk.some((x) => x.target.id === 77), real.map((x) => JSON.stringify(x.units)).join());
        const one = fk.filter((x) => x.target.x === 523).map((x) => x.arrive - arrive).sort((a, b) => a - b); ok('disguise: a fake train', one.join() === '0,0,300,300,600,600,900,900', one.join());
        ok('disguise: the forecast ignores the fakes', L.mod.getBattleInput(s.rows, {units: {}, wall: 0, morale: 100}).attacks.length === 2 && L.mod.getBattle(fk, {units: {}, wall: 0, morale: 100}) === false);
        s = await st('fakes', {fake: {spread: '30', each: '5'}}); const off = s.rows.map((x) => (x.arrive - arrive) / 60000); ok('fakes: spread around the time', off.every((m) => Math.abs(m) <= 30) && new Set(off).size > 10 && s.rows.every((x) => x.arrive % 1000 === 0));
        s = await st('fakes', {}, planner({}, 0, {1: village(1, 500, 500, {ram: 1}), 2: village(2, 510, 500, {ram: 5})})); ok('fakes: shared by the villages, then who has troops', sum(s.rows, 1, 'ram') === 1 && sum(s.rows, 2, 'ram') === 3 && !s.missing);
        s = await st('fakes', {}, planner({}, 0, {1: village(1, 500, 500, {ram: 2})})); ok('fakes: says how many are missing', s.rows.length === 2 && s.missing === 3);
        const big = {1: village(1, 500, 500, {axe: 9000, light_cavalry: 100}), 2: village(2, 501, 500, {axe: 100, ram: 300}), 3: village(3, 502, 500, {light_cavalry: 3000})};
        s = await st('queue', {}, planner({}, 0, big)); const order = s.rows.slice().sort((a, b) => a.arrive - b.arrive); ok('queue: rams first, then the biggest', order.map((x) => x.origin.id).join() === '2,3,1' && order.map((x) => x.arrive - arrive).join() === '0,500,1000', order.map((x) => x.origin.id).join());
        ok('queue: the forecast follows the arrival', !!L.mod.getBattleInput(s.rows, {units: {}, wall: 0}).attacks[0].ram && s.rows[0].send <= s.rows[1].send);
        const cat = () => planner({}, 0, {1: village(1, 500, 500, {axe: 1000, catapult: 120, ram: 50}), 2: village(2, 501, 500, {axe: 90, catapult: 500}), 3: village(3, 502, 500, {axe: 100, catapult: 60})});
        let l = cat(); s = await st('demolish', {demolish: {clear: true}}, l); const de = s.rows.filter((x) => x.kind === 'demolish'), cl = s.rows.filter((x) => x.kind === 'clear');
        ok('demolish: attacks, target and what is missing', de.length === 3 && s.missing === 1 && de.every((x) => x.units.catapult === 50 && x.units.axe === 100 && x.catapultTarget === 'wall') && sum(s.rows, 1, 'catapult') === 120 && sum(s.rows, 1, 'axe') === 1000 && cl.every((x) => x.arrive === arrive - 1000) && de.map((x) => x.arrive - arrive).sort((a, b) => a - b).join() === '0,500,1000', de.length + ' ' + s.missing);
        await l.mod.schedule(s.rows); ok('demolish: the Commander gets the building', l.added.length === s.rows.length && l.added.every((a) => a[4].catapult ? a[7] === 'wall' : a[7] === undefined));
        const near = {date: L.mod.formatTime(Date.now() + 600000)};
        ok('strategies: errors', await fails(st('fakes', {fake: {targets: 'x'}})) === 'error_fake_targets' && await fails(st('fakes', {fake: {units: {}}})) === 'error_fake_units' && await fails(st('fakes', {fake: {units: {catapult: 1}}})) === 'error_fake_troops' && await fails(st('demolish')) === 'error_catapults' && await fails(st('queue', near)) === 'error_all_late' && await fails(st('queue', {units: ['snob']})) === 'error_troops' && await fails(st('fakes', {fake: {targets: Array.from({length: 41}, (_, i) => (100 + i) + '|500').join(' ')}})) === 'error_too_many' && await fails(st('fakes', {date: 'x'})) === 'error_date');
        { const w = [{origin: {id: 1}, units: {axe: 1500, ram: '*'}}, {origin: {id: 1}, units: {spear: -20}}, {origin: {id: 3}, units: {axe: 9}}], q = planner({}, 0, own, w);
            const left = (await q.mod.getPlan({coords: '520|500', date, type: 'attack', units: ['axe', 'ram', 'spear']})).find((x) => x.origin.id === 1).units; ok('planner: what is scheduled is not used again', JSON.stringify(left) === JSON.stringify({axe: 2500, spear: 20}) && (await q.mod.getStrategy({strategy: 'queue', coords: '520|500', date, units: OFF, gap: 100})).rows.find((x) => x.origin.id === 1).units.axe === 2500, JSON.stringify(left)); }
        ok('find: same player, closest first', (await L.mod.findFakeTargets('520|500', 'player', 10)).join() === '523|500,530|500' && (await L.mod.findFakeTargets('520|500', 'player', 1)).length === 1);
        ok('find: same tribe, never mine', (await L.mod.findFakeTargets('520|500', 'tribe', 10)).join() === '523|500,530|500,540|500' && await fails(L.mod.findFakeTargets('560|500', 'player')) === 'error_barbarian');
        ok('fakes: the target above is not needed', (await st('fakes', {coords: ''})).rows.length === 4); }
    const train = {coords: '520|500', date, villageId: 1, nobles: 4, escort: {axe: '100', light_cavalry: '0'}, clear: true};
    rows = await L.mod.getNobleTrain(train);
    const nobles = rows.filter((r) => r.kind === 'noble'), clear = rows.filter((r) => r.kind === 'clear');
    ok('train: clear first and nobles in order', clear.length === 2 && clear.every((r) => r.arrive === arrive - 1000) && nobles.map((r) => r.arrive - arrive).join() === '0,300,600,900');
    ok('train: never uses more than there is', clear.find((r) => r.origin.id === 1).units.axe + nobles.reduce((s, r) => s + r.units.axe, 0) === 4000 && !clear.some((r) => r.units.snob) && nobles.every((r) => r.units.snob === 1));
    ok('train: errors', await fails(L.mod.getNobleTrain({...train, nobles: 5})) === 'error_nobles' && await fails(L.mod.getNobleTrain({...train, escort: {axe: 1001}})) === 'error_escort' && await fails(L.mod.getNobleTrain({...train, date: L.mod.formatTime(Date.now() + 3600000)})) === 'error_late');
    L = planner({}, 3); rows = await L.mod.getNobleTrain(train); ok('train: all or nothing', await fails(L.mod.schedule(rows)) === 'error_schedule' && L.removed.length === 3 && !rows.some((r) => r.scheduled));

    // ---- defense suggested
    const dv = {1: village(1, 500, 500, {spear: 500}, {wall: 5}), 2: village(2, 502, 500, {spear: 3000, axe: 900}), 3: village(3, 560, 500, {sword: 9000})};
    const D = load(['battle.js', 'modules/attack_alert/src/defense.js'], {'two/attackPlanner': {withoutWaiting: (id, u) => u, getNow: () => Date.now(), schedule: (r) => Promise.resolve(r)}}, {modelDataService: model(dv)}).out['two/attackAlert/defense']({targetId: 1, arrive: Date.now() + 3600000});
    ok('defense: only who arrives in time and only defensive units', D.villages.length === 1 && D.villages[0].id === 2 && !D.villages[0].units.axe && Math.abs(D.villages[0].spare - (3600000 - 5000 - 28 * 60000)) < 1000);
    ok('defense: together holds more', D.together > D.resistance && D.resistance > 0, D.resistance + ' -> ' + D.together);

    // ---- safe troops, with a fake clock
    const safe = (arrivals, o = {}) => {
        let now = 1e12, id = 0, ticks, minHome = 0; const start = now, store = o.store || {}, commands = [], home = {axe: 500, spear: 300}, hits = [], outs = [];
        const list = {getOutgoingCommands: () => commands.filter((c) => !c.over)};
        const vs2 = {1: {...village(1, 500, 500, home), getCommandListModel: () => list, getUnitInfo: () => ({getUnits: () => units(home)})}};
        if (!o.single) { vs2[2] = {...village(2, 501, 500, {}), getCommandListModel: () => ({getOutgoingCommands: () => []})}; vs2[3] = {...village(3, 510, 500, {}), getCommandListModel: () => ({getOutgoingCommands: () => []})}; }
        const known = () => arrivals.filter((a) => start + a.at > now && start + (a.from || 0) <= now).map((a) => ({targetId: a.to || 1, arrive: start + a.at})).sort((a, b) => a.arrive - b.arrive);
        const socketService = {emit: (route, d, cb) => {
            if (route === 'SEND_CUSTOM_ARMY') { if (o.refuse) { return; } outs.push(d); for (const u in d.units) { home[u] -= d.units[u]; } const t = vs2[d.target_village]; const command = {id: ++id, type: 'support', targetVillageId: d.target_village, units: d.units, startedAt: now, end: now + travel({x: 500, y: 500}, {x: t.getX(), y: t.getY()}, d.units)}; commands.push(command); if (cb) { cb({command_id: command.id}); } }
            if (route === 'COMMAND_CANCEL') { const c = commands.find((k) => k.id === d.command_id); if (now - c.startedAt > 600000) { throw Error('too late to cancel'); } c.returning = true; c.end = now + (now - c.startedAt); }
        }};
        const boot = () => { const M = load(['modules/safe_troops/src/settings.js', 'modules/safe_troops/src/core.js'], {'two/incomingAttacks': {init () {}, load () {}, getAll: known}}, {Date: {now: () => now}, modelDataService: model(vs2, {g: [1]}), socketService, setInterval: (f) => { ticks = f; }, clearInterval: () => { ticks = null; }}, store); const mod = M.out['two/safeTroops']; mod.init(); return mod; };
        store.safe_troops_settings = {group: 'g', lead: 60, keep_defense: true, ...o.settings}; let mod = boot(); mod.start();
        const end = Math.max(...arrivals.map((a) => a.at)) + 1500000;
        for (let t = 0; t <= end; t += 500) {
            now = start + t;
            commands.forEach((c) => { if (!c.over && c.end <= now) { c.over = true; if (c.returning) { for (const u in c.units) { home[u] += c.units[u]; } } } });
            arrivals.forEach((a) => { if (a.at === t && (a.to || 1) === 1) { hits.push(home.axe); minHome = Math.max(minHome, home.axe); } });
            if (o.reload === t) { ticks = null; mod = boot(); }
            if (o.stop === t) { mod.stop(); }
            if (ticks && t % 1000 === 0) { ticks(); }
        }
        return {hits, home, outs, logs: mod.getLogs().map((l) => l.type), pending: Object.keys(store.safe_troops_trips || {}).length};
    };
    let r = safe([{at: 300000}]); ok('safe: out before the attack, home after', r.hits[0] === 0 && r.home.axe === 500 && r.outs.length === 1 && !r.outs[0].units.spear && !r.pending, r.logs.join());
    r = safe([{at: 300000}, {at: 301000}, {at: 330000}, {at: 420000}, {at: 900000}]); ok('safe: several attacks', r.hits.every((h) => h === 0) && r.home.axe === 500, r.outs.length + ' saídas');
    r = safe([{at: 300000}, {at: 364000, from: 280000}]); ok('safe: attack that appears meanwhile', r.hits.every((h) => h === 0) && r.home.axe === 500);
    let bad = 0, trips = 0; for (let i = 0; i < 300; i++) { const list = Array.from({length: 1 + i % 7}, () => ({at: 200000 + Math.floor(Math.random() * 1400) * 500})); const q = safe(list); trips += q.outs.length; bad += q.hits.some((h) => h !== 0) || q.home.axe !== 500 && !q.logs.includes('stays'); }
    ok('safe: 300 random series, nobody caught at home', bad === 0, bad + ' falhas, ' + trips + ' saídas');
    {
        // the village was conquered while the troops were outside.
        const store = {safe_troops_trips: {77: {sent: 1, arrivals: [2], commandId: 5, targetId: 1}}};
        let tick = false;
        const M = load(['modules/safe_troops/src/settings.js', 'modules/safe_troops/src/core.js'], {'two/incomingAttacks': {init () {}, load () {}, getAll: () => []}}, {modelDataService: model({1: village(1, 500, 500, {})}), socketService: {emit () {}}, setInterval: (f) => { tick = f; }, clearInterval: () => { tick = null; }}, store);
        M.out['two/safeTroops'].init();
        tick();
        ok('safe: a lost village does not keep the timer', tick === null && !Object.keys(store.safe_troops_trips).length);
    }
    {
        // angular 1.2 refuses lists of simple values with repeated items.
        const html = ['attack_planner', 'target_finder'].map((m) => fs.readFileSync(path.join(src, 'modules', m, 'assets', 'main.html'), 'utf8')).join('');
        ok('odds: repeated values can be shown', (html.match(/odd in odds track by \$index/g) || []).length === 2);
    }
    r = safe([{at: 300000}], {reload: 270000}); ok('safe: comes back after a refresh of the page', r.home.axe === 500 && r.hits[0] === 0);
    r = safe([{at: 300000}], {stop: 270000}); ok('safe: stopping still brings them back', r.home.axe === 500 && r.hits[0] === 0);
    r = safe([{at: 300000}, {at: 300000, to: 2}]); ok('safe: refuge without attacks', r.outs[0].target_village === 3);
    r = safe([{at: 300000}], {single: true}); ok('safe: without other village nothing is sent', !r.outs.length && r.logs[0] === 'no_refuge');
    r = safe([{at: 300000}], {refuse: true}); ok('safe: refused by the game', r.logs[0] === 'failed' && !r.pending);
    r = safe([{at: 300000}], {settings: {keep_defense: false}}); ok('safe: option to take the defense', r.outs[0].units.spear === 300);

    // ---- targets
    const farm = {getTargetStats: () => ({21: {production: 400, reports: 3, losses: 0}, 22: {production: 700, reports: 2, losses: 1}}), getHaulStats: () => ({total: 777})};
    const map = [{id: 21, x: 501, y: 500}, {id: 22, x: 505, y: 500}, {id: 23, x: 540, y: 500}, {id: 24, x: 502, y: 500, character_id: 9}, {id: 25, x: 503, y: 500, character_id: 8, tribe_id: 5}, {id: 26, x: 504, y: 500, character_id: 7, tribe_id: 6}];
    const finder = (stored) => { const M = load(['modules/target_finder/src/settings.js', 'modules/target_finder/src/core.js'], {'two/farmOverflow': farm, 'two/mapData': {load: (cb) => cb(map)}, 'struct/MapData': {loadTownDataAsync: (x, y, w, h, cb) => cb({...map.find((v) => v.x === x), name: 'b', points: x === 505 ? 900 : 100})}}, {modelDataService: model(vs), setTimeout () {}}, {target_finder_settings: stored || {}}).out['two/targetFinder']; M.init(); return M; };
    let list = await finder().getFarmTargets(); ok('targets: best farm first', list.map((t) => t.id).join() === '22,21');
    list = await finder().getConquerTargets(); ok('targets: only barbarians near', list.map((t) => t.id).join() === '22,21');
    list = await finder({players: true}).getConquerTargets(); ok('targets: never own villages nor the tribe', list.map((t) => t.id).sort().join() === '21,22,26');
    list = await finder({min_points: 500}).getConquerTargets(); ok('targets: minimum points', list.length === 1);

    // ---- history
    let day = Date.UTC(2027, 0, 1, 12); const hv = {1: {...village(1, 1, 1, {axe: 10}, {away: {axe: 5}}), getPoints: () => 9, getResources: () => ({getComputed: () => ({wood: {currentStock: 10.7}, clay: {currentStock: 5}, iron: {currentStock: 1}})})}};
    let snap; const H = load(['modules/history/src/core.js'], {'two/farmOverflow': farm}, {Date: class extends Date { constructor (...a) { super(...(a.length ? a : [day])); } static now () { return day; } }, modelDataService: model(hv), setInterval: (f) => { snap = f; }}).out['two/history'];
    H.init(); snap(); for (let i = 0; i < 70; i++) { day += 86400000; snap(); } const days = H.getDays();
    ok('history: one value by day, 60 days', days.length === 60 && new Set(days.map((d) => d.date)).size === 60 && days[0].resources === 16 && days[0].troops === 15 && days[0].farm === 777);

    { let at = new Date(2027, 0, 4, 12).getTime(), tick, pts = 100, loot = 0; const hvs = {1: {...hv[1], getPoints: () => pts}, 2: {...hv[1], getId: () => 2, getName: () => 'V2', getPoints: () => 50}};
        class D extends Date { constructor (...a) { super(...(a.length ? a : [at])); } static now () { return at; } }
        const old = {history_days: [{date: '01/01/2027', points: 1, troops: 1, resources: 1, farm: 1}]};
        const W = load(['modules/history/src/core.js'], {'two/farmOverflow': {getHaulStats: (h) => ({total: 1, villages: h === 13 ? {1: loot} : {}})}, 'two/utils': {formatDate: (t) => { const d = new Date(t); return [d.getDate(), d.getMonth() + 1, d.getFullYear()].map((n) => String(n).padStart(2, '0')).join('/'); }}}, {Date: D, modelDataService: model(hvs), setInterval: (f) => { tick = f; }}, old).out['two/history']; W.init();
        for (let i = 0; i < 16; i++) { pts += 10; loot = 1000; tick(); at += 86400000; } const r = W.getWeeks(4), v = r.villages[0];
        ok('history: weeks start on Monday', r.weeks.length === 3 && r.weeks.every((w) => new Date(w).getDay() === 1), r.weeks.map((w) => new Date(w).toDateString()).join());
        ok('history: farm, points and troops by week', v.farm.join() === '7000,7000,2000' && v.points.join() === '60,70,20' && v.troops.join() === '0,0,0' && r.villages[1].points.join() === '0,0,0' && r.villages[1].farm.join() === '0,0,0' && v.now[0] === 260, JSON.stringify(v));
        ok('history: limit of weeks', W.getWeeks(2).weeks.length === 2 && W.getWeeks(2).villages[0].points.join() === '70,20'); }

    // ---- roles and backup, with the real settings
    const world = (name, groups, store = {}) => {
        const M = load(['modules/village_roles/src/settings.js', 'modules/village_roles/src/core.js', 'modules/settings_backup/src/core.js'], {}, {modelDataService: model(vs, groups, {world: name})}, store), S = M.out['two/Settings'];
        const roles = M.out['two/villageRoles']; roles.init();
        const demo = new S({storageKey: 'demo', settingsMap: {n: {default: 1, inputType: 'number', min: 0, max: 50, updates: []}, g: {default: false, inputType: 'select', type: 'groups', disabledOption: true, updates: []}, t: {default: '5 minutes', inputType: 'readable_time', updates: []}, c: {default: false, inputType: 'checkbox', updates: []}, seq: {default: {A: ['x']}, updates: []}}});
        return {roles, demo, backup: M.out['two/settingsBackup'], store};
    };
    const one = world('pt1', {g: [1]}); one.demo.setAll({n: 33, g: 'g', t: '2 hours', c: true, seq: {B: ['y', 'z']}}); one.roles.setRole(1, 'attack'); one.roles.setRole(2, 'defense');
    ok('roles: builder and recruiter follow them', one.roles.getSequence(1) === 'Full Recruitment' && one.roles.getProfile(2) === 'second_' && one.roles.getSequence(3) === false);
    const text = one.backup.create();
    let two = world('pt1', {g: [1]}); let res = two.backup.restore(text); ok('backup: same world, everything', two.demo.getRaw('n') === 33 && two.demo.getRaw('g') === 'g' && two.demo.getRaw('seq').B.length === 2 && two.roles.getRole(1) === 'attack' && !res.skipped, JSON.stringify(res));
    two = world('pt2', {g: [1]}); res = two.backup.restore(text); ok('backup: other world, without groups and roles', two.demo.getRaw('n') === 33 && two.demo.getRaw('g') === false && !two.roles.getRole(1) && !res.sameWorld);
    const evil = JSON.parse(text); evil.settings.demo = {n: 999, t: 'agora', c: 'sim', seq: {B: 'x'}, nada: 1}; two = world('pt1', {}); res = two.backup.restore(JSON.stringify(evil)); ok('backup: refuses wrong values', two.demo.getRaw('n') === 50 && two.demo.getRaw('t') === '5 minutes' && two.demo.getRaw('c') === false && two.demo.getRaw('seq').A && res.skipped === 3, JSON.stringify(res));
    ok('backup: refuses other texts', ['', '{}', 'null', '[1]'].every((x) => { try { two.backup.restore(x); return false; } catch (e) { return e === 'error_text'; } }));
    console.log(failed ? failed + ' FAILED' : 'all ok'); process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.log('FAIL', e); process.exit(1); });
