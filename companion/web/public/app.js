"use strict";
// O código vem depois do #: nunca é enviado ao site. É a chave com que o computador e este telemóvel cifram tudo o que trocam.
const HOME = "tw2-codigo", valid = v => /^[\w-]{40,60}$/.test(v || "");
if (valid(location.hash.slice(1))) {
  localStorage.setItem(HOME, location.hash.slice(1));
  history.replaceState(null, "", location.pathname + location.search);
}
const key = localStorage.getItem(HOME), $ = id => document.getElementById(id), EVERY = 3000, OLD = 25000;
const APK = "/TW2-Companion.apk";
const inApp = /TW2App/.test(navigator.userAgent), android = /Android/.test(navigator.userAgent);
let at = 0, state = null, problem = "", busy = false;

const n = v => v.toLocaleString("pt-PT");
const two = v => String(v).padStart(2, "0");
function left(ms) {
  const s = Math.max(0, Math.round(ms / 1000)), h = Math.floor(s / 3600);
  return h >= 24 ? `${Math.floor(h / 24)} d ${h % 24} h` : `${h ? `${h}:` : ""}${h ? two(Math.floor(s % 3600 / 60)) : Math.floor(s / 60)}:${two(s % 60)}`;
}
function clock(time) {
  const d = new Date(time), t = d.toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  return d.toDateString() === new Date().toDateString() ? t : `${two(d.getDate())}/${two(d.getMonth() + 1)} ${t}`;
}
/** Os nomes vêm de outros jogadores: entram sempre como texto, nunca como HTML. */
function el(tag, attrs, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) if (k === "end") e.dataset.end = v; else e[k] = v;
  e.append(...children.filter(c => c !== null && c !== undefined && c !== false));
  return e;
}
const ICONS = {
  shield: "M12 3l7.5 2.7v5.8c0 4.6-3.1 8-7.5 9.5-4.4-1.5-7.5-4.9-7.5-9.5V5.7zM8.7 12l2.3 2.3 4.4-4.6",
  swords: "M4 4l11.5 11.5M4 4h3l10 10M4 4v3l10 10M13 18l5-5M16.5 16.5L20 20M20 4L13.5 10.5M20 4h-3l-5 5M20 4v3l-5 5M11 18l-5-5M7.5 16.5L4 20",
  home: "M3.5 20.5h17M5.5 20.5V9.5L12 4l6.5 5.5v11M10 20.5v-6h4v6",
  castle: "M4 20.5V8.5h3v2h3v-2h4v2h3v-2h3v12zM10 20.5v-4a2 2 0 0 1 4 0v4M12 8.5V3.5l4 1.5-4 1.5",
  clock: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2",
  box: "M3.5 8L12 3.5 20.5 8v8.5L12 20.5 3.5 16.5zM3.5 8L12 12.5 20.5 8M12 12.5v8",
  hammer: "M13.5 9.5L5 18l2 2 8.5-8.5M11 5.5l3-2 6.5 6.5-2 2-2-.5-4.5-4.5z",
  wheat: "M12 21V8M12 8c-2-1-2-3.5 0-5 2 1.5 2 4 0 5zM12 13c-3 .3-4.5-1.2-4.5-4 3-.3 4.5 1.2 4.5 4zM12 13c3 .3 4.5-1.2 4.5-4-3-.3-4.5 1.2-4.5 4zM12 18c-3 .3-4.5-1.2-4.5-4 3-.3 4.5 1.2 4.5 4zM12 18c3 .3 4.5-1.2 4.5-4-3-.3-4.5 1.2-4.5 4z",
  chart: "M4 20h16M7 16v-4M12 16V6M17 16v-7",
  flag: "M6 21V4M6 4.5h11l-2.5 4 2.5 4H6",
  bell: "M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15zM10 20.5h4",
  crown: "M4 18.5h16M4.5 15.5L3.5 7l5 4L12 5l3.5 6 5-4-1 8.5z",
  link: "M4 4l16 16M8.5 8.5a6 6 0 0 0-1.2 1.2M5 7a11 11 0 0 0-2 2.2M12 6c3.6 0 6.8 1.3 9 3.2M15 12.5a5 5 0 0 1 1.5 1M12 18h.01"
};
function icon(name) {
  const NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.7", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) s.setAttribute(k, v);
  p.setAttribute("d", ICONS[name]);
  s.append(p);
  return s;
}
const countdown = ms => el("b", { end: at + ms }, left(at + ms - Date.now()));
const row = (name, tone, title, sub, end) => el("div", { className: "row" }, el("span", { className: `ico ${tone}` }, icon(name)), el("div", {}, el("div", {}, ...title), sub && el("p", { className: "muted small" }, sub)), end && el("div", { className: "end" }, ...end));
const more = (total, shown) => total > shown && el("p", { className: "row muted" }, `e mais ${n(total - shown)}`);
const card = (...rows) => el("section", {}, ...rows);
const heading = (title, aside) => el("h2", {}, title, aside && el("small", {}, aside));
const message = (name, title, body) => el("section", { className: "hero" }, icon(name), el("p", { className: "big" }, title), el("p", { className: "muted" }, body));
const plural = (v, one, many) => `${n(v)} ${v === 1 ? one : many}`;
const short = v => (v >= 1e6 ? `${(v / 1e6).toLocaleString("pt-PT", { maximumFractionDigits: 1 })} M` : v >= 1e4 ? `${n(Math.round(v / 1e3))} mil` : n(v));

