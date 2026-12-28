/* Simulator, battle reports, comparison and analysis: node test/reports.js */
const fs = require('fs');
const path = require('path');
const src = path.join(__dirname, '..', 'src');
let failed = 0;
const ok = (name, pass, info) => { failed += !pass; console.log((pass ? 'ok    ' : 'FAIL  ') + name + '  ' + (info === undefined ? '' : info)); };

function load (answers = {}, store = {}) {
    const out = {}, asked = [];
    const deps = {'helper/time': {server2ClientTime: (t) => t * 1000}, Lockr: {get: (k, d) => k in store ? JSON.parse(store[k]) : d, set: (k, v) => { store[k] = JSON.stringify(v); }}};
    const g = {modelDataService: {getSelectedCharacter: () => ({getWorldId: () => 'pt1'})}, routeProvider: {REPORT_GET: 'get', REPORT_GET_LIST_REVERSE: 'list'},
        socketService: {emit: (route, data, cb) => { asked.push([route, data]); const a = answers[route] && answers[route](data); if (a) { setImmediate(() => cb(a)); } }},
        setTimeout: (f) => answers.mute ? setImmediate(() => setImmediate(f)) : 0, clearTimeout () {}};
    const names = Object.keys(g);
    ['battle.js', 'modules/attack_planner/src/reports.js', 'modules/attack_planner/src/analysis.js'].forEach((f) => new Function('define', ...names, fs.readFileSync(path.join(src, f), 'utf8'))((id, needs, fn) => { out[id] = fn(...needs.map((n) => out[n] || deps[n])); }, ...names.map((n) => g[n])));
    return {battle: out['two/battle'], reports: out['two/battleReports'], analysis: out['two/battleAnalysis'], asked, store};
}
const answer = (more = {}) => ({id: 1, type: 'ReportAttack', ReportAttack: {attUnits: {spear: 30, axe: 0}, attLosses: {spear: 1}, defUnits: {spear: 0}, defLosses: {}, attVillageName: 'A', attVillageX: 1, attVillageY: 2, defVillageName: 'B', defVillageX: 3, defVillageY: 4, attWon: true, luck: 0.87, morale: 1, attFaith: 1, defFaith: 0.5, leader: 1, night: false, officers: {leader: false}, wallBonus: 0.05, wallBefore: null, wallAfter: null, attModifier: 0.87, defModifier: 0.5, ...more}});

