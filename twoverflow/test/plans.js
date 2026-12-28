/* Fakes, plans saved, target notes, goals and balance of the battles: node test/plans.js */
const fs = require('fs');
const path = require('path');
const src = path.join(__dirname, '..', 'src');
const copy = (x) => x === undefined ? x : JSON.parse(JSON.stringify(x));
let failed = 0;
const ok = (name, pass, info) => { failed += !pass; console.log((pass ? 'ok    ' : 'FAIL  ') + name + '  ' + (info === undefined ? '' : info)); };
const fails = async (f) => { try { await f(); return false; } catch (e) { return e; } };

function load (files, deps = {}, store = {}, globals = {}) {
    const out = {};
    const all = {Lockr: {get: (k, d) => k in store ? copy(store[k]) : d, set: (k, v) => { store[k] = copy(v); }}, 'conf/unitTypes': {RAM: 'ram', CATAPULT: 'catapult'}, 'helper/time': {server2ClientTime: (t) => t * 1000}, ...deps};
    const g = {modelDataService: {getSelectedCharacter: () => ({getWorldId: () => 'pt1'}), getGameData: () => ({getBuildingDataForBuilding: () => ({max_level: 20})})}, setTimeout: () => 0, clearTimeout () {}, ...globals};
    const names = Object.keys(g);
    files.forEach((f) => new Function('define', ...names, fs.readFileSync(path.join(src, f), 'utf8'))((id, needs, fn) => { out[id] = fn(...needs.map((n) => { if (n in out) { return out[n]; } if (!(n in all)) { throw Error('dep ' + n); } return all[n]; })); }, ...names.map((n) => g[n])));
    return out;
}