const coming = l => l.attacks.filter(a => at + a.time > Date.now());
const waiting = l => l.commands.filter(c => at + c.time > Date.now());
const building = v => v.jobs.filter(j => at + j.time > Date.now());
const isFull = (v, i) => v.storage > 0 && v.resources[i] >= v.storage * .95;
const RES = ["Madeira", "Argila", "Ferro"];

const GUESS = { fake: ["Parece fake", "tag calm"], real: ["Parece a sério", "tag"] };
/** Só aldeias que ainda vão a tempo: a hora é a última a que o apoio pode sair. */
function help(a) {
  const can = a.help.filter(h => at + h.time > Date.now());
  return can.length ? `Apoio a tempo: ${can.map(h => `${h.name} até às ${clock(at + h.time)}`).join("; ")}` : "";
}
const attackRow = a => row(a.noble ? "crown" : "swords", a.guess === "fake" ? "" : "bad", [a.noble ? el("span", { className: "tag" }, "Nobre") : a.guess && el("span", { className: GUESS[a.guess][1] }, GUESS[a.guess][0]), el("b", {}, a.target)], [[a.player, a.origin].filter(Boolean).join(", ") + (a.unit && !a.noble ? ` · ${a.unit}` : ""), help(a)].filter(Boolean).join("\n"), [countdown(a.time), el("p", { className: "muted small" }, clock(at + a.time))]);

function problems(l) {
  return l.villages.filter(v => v.ready).flatMap(v => {
    const full = RES.filter((_, i) => isFull(v, i));
    return [
      full.length && row("box", "bad", [el("b", {}, v.name)], `Armazém cheio: ${full.join(", ").toLowerCase()}`),
      v.food <= 0 && row("wheat", "bad", [el("b", {}, v.name)], "Sem aprovisionamento livre"),
      !building(v).length && row("hammer", "warn", [el("b", {}, v.name)], "Nada em construção")
    ].filter(Boolean);
  });
}

const KIND = { attack: ["swords", "bad"], session: ["link", "bad"], stopped: ["link", "bad"], commander: ["clock", "bad"], full: ["box", "warn"], soon: ["box", ""], idle: ["hammer", ""], goal: ["flag", "warn"], target: ["swords", ""], nobles: ["crown", ""], summary: ["chart", "ok"], weekly: ["chart", "ok"] };
const noticeRow = x => row(...(x.noble ? ["crown", "bad"] : KIND[x.kind] || ["bell", ""]), [el("b", {}, x.title)], [x.world, x.body].filter(Boolean).join("\n"), [el("p", { className: "muted small" }, clock(x.at).replace(/:\d\d$/, ""))]);

/** Ligar pede confirmação, porque a partir daí joga por ti. Desligar não. */
function moduleRow(w, m) {
  const active = m.on || m.paused;
  const b = el("button", { type: "button", className: "switch", disabled: busy || !!problem, ariaLabel: m.name, onclick: () => turn(w, m, !active) });
  b.setAttribute("role", "switch"); b.setAttribute("aria-checked", String(active));
  return el("div", { className: "row module" }, el("div", {}, el("b", {}, m.name), m.paused && !m.on && el("p", { className: "warn small" }, "À espera do horário")), b);
}
let allModules = false;

