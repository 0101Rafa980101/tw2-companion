// Ver o jogo no telemóvel, em qualquer lado. O computador e o telemóvel deixam mensagens cifradas numa caixa de correio na internet
// (web/api/caixa.js). A chave só existe neste computador e no código QR: quem gere a caixa não consegue ler nem dar ordens.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

export const SITE = "https://tw2-companion.vercel.app";
const WATCHING = 2500, IDLE = 12_000, SEEN = 25_000, KEEP = 600_000, FRESH = 60_000;

const derive = (token: string, info: string, size: number) => Buffer.from(hkdfSync("sha256", token, "", info, size));
export const roomOf = (token: string) => derive(token, "sala", 16).toString("hex");
export function seal(token: string, from: "pc" | "tel", message: unknown): string {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", derive(token, "cifra", 32), iv);
  c.setAAD(Buffer.from(from));
  return Buffer.concat([iv, c.update(JSON.stringify(message), "utf8"), c.final(), c.getAuthTag()]).toString("base64");
}
export function open(token: string, from: "pc" | "tel", text: string): unknown {
  try {
    const all = Buffer.from(text, "base64"), d = createDecipheriv("aes-256-gcm", derive(token, "cifra", 32), all.subarray(0, 12), { authTagLength: 16 });
    d.setAAD(Buffer.from(from));
    d.setAuthTag(all.subarray(-16));
    return JSON.parse(Buffer.concat([d.update(all.subarray(12, -16)), d.final()]).toString("utf8")) as unknown;
  } catch { return null; }
}

export type PhoneStatus = { on: boolean; link: string | null; error: string | null };
type Config = {
  /** O código fica cifrado neste computador. Haver código é estar ligado. */
  load: () => string | null; save: (token: string | null) => boolean;
  /** Entrega o pedido à caixa e devolve a resposta; falha se não houver ligação. */
  post: (body: string) => Promise<unknown>;
  state: () => Promise<object>; stop: () => Promise<void>;
  /** Ligar ou desligar uma parte; falso se o pedido não fizer sentido. */
  turn: (request: unknown) => Promise<boolean>;
  now?: () => number;
};
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? v as Record<string, unknown> : {});

export function createRemote(c: Config) {
  const now = c.now ?? Date.now;
  let token: string | null = null, error: string | null = null, timer: NodeJS.Timeout | undefined;
  let seen = -Infinity, sent = -Infinity, fails = 0, count = 0, running = false, pending = false;
  const issued = new Map<number, number>();
  let done: { id: string; ok: boolean }[] = [];
  const reset = () => { seen = sent = -Infinity; fails = 0; pending = false; issued.clear(); done = []; };

  async function obey(raw: unknown): Promise<boolean> {
    const o = obj(raw), at = typeof o.ref === "number" ? issued.get(o.ref) : undefined;
    // Uma ordem só vale uma vez, e só a de quem está a ver dados de agora.
    if (typeof o.id !== "string" || !/^[\w-]{8,40}$/.test(o.id) || done.some(d => d.id === o.id) || at === undefined || now() - at > FRESH) return false;
    const entry = { id: o.id, ok: false };
    done = [...done, entry].slice(-20);
    try { if (o.tipo === "parar") { await c.stop(); entry.ok = true; } else if (o.tipo === "ligar") entry.ok = await c.turn(o.pedido); } catch (e) { console.error("Telemóvel:", e); }
    return true;
  }

  /** Uma ida à caixa. Devolve daqui a quanto tempo é a próxima. */
  async function step(): Promise<number> {
    const key = token;
    if (!key) return 0;
    const watching = now() - seen < SEEN;
    let texto: string | undefined, sending = false;
    if (watching || pending || now() - sent > KEEP) {
      // Sempre a subir, mesmo que a aplicação reabra: o telemóvel ignora as mensagens mais antigas que a última que viu.
      count = Math.max(count + 1, now());
      issued.set(count, now());
      for (const [n, at] of issued) if (now() - at > FRESH) issued.delete(n);
      texto = seal(key, "pc", { n: count, feito: done, estado: await c.state() });
      sending = true;
    }
    try {
      const other = obj(obj(await c.post(JSON.stringify({ sala: roomOf(key), de: "pc", texto }))).outro);
      if (token !== key) return 0;
      fails = 0; error = null;
      if (sending) { sent = now(); pending = false; }
      if (typeof other.idade !== "number" || other.idade > SEEN) return watching ? WATCHING : IDLE;
      seen = now() - other.idade;
      if (typeof other.texto === "string" && other.texto && await obey(open(key, "tel", other.texto))) { pending = true; return 0; }
      return watching ? WATCHING : 0;
    } catch {
      error = "Sem ligação à internet, ou o serviço não responde. Continuo a tentar";
      return Math.min(60_000, 5000 * 2 ** fails++);
    }
  }

  async function loop() {
    if (running) return;
    clearTimeout(timer);
    running = true;
    const key = token;
    let wait = IDLE;
    try { wait = await step(); } catch (e) { console.error("Telemóvel:", e); } finally { running = false; }
    if (!token) return;
    timer = setTimeout(() => void loop(), key === token ? Math.max(wait, 100) : 0);
  }
  /** Quem tinha o código antigo fica a saber que já não serve. */
  const goodbye = (old: string | null) => { if (old) void c.post(JSON.stringify({ sala: roomOf(old), de: "pc", texto: seal(old, "pc", { n: Math.max(count + 1, now()), fim: true }) })).catch(() => undefined); };
  const status = (): PhoneStatus => ({ on: token !== null, error, link: token ? `${SITE}/#${token}` : null });

  return {
    status, step,
    /** Ao abrir a aplicação: só liga se tinha ficado ligado. */
    start() { token = c.load(); if (token) void loop(); },
    /** Ligar, ou trocar o código: quem tinha o antigo deixa de entrar. */
    renew() {
      const next = randomBytes(32).toString("base64url"), old = token;
      if (!c.save(next)) { error = "Não consegui guardar o código neste computador"; return status(); }
      goodbye(old); reset(); error = null; token = next;
      void loop();
      return status();
    },
    off() { clearTimeout(timer); goodbye(token); token = null; error = null; c.save(null); reset(); return status(); },
    /** Ao sair da aplicação. */
    pause() { clearTimeout(timer); token = null; }
  };
}