async function main () {
    // ---- fakes
    const guess = load(['modules/attack_alert/src/fakes.js'])['two/attackAlert/fakes'];
    const attack = (id, origin, targetId, arrive, unit = 'ram') => ({id, origin, targetId, arrive, unit, noble: unit === 'snob'});
    const kinds = (list) => { const g = guess(list); return list.map((a) => g[a.id].kind).join(); };
    ok('fakes: one village on three targets', kinds([attack(1, 'a', 1, 5), attack(2, 'a', 2, 5), attack(3, 'a', 3, 5), attack(4, 'b', 1, 5)]) === 'fake,fake,fake,unknown');
    ok('fakes: two targets are not enough', kinds([attack(1, 'a', 1, 5), attack(2, 'a', 2, 5)]) === 'unknown,unknown');
    ok('fakes: a noble is always real', kinds([attack(1, 'a', 1, 5, 'snob'), attack(2, 'a', 2, 5), attack(3, 'a', 3, 5)]) === 'real,fake,fake');
    ok('fakes: right before a noble is real, even with many targets', kinds([attack(1, 'a', 1, 1e6), attack(2, 'a', 2, 1e6), attack(3, 'a', 3, 1e6), attack(4, 'z', 1, 1e6 + 500, 'snob')]) === 'real,fake,fake,real');
    ok('fakes: long before a noble or after it does not count', kinds([attack(1, 'a', 1, 1e6), attack(2, 'z', 1, 2e6, 'snob'), attack(3, 'b', 1, 2e6 + 1)]) === 'unknown,real,unknown' && Object.keys(guess([])).length === 0);

    // ---- plans saved
    const plans = load(['modules/attack_planner/src/templates.js'])['two/planTemplates'];
    const form = {coords: '500|500', date: 'x', type: 'attack', strategy: 'fakes', units: {ram: true}, gap: 500, nobles: 4, escort: {axe: 1}, clear: true, demolish: {waves: 4}, fake: {targets: '1|1', units: {ram: 1}, each: 2, train: 1, spread: 0, amount: 10}, rows: [1]};
    plans.save('  Fakes à tribo ', form); const other = {coords: '1|2', date: 'y', type: 'support', units: {}, fake: {targets: '9|9', units: {}}};
    ok('plans: saves everything but the target', plans.apply('Fakes à tribo', other) && other.coords === '1|2' && other.date === 'y' && other.fake.targets === '9|9' && other.strategy === 'fakes' && other.fake.each === 2 && other.units.ram);
    other.units.axe = true; other.fake.units.axe = 9; const again = {fake: {}}; plans.apply('Fakes à tribo', again); ok('plans: using one does not change it', !again.units.axe && !again.fake.units.axe);
    plans.save('Fakes à tribo', {...form, gap: 100}); ok('plans: the same name replaces', plans.getAll().length === 1 && plans.getAll()[0].form.gap === 100);
    ok('plans: name needed', await fails(() => plans.save('  ', form)) === 'error_template_name'); for (let i = 1; i < 20; i++) { plans.save('p' + i, form); }
    ok('plans: limit', await fails(() => plans.save('mais', form)) === 'error_template_limit' && !await fails(() => plans.save('p3', form))); plans.remove('p3'); ok('plans: remove', plans.getAll().length === 19 && plans.apply('p3', other) === false);

    // ---- target notes
    let seen = {units: {spear: 5}, away: 2, unitsDate: 7, wall: 0, wallDate: 8}; const store = {};
    const notes = load(['modules/target_finder/src/notes.js'], {'two/scoutReports': {get: () => seen === 'mute' ? Promise.reject('error_scout') : Promise.resolve(seen)}, 'two/attackPlanner': {parseTarget: (c) => { const m = /^(\d+)\|(\d+)$/.exec(c); if (!m) { throw 'error_target'; } return {x: +m[1], y: +m[2]}; }}, 'struct/MapData': {loadTownDataAsync: (x, y, w, h, cb) => cb(x === 9 ? null : {id: x * 1000 + y, name: 'v' + x, character_name: null, points: 10})}}, store)['two/targetNotes'];
    await notes.add('500|501'); let t = notes.getAll()[0]; ok('notes: add with what the spies saw', t.units.spear === 5 && t.wall === 0 && t.wallDate === 8 && t.away === 2 && t.player === '' && t.x === 500, JSON.stringify(t));
    ok('notes: repeated, empty and wrong', await fails(() => notes.add('500|501')) === 'error_repeated' && await fails(() => notes.add('9|9')) === 'error_target' && await fails(() => notes.add('x')) === 'error_target' && notes.getAll().length === 1);
    seen = false; await notes.update(t.id); ok('notes: without news keeps what was known', notes.getAll()[0].units.spear === 5);
    seen = 'mute'; ok('notes: the game does not answer', await fails(() => notes.update(t.id)) === 'error_scout'); await notes.add('501|501'); ok('notes: added even so', notes.getAll().length === 2 && !notes.getAll()[1].units);
    notes.setNote(t.id, 'x'.repeat(300)); notes.setAgain(t.id, 1); ok('notes: reminder still to come', notes.getAll()[0].note.length === 200 && !notes.getReady().length); store.target_notes_pt1[0].again = 5; ok('notes: reminder', notes.getReady().length === 1);
    notes.setAgain(t.id, 0); ok('notes: no reminder', !notes.getReady().length && notes.getAll()[0].again === false); notes.setAgain(t.id, NaN); notes.remove(t.id); ok('notes: remove', notes.getAll().length === 1);

    // ---- goals
    const goals = load(['modules/village_overview/src/goals.js'])['two/villageGoals'], next = new Date().getFullYear() + 1;
    goals.set(5, 'academy', '1', '31/12/' + next); const goal = goals.getAll()[5]; ok('goals: until the end of the day', new Date(goal.date).getHours() === 23 && goal.level === 1);
    ok('goals: wrong days', (await Promise.all(['31/02/' + next, '1/1/2020', 'amanhã', ''].map((d) => fails(() => goals.set(5, 'wall', 1, d))))).every((e) => e === 'error_day')); ok('goals: wrong levels', (await Promise.all(['0', '21', 'x'].map((l) => fails(() => goals.set(5, 'wall', l, '31/12/' + next))))).every((e) => e === 'error_level'));
    const state = (level, expected, date = goal.date) => goals.getStatus({...goal, date}, level, expected).state;
    ok('goals: states', [state(1, false), state(0, false), state(0, goal.date - 1), state(0, goal.date + 1), state(0, false, 5), state(2, false, 5)].join() === 'done,unknown,ontime,late,late,done'); goals.remove(5); ok('goals: remove', !Object.keys(goals.getAll()).length);

    // ---- balance
    const at = (y, m, d, h = 9) => new Date(y, m, d, h).getTime(), side = (x, units, losses) => ({name: 'n' + x, x, y: 1, units, losses});
    const report = (id, date, more) => ({id, date, attacker: side(1, {axe: 100}, {axe: 10}), defender: side(2, {spear: 50}, {spear: 50}), win: true, haul: 300, ...more});
    const saved = [report(1, at(2027, 0, 4)), report(2, at(2027, 0, 10, 23), {win: false, hidden: true, side: 'attacker', defender: side(2, {}, {})}), report(3, at(2027, 0, 11, 0), {attacker: side(7, {axe: 9}, {axe: 9}), defender: side(1, {spear: 9, heavy_cavalry: 1}, {heavy_cavalry: 1}), win: false, haul: 0}), report(4, at(2027, 0, 12), {attacker: side(8, {}, {}), defender: side(9, {}, {})})];
    const B = load(['battle.js', 'modules/attack_planner/src/reports.js'], {}, {battle_reports_pt1: saved})['two/battleReports'].getBalance(['1|1']);
    ok('balance: weeks from Monday to Sunday', B.weeks.length === 2 && B.weeks[0].battles === 1 && B.weeks[1].battles === 2, JSON.stringify(B.weeks)); ok('balance: numbers', B.weeks[1].lost === 20 && B.weeks[1].killed === 50 && B.weeks[1].haul === 600 && B.weeks[1].unknown === 1 && B.weeks[1].wins === 1 && B.weeks[0].killed === 9 && B.weeks[0].lost === 6 && B.weeks[0].wins === 1);
    ok('balance: battles of others are left out, unknown is not judged', B.battles.map((b) => b.id).join() === '3,2,1' && B.battles[0].worth && !B.battles[1].worth && B.battles[1].unknown && B.battles[0].side === 'defender');
    console.log(failed ? failed + ' FAILED' : 'all ok'); process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.log('FAIL', e); process.exit(1); });