function summary(w, l) {
  const attacks = coming(l), first = attacks[0], alerts = problems(l), ready = l.villages.filter(v => v.ready);
  const total = Math.max(l.attacksTotal - (l.attacks.length - attacks.length), attacks.length);
  return [
    first ? el("section", { className: "hero war" }, icon("swords"), el("p", { className: "big" }, total === 1 ? "Um ataque a chegar" : `${n(total)} ataques a chegar`),
      el("p", { className: "count", end: at + first.time }, left(at + first.time - Date.now())), el("p", {}, first.noble && el("span", { className: "tag" }, "Nobre"), "em ", el("b", {}, first.target)), el("p", { className: "muted small" }, `às ${clock(at + first.time)}`))
      : el("section", { className: "hero" }, icon("shield"), el("p", { className: "big" }, "Tudo calmo"), el("p", { className: "muted" }, "Nenhum ataque a chegar")),
    el("div", { className: "tiles" }, ...[[short(l.farm), "Saque em 24 h"], [short(ready.reduce((s, v) => s + v.troops, 0)), "Tropas"], [`${n(ready.filter(v => building(v).length).length)} de ${n(l.villages.length)}`, "A construir"]].map(([v, t]) => el("section", {}, el("b", {}, v), el("span", {}, t)))),
    ...(alerts.length ? [heading("Precisa de atenção", n(alerts.length)), card(...alerts.slice(0, 6), more(alerts.length, 6))] : []),
    heading("A trabalhar por ti", w.running.length ? n(w.running.length) : "nada ligado"),
    card(...l.modules.filter(m => allModules || m.on || m.paused).map(m => moduleRow(w, m)),
      el("button", { type: "button", className: "quiet", onclick: () => { allModules = !allModules; render(); } }, allModules ? "Mostrar só o que está ligado" : "Ligar mais partes"),
      el("button", { id: "stop", type: "button", disabled: busy || !!problem || !(w.running.length || w.paused), onclick: stopAll }, busy ? "Um momento…" : "Parar tudo")),
    ...(state.notices.length ? [heading("Últimos avisos"), card(...state.notices.slice(0, 6).map(noticeRow))] : []),
    ...(l.logs && l.logs.length ? [heading("Registo das partes"), card(...l.logs.slice(0, 8).map(x => row("clock", "", [el("b", {}, x.module)], x.text)))] : [])
  ];
}
function attacksView(w, l) {
  const attacks = coming(l), nobles = attacks.filter(a => a.noble).length;
  if (!attacks.length) return [message("shield", "Tudo calmo", "Nenhum ataque a chegar")];
  return [heading("Ataques a chegar", nobles ? plural(nobles, "com nobre", "com nobres") : "sem nobres à vista"), card(...attacks.map(attackRow), more(l.attacksTotal, l.attacks.length))];
}
function village(v) {
  const head = el("div", { className: "head" }, el("h3", {}, v.name, " ", el("span", { className: "muted small" }, `${v.x}|${v.y}`)), el("span", { className: "muted small" }, `${n(v.points)} pontos`));
  if (!v.ready) return el("section", {}, head, el("p", { className: "muted small" }, "Ainda a carregar"));
  const jobs = building(v), full = v.full !== null && v.full > 0 && at + v.full;
  return el("section", {}, head,
    el("div", { className: "res" }, ...RES.map((name, i) => el("div", { className: `r${i}` }, el("span", {}, name), el("progress", { max: v.storage || 1, value: v.resources[i], ariaLabel: `${name} no armazém` }), el("b", { className: isFull(v, i) ? "bad" : "" }, n(v.resources[i]))))),
    el("div", { className: "facts" }, el("span", {}, "Armazém ", el("b", {}, n(v.storage))), el("span", {}, "Tropas ", el("b", {}, n(v.troops))), el("span", {}, "Aprovisionamento livre ", el("b", { className: v.food <= 0 ? "bad" : "" }, n(v.food)))),
    full && el("p", { className: `fills small${full - Date.now() < 36e5 ? " warn" : ""}` }, "O armazém enche às ", el("b", {}, clock(full).replace(/:\d\d$/, "")), " só com a produção"),
    v.goal && row("flag", { done: "ok", late: "bad" }[v.goal.state] || "", [el("b", {}, `Meta: ${v.goal.name} ${v.goal.level}`)], `${{ done: "Feita", late: "Atrasada", ontime: "A tempo" }[v.goal.state] || "Fora da sequência do Construtor"}, até ${day(at + v.goal.time)}`),
    ...(jobs.length ? jobs.map((j, i) => row("hammer", "", [el("b", {}, `${j.name} ${j.level}`)], i === jobs.length - 1 && v.next ? `A seguir: ${v.next}` : "", [countdown(j.time)])) : [row("hammer", "warn", [el("b", {}, "Nada em construção")], v.next ? `A seguir: ${v.next}` : "")]));
}
const villagesView = (w, l) => [heading("Aldeias", n(l.villages.length)), ...l.villages.map(village)];
function commandsView(w, l) {
  const commands = waiting(l);
  if (!commands.length) return [message("clock", "Nada agendado", "Os ataques que marcares no Planeador aparecem aqui")];
  return [heading("Comandos agendados", n(Math.max(l.commandsTotal, commands.length))), !l.commandsRunning && card(row("clock", "warn", [el("b", {}, "O Comandante está desligado")], "Estes comandos não vão sair")),
    card(...commands.map(c => row(c.type === "support" ? "shield" : "swords", "", [el("b", {}, c.target)], `${{ attack: "Ataque", support: "Apoio", relocate: "Transferência" }[c.type] || c.type} de ${c.origin}`, [countdown(c.time), el("p", { className: "muted small" }, `sai ${clock(at + c.time)}`)])), more(l.commandsTotal, l.commands.length))].filter(Boolean);
}