async function main () {
    const {battle, reports: R, analysis: N} = load();

    // barbarian villages with wall 1, seen in the game: 30 spears, 1 lost.
    const errors = [0.87, 0.85, 1.01, 0.96, 0.91, 0.91, 0.89].map((luck) => R.compare(R.parse(answer({luck, attModifier: luck}), 5)));
    ok('real reports: right winner and losses', errors.every((c) => c.right && c.error <= 3.4), errors.map((c) => c.calculated.attackerLoss + '/' + c.real.attackerLoss).join(' '));
    let p = R.parse(answer({morale: 0.8, luck: 1.05, attFaith: 1.1, officers: {leader: true}, attModifier: 1.1 * 0.8 * 1.05 + 0.1 + 0.06, night: 2, wallBefore: 7, wallAfter: 3}), 5);
    ok('bonuses of the report', JSON.stringify(p.options) === JSON.stringify({luck: 5, morale: 80, faithAttack: 110, faithDefense: 50, grandmaster: true, tribe: 6, night: true, wall: 7}), JSON.stringify(p.options));
    ok('no tribe bonus by mistake', R.parse(answer(), 5).options.tribe === 0 && !R.parse(answer(), 5).options.night && R.parse(answer(), 5).options.wall === 1);
    p = R.parse(answer({defUnits: null, defLosses: null, attWon: false, attLosses: {spear: 30}}), 5);
    ok('hidden defense is not compared', p.hidden && R.compare(p) === false);
    ok('a scouting report is not a battle', R.parse({type: 'ReportScouting', ReportScouting: {}}, 5) === false && R.parse({}, 5) === false);

    // finds the weapon that explains the battle.
    const A = {axe: 3000, light_cavalry: 500, knight: 1}, D = {spear: 2000, sword: 2000}, real = battle.simulate(A, D, {wall: 5, attackWeapon: 'axe', attackWeaponLevel: 3});
    const minus = (x, y) => Object.fromEntries(Object.keys(x).map((k) => [k, x[k] - y[k]]));
    const c = R.compare(R.parse(answer({attUnits: A, attLosses: minus(A, real.attacker), defUnits: D, defLosses: minus(D, real.defender), attWon: real.win, luck: 1, attModifier: 1, defFaith: 1, wallBefore: 5}), 5));
    ok('guesses the weapon of the paladin', c.guessed && c.calculated.attackWeapon === 'axe' && c.calculated.attackWeaponLevel === 3 && c.error === 0, JSON.stringify(c.calculated));

    const list = Array.from({length: 130}, (_, i) => ({id: i + 1, time_created: 1000 - i, type: i === 3 ? 'defense' : 'attack', result: i % 40 === 7 ? 2 : 1}));
    const game = {list: (d) => ({reports: list.slice(d.offset, d.offset + d.count)}), get: (d) => ({...answer(), id: undefined, type: 'ReportAttack'})};
    let M = load(game), added = await M.reports.load();
    ok('only reads battles with losses or defenses', added === 5 && M.asked.filter((a) => a[0] === 'get').map((a) => a[1].id).join() === '4,8,48,88,128', added);
    ok('second time nothing is read again', await M.reports.load() === 0 && M.asked.filter((a) => a[0] === 'get').length === 5 && M.reports.getSaved().length === 5);
    const acc = M.reports.getAccuracy(M.reports.getSaved());
    ok('accuracy', acc.total === 5 && acc.right === 5 && acc.error < 1, JSON.stringify(acc));
    ok('no battles, no accuracy', M.reports.getAccuracy([]) === false);
    let n = 0; M = load({list: game.list, get: (d) => ++n < 3 && game.get(d), mute: true});
    const e = await M.reports.load().catch((x) => x);
    ok('keeps what was read when the game stops answering', e === 'error_reports' && M.reports.getSaved().length === 2, e);
    ok('never sends anything besides reading', load(game).asked.every((a) => ['get', 'list'].includes(a[0])));

    const input = {attacks: [{axe: 3000, ram: 100}, {light_cavalry: 800}], units: {spear: 2500, sword: 1500}, options: {luck: 0, morale: 90, faithAttack: 100, faithDefense: 100, tribe: 0, grandmaster: false, night: true, wall: 10}};
    const luck = N.get('luck', input), wall = N.get('wall', input), rams = N.get('rams', input), min = N.get('min', input), help = N.get('help', input);
    ok('luck: more luck never hurts', luck.length === 7 && luck.every((r, i) => !i || r.win >= luck[i - 1].win) && luck[3].current);
    ok('wall: more wall never helps', wall.every((r, i) => !i || r.win <= wall[i - 1].win) && wall.filter((r) => r.current).length === 1);
    ok('rams: one best and the current one', rams.filter((r) => r.best).length === 1 && rams.find((r) => r.current).value === 100 && N.get('rams', {...input, options: {...input.options, wall: 0}}).length === 0, rams.map((r) => r.value + ':' + r.attackerFood + (r.best ? '*' : '')).join(' '));
    const scaled = (f) => battle.simulateAll(input.attacks.map((a) => Object.fromEntries(Object.entries(a).map(([k, v]) => [k, Math.round(v * f)]))), input.units, {...input.options, luck: 0}).win;
    ok('minimum really is the limit', scaled(min[1].attack) && !scaled(min[1].attack - 0.03) && min[0].attack >= min[2].attack, JSON.stringify(min[1]));
    ok('help: sorted, with the current one on top', help[0].key === 'now' && help.length === 9, help.map((r) => r.key).join());
    const once = battle.simulateAll(input.attacks, input.units, input.options);
    ok('losses by unit match the total', battle.getFood(once.attackerLost) === once.attackerFood && battle.getFood(once.defenderLost) === once.defenderFood && once.steps.length === 2);
    const t = Date.now(); N.SECTIONS.forEach((s) => N.get(s, input)); ok('fast enough', Date.now() - t < 400, Date.now() - t + ' ms');
    process.exit(failed ? 1 : 0);
}
main();
