"use strict";
// O código vem depois do # e fica lá: assim a página guardada no ecrã inicial também o leva, e nunca segue no endereço pedido ao computador.
const key = location.hash.slice(1), $ = id => document.getElementById(id), EVERY = 5000;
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

const attackRow = a => row("swords", "bad", [a.noble && el("span", { className: "tag" }, "Nobre"), el("b", {}, a.target)], [a.player, a.origin].filter(Boolean).join(", ") + (a.unit && !a.noble ? ` · ${a.unit}` : ""), [countdown(a.time), el("p", { className: "muted small" }, clock(at + a.time))]);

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

function summary(w, l) {
  const attacks = coming(l), first = attacks[0], alerts = problems(l), ready = l.villages.filter(v => v.ready);
  const total = Math.max(l.attacksTotal - (l.attacks.length - attacks.length), attacks.length);
  return [
    first ? el("section", { className: "hero war" }, icon("swords"), el("p", { className: "big" }, total === 1 ? "Um ataque a chegar" : `${n(total)} ataques a chegar`),
      el("p", { className: "count", end: at + first.time }, left(at + first.time - Date.now())), el("p", {}, first.noble && el("span", { className: "tag" }, "Nobre"), "em ", el("b", {}, first.target)), el("p", { className: "muted small" }, `às ${clock(at + first.time)}`))
      : el("section", { className: "hero" }, icon("shield"), el("p", { className: "big" }, "Tudo calmo"), el("p", { className: "muted" }, "Nenhum ataque a chegar")),
    el("div", { className: "tiles" }, ...[[short(l.farm), "Saque em 24 h"], [short(ready.reduce((s, v) => s + v.troops, 0)), "Tropas"], [`${n(ready.filter(v => building(v).length).length)} de ${n(l.villages.length)}`, "A construir"]].map(([v, t]) => el("section", {}, el("b", {}, v), el("span", {}, t)))),
    ...(alerts.length ? [heading("Precisa de atenção", n(alerts.length)), card(...alerts.slice(0, 6), more(alerts.length, 6))] : []),
    heading("A trabalhar por ti", w.running.length ? n(w.running.length) : ""),
    card(w.running.length ? el("div", { className: "chips" }, ...w.running.map(r => el("span", {}, r))) : el("p", { className: "muted" }, "Nada ligado"),
      w.paused > 0 && el("p", { className: "warn small" }, `Em pausa pelo horário: ${n(w.paused)}`),
      el("button", { id: "stop", type: "button", disabled: busy || !!problem || !(w.running.length || w.paused), onclick: stopAll }, busy ? "A parar…" : "Parar tudo"))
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
  const jobs = building(v);
  return el("section", {}, head,
    el("div", { className: "res" }, ...RES.map((name, i) => el("div", { className: `r${i}` }, el("span", {}, name), el("progress", { max: v.storage || 1, value: v.resources[i], ariaLabel: `${name} no armazém` }), el("b", { className: isFull(v, i) ? "bad" : "" }, n(v.resources[i]))))),
    el("div", { className: "facts" }, el("span", {}, "Armazém ", el("b", {}, n(v.storage))), el("span", {}, "Tropas ", el("b", {}, n(v.troops))), el("span", {}, "Aprovisionamento livre ", el("b", { className: v.food <= 0 ? "bad" : "" }, n(v.food)))),
    ...(jobs.length ? jobs.map((j, i) => row("hammer", "", [el("b", {}, `${j.name} ${j.level}`)], i === jobs.length - 1 && v.next ? `A seguir: ${v.next}` : "", [countdown(j.time)])) : [row("hammer", "warn", [el("b", {}, "Nada em construção")], v.next ? `A seguir: ${v.next}` : "")]));
}
const villagesView = (w, l) => [heading("Aldeias", n(l.villages.length)), ...l.villages.map(village)];
function commandsView(w, l) {
  const commands = waiting(l);
  if (!commands.length) return [message("clock", "Nada agendado", "Os ataques que marcares no Planeador aparecem aqui")];
  return [heading("Comandos agendados", n(Math.max(l.commandsTotal, commands.length))), !l.commandsRunning && card(row("clock", "warn", [el("b", {}, "O Comandante está desligado")], "Estes comandos não vão sair")),
    card(...commands.map(c => row(c.type === "support" ? "shield" : "swords", "", [el("b", {}, c.target)], `${{ attack: "Ataque", support: "Apoio", relocate: "Transferência" }[c.type] || c.type} de ${c.origin}`, [countdown(c.time), el("p", { className: "muted small" }, `sai ${clock(at + c.time)}`)])), more(l.commandsTotal, l.commands.length))].filter(Boolean);
}

const TABS = [["resumo", "home", "Resumo", summary], ["ataques", "swords", "Ataques", attacksView], ["aldeias", "castle", "Aldeias", villagesView], ["comandos", "clock", "Agendados", commandsView]];
let tab = "resumo", chosen = 0, drawn = "";

function render() {
  const worlds = state ? state.worlds : [], w = worlds[chosen] || worlds[0], l = w && w.live;
  let view;
  if (!key || problem === "codigo") view = [message("link", key ? "Este código já não serve" : "Falta o código", "No computador, abre o TW2 Companion, Definições, Ver no telemóvel, e lê o código QR outra vez.")];
  else if (!state) view = problem ? [message("link", "Não chego ao computador", "Confirma que está ligado, com o TW2 Companion aberto, e que o telemóvel está no mesmo Wi-Fi.")] : [];
  else if (!w) view = [message("castle", "Nenhum mundo aberto", "O jogo está na página inicial, a carregar, ou a sessão caiu. Vê no computador.")];
  else view = [w.offline > 20 && card(row("link", "bad", [el("b", { className: "bad" }, "O jogo está sem ligação")], `Há ${left(w.offline * 1000)}. A aplicação tenta voltar sozinha.`)),
    ...(l ? TABS.find(t => t[0] === tab)[3](w, l) : [message("clock", "O jogo não está a responder", "Pode estar a carregar. Volto a tentar.")])].filter(Boolean);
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
  $("when").className = problem || !key ? "bad" : at ? "ok" : "";
  $("when").textContent = !key || problem === "codigo" ? "Sem acesso" : problem ? `Sem ligação${at ? ` desde ${clock(at)}` : ""}` : at ? "Em direto" : "A ligar…";
}
async function ask(path, method) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 12000);
  try {
    const r = await fetch(path, { method, headers: { authorization: `Bearer ${key}` }, signal: stop.signal });
    if (r.status === 401) { problem = "codigo"; state = null; return false; }
    if (!r.ok) throw new Error(String(r.status));
    state = await r.json(); at = Date.now(); problem = "";
    return true;
  } catch { problem ||= "rede"; if (problem === "codigo") problem = "rede"; return false; } finally { clearTimeout(timer); }
}
let timer;
async function loop() {
  clearTimeout(timer);
  if (!key || document.hidden) return;
  if (!busy) { await ask("/api/estado", "GET"); if (!busy) render(); }
  clearTimeout(timer);
  timer = setTimeout(loop, EVERY);
}
async function stopAll() {
  if (!confirm("Parar tudo o que a Estratega TW2 está a fazer? Para voltar a ligar, tens de ir ao computador.")) return;
  busy = true; render();
  const ok = await ask("/api/parar", "POST");
  busy = false; render();
  if (!ok) alert("Não consegui confirmar que parou. Vê no computador.");
}
document.addEventListener("visibilitychange", loop);
addEventListener("hashchange", () => location.reload());
setInterval(tick, 1000);
render();
loop();