// ---- Evolução
const day = time => { const d = new Date(time); return `${two(d.getDate())}/${two(d.getMonth() + 1)}`; };
const signed = v => `${v > 0 ? "+" : ""}${n(v)}`;
const METRICS = { farm: ["Saque", "Recursos trazidos por dia"], points: ["Pontos", "Pontos ganhos por dia"], troops: ["Tropas", "Tropas por dia, em aprovisionamento"] };
let metric = "farm", picked = -1;
function svg(tag, attrs, ...children) {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...children);
  return e;
}
/** O saque já é de cada dia. Pontos e tropas são totais: mostra-se a diferença para a véspera. */
const daily = l => (metric === "farm" ? l.days.map(d => ({ date: d.date, value: d.farm })) : l.days.slice(1).map((d, i) => ({ date: d.date, value: d[metric] - l.days[i][metric] })));
function chart(points) {
  const W = 340, H = 168, base = 18, top = Math.max(1, ...points.map(p => p.value)), low = Math.min(0, ...points.map(p => p.value));
  const step = W / points.length, y = v => 8 + (top - v) / (top - low) * (H - base - 8), wide = Math.min(24, step - 4);
  const s = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": METRICS[metric][1], class: "chart" }, svg("line", { x1: 0, x2: W, y1: y(0), y2: y(0) }));
  points.forEach((p, i) => {
    const x = i * step + (step - wide) / 2, h = Math.abs(y(p.value) - y(0)), r = Math.min(4, h, wide / 2), up = p.value >= 0 ? -1 : 1, edge = y(0) + up * h;
    if (h > 0) s.append(svg("path", { class: i === picked ? "bar on" : "bar", d: `M${x} ${y(0)}V${edge - up * r}Q${x} ${edge} ${x + r} ${edge}H${x + wide - r}Q${x + wide} ${edge} ${x + wide} ${edge - up * r}V${y(0)}Z` }));
    if (i === 0 || i === points.length - 1 || i === picked) s.append(Object.assign(svg("text", { x: Math.min(W - 16, Math.max(16, i * step + step / 2)), y: H - 2, "text-anchor": "middle" }), { textContent: p.date.slice(0, 5) }));
    const hit = svg("rect", { x: i * step, y: 0, width: step, height: H, class: "hit" });
    hit.addEventListener("click", () => { picked = i; render(); });
    s.append(hit);
  });
  return s;
}
function table(head, rows) {
  return el("table", {}, el("thead", {}, el("tr", {}, ...head.map(h => el("th", {}, h)))), el("tbody", {}, ...rows.map(r => el("tr", {}, ...r.map((c, i) => el(i ? "td" : "th", {}, c))))));
}
function evolutionView(w, l) {
  const points = daily(l), choose = el("div", { className: "segments" }, ...Object.entries(METRICS).map(([id, [name]]) => {
    const b = el("button", { type: "button", onclick: () => { metric = id; picked = -1; render(); } }, name);
    b.setAttribute("aria-pressed", String(id === metric));
    return b;
  }));
  if (!points.length) return [choose, message("chart", "Ainda sem histórico", "A Estratega TW2 guarda um valor por dia. Amanhã já há o que mostrar.")];
  if (picked >= points.length) picked = -1;
  const p = points[picked < 0 ? points.length - 1 : picked], show = v => (metric === "farm" ? n(v) : signed(v));
  const growth = l.growth.map(g => ({ name: g.name, values: g[metric] })).sort((a, b) => (b.values.at(-1) || 0) - (a.values.at(-1) || 0));
  const open = document.querySelector("#numbers")?.open;
  return [choose, el("section", {}, el("p", { className: "muted small" }, METRICS[metric][1]), el("p", { className: "figure" }, show(p.value), el("span", {}, picked < 0 ? `hoje, ${p.date.slice(0, 5)}` : p.date.slice(0, 5))), chart(points),
    el("details", { id: "numbers", open: !!open }, el("summary", {}, "Ver os números"), table(["Dia", METRICS[metric][0]], points.slice().reverse().map(x => [x.date.slice(0, 5), show(x.value)])))),
  heading("Por semana e aldeia"), el("section", { className: "scroll" }, table(["Aldeia", ...l.weeks.map((x, i) => (i === l.weeks.length - 1 ? "Esta" : x))], growth.map(g => [g.name, ...g.values.map(v => (v === null ? "—" : metric === "farm" ? short(v) : signed(v)))])))];
}

const TABS = [["resumo", "home", "Resumo", summary], ["ataques", "swords", "Ataques", attacksView], ["aldeias", "castle", "Aldeias", villagesView], ["comandos", "clock", "Agenda", commandsView], ["evolucao", "chart", "Evolução", evolutionView]];
/** No navegador do Android: descarregar a app e, depois de instalada, abri-la já com o código. */
function install() {
  return el("section", { className: "install" }, el("b", {}, "Instala a app"), el("p", { className: "muted small" }, "1. Descarrega e abre o ficheiro. Se o Android perguntar, permite instalar. 2. Volta aqui e carrega em Abrir na app."),
    el("div", {}, el("a", { href: APK, download: "TW2-Companion.apk" }, "Descarregar"), el("a", { href: `intent://abrir#${key}#Intent;scheme=tw2companion;package=app.tw2companion;end` }, "Abrir na app")),
    el("button", { type: "button", className: "quiet", onclick: () => { localStorage.setItem("tw2-sem-app", "1"); render(); } }, "Prefiro usar no navegador"));
}
let tab = "resumo", chosen = 0, drawn = "";

function render() {
  const worlds = state ? state.worlds : [], w = worlds[chosen] || worlds[0], l = w && w.live;
  let view;
  if (!key || problem === "codigo") view = [message("link", key ? "Este código já não serve" : "Falta o código", "No computador, abre o TW2 Companion, carrega no telemóvel no topo e lê o código outra vez.")];
  else if (!state) view = problem && problem !== "espera" ? [message("link", "Não chego ao computador", "Confirma que está ligado e com o TW2 Companion aberto, e que o telemóvel tem internet.")] : [];
  else if (!w) view = [message("castle", "Nenhum mundo aberto", "O jogo está na página inicial, a carregar, ou a sessão caiu. Vê no computador.")];
  else view = [w.offline > 20 && card(row("link", "bad", [el("b", { className: "bad" }, "O jogo está sem ligação")], `Há ${left(w.offline * 1000)}. A aplicação tenta voltar sozinha.`)),
    ...(l ? TABS.find(t => t[0] === tab)[3](w, l) : [message("clock", "O jogo não está a responder", "Pode estar a carregar. Volto a tentar.")])].filter(Boolean);
  if (android && !inApp && key && problem !== "codigo" && !localStorage.getItem("tw2-sem-app")) view.unshift(install());
  $("main").replaceChildren(...view);
  // Só anima ao mudar de separador, e não de cada vez que chegam dados.
  if (drawn !== `${tab}${chosen}`) { drawn = `${tab}${chosen}`; $("main").classList.remove("enter"); void $("main").offsetWidth; $("main").classList.add("enter"); scrollTo(0, 0); }
  // Um menu aberto não pode ser trocado a meio da escolha.
  if (document.activeElement?.id !== "world") $("title").replaceChildren(worlds.length > 1 ? el("select", { id: "world", ariaLabel: "Mundo", onchange: e => { chosen = Number(e.target.value); e.target.blur(); render(); } }, ...worlds.map((x, i) => el("option", { value: i, selected: x === w }, x.world))) : el("h1", {}, w ? w.world : "TW2 Companion"));
  const count = l ? Math.max(l.attacksTotal, coming(l).length) : 0;
  $("tabs").replaceChildren(...(l ? TABS.map(([id, ico, name]) => {
    const b = el("button", { type: "button", onclick: () => { tab = id; render(); } }, icon(ico), name, id === "ataques" && coming(l).length > 0 && el("i", {}, count > 99 ? "99+" : n(count)));
    if (id === tab) b.setAttribute("aria-current", "page");
    return b;
  }) : []));
  tick();
}
function tick() {
  const now = Date.now();
  for (const e of document.querySelectorAll("[data-end]")) e.textContent = left(e.dataset.end - now);
  document.body.classList.toggle("old", !!problem && !!state);
  $("when").className = problem === "espera" ? "" : problem || !key ? "bad" : at ? "ok" : "";
  $("when").textContent = !key || problem === "codigo" ? "Sem acesso" : problem === "espera" ? "A ligar ao PC…" : problem ? `Sem ligação${at ? ` desde ${clock(at)}` : ""}` : at ? "Em direto" : "A ligar…";
}

// ---- Mensagens cifradas
const bytes = t => new TextEncoder().encode(t);
const secrets = key && (async () => {
  const base = await crypto.subtle.importKey("raw", bytes(key), "HKDF", false, ["deriveBits", "deriveKey"]);
  const by = info => ({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(), info: bytes(info) });
  const room = new Uint8Array(await crypto.subtle.deriveBits(by("sala"), base, 128));
  return { room: [...room].map(b => b.toString(16).padStart(2, "0")).join(""), aes: await crypto.subtle.deriveKey(by("cifra"), base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]) };
})();
async function seal(message) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: bytes("tel") }, (await secrets).aes, bytes(JSON.stringify(message))));
  return btoa(String.fromCharCode(...iv, ...sealed));
}
async function unseal(text) {
  const all = Uint8Array.from(atob(text), c => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: all.slice(0, 12), additionalData: bytes("pc") }, (await secrets).aes, all.slice(12))));
}

let last = 0, opened = Date.now(), results = [];
/** Uma ida à caixa de correio: deixa a ordem, se houver, e traz o que o computador lá pôs. */
async function visit(order) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 12000);
  try {
    const r = await fetch("/api/caixa", { method: "POST", signal: stop.signal, headers: { "content-type": "application/json" }, body: JSON.stringify({ sala: (await secrets).room, de: "tel", texto: order && await seal(order) }) });
    if (!r.ok) throw new Error(String(r.status));
    const { outro } = await r.json();
    if (outro?.texto) {
      const m = await unseal(outro.texto);
      // A caixa pode devolver por instantes uma mensagem mais antiga.
      if (m.n >= last) {
        last = m.n;
        if (m.fim) { state = null; problem = "codigo"; return; }
        state = m.estado; results = m.feito; at = Date.now() - outro.idade;
      }
    }
    // O computador só manda dados seguidos quando sabe que alguém está a ver.
    problem = at && Date.now() - at < OLD ? "" : Date.now() - opened < OLD ? "espera" : "pc";
  } catch { problem = "rede"; } finally { clearTimeout(timer); }
}
/** Repete a ordem até o computador responder. Ele só cumpre cada uma uma vez. */
async function send(tipo, pedido) {
  const order = { id: crypto.randomUUID(), ref: last, tipo, pedido }, end = Date.now() + 30000;
  while (Date.now() < end) {
    await visit(order);
    const answer = results.find(x => x.id === order.id);
    if (answer) return answer.ok;
    if (problem === "codigo") return false;
    await new Promise(r => setTimeout(r, 1200));
  }
  return false;
}
let timer;
async function loop() {
  clearTimeout(timer);
  if (!key || document.hidden) return;
  if (!busy) { await visit(); if (!busy) render(); }
  clearTimeout(timer);
  timer = setTimeout(loop, EVERY);
}
async function turn(w, m, on) {
  if (on && !confirm(`Ligar ${m.name}? A partir daí, joga por ti em ${w.world}.`)) return;
  busy = true; render();
  const ok = await send("ligar", { id: w.id, label: m.label, on });
  busy = false; render();
  if (!ok) alert("Não consegui confirmar. Vê no computador.");
}
async function stopAll() {
  if (!confirm("Parar tudo o que a Estratega TW2 está a fazer?")) return;
  busy = true; render();
  const ok = await send("parar");
  busy = false; render();
  if (!ok) alert("Não consegui confirmar que parou. Vê no computador.");
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) opened = Date.now(); void loop(); });
addEventListener("hashchange", () => location.reload());
setInterval(tick, 1000);
render();
loop();
