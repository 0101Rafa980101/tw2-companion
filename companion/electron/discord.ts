// Avisos para um canal do Discord, por um webhook criado pelo jogador. O endereço é um segredo: fica cifrado neste computador.
export function validWebhook(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  try {
    const u = new URL(raw.trim());
    const host = ["discord.com", "discordapp.com", "ptb.discord.com", "canary.discord.com"].includes(u.hostname);
    return u.protocol === "https:" && host && /^\/api(\/v\d+)?\/webhooks\/\d{5,30}\/[\w-]{20,200}$/.test(u.pathname) ? `${u.origin}${u.pathname}` : null;
  } catch {
    return null;
  }
}

type Post = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; status: number }>;

/** Os nomes de outros jogadores vêm no texto: nunca podem mencionar ninguém nem criar links formatados. */
const plain = (s: string) => s.replace(/([\\*_~`|>[\]()#@<])/g, "\\$1");

export async function sendDiscord(post: Post, url: string, title: string, body: string, look: { color?: number; mention?: boolean; link?: string } = {}): Promise<boolean> {
  // O link é sempre nosso e vai entre < >, para o Discord não tentar pré-visualizar a página.
  // O título vai também fora da caixa: é o que aparece no aviso do telemóvel.
  const content = `${look.mention ? "@everyone " : ""}**${plain(title).slice(0, 300)}**${look.link ? `\n<${look.link}>` : ""}`;
  const embeds = body ? [{ description: plain(body).slice(0, 1500), color: look.color ?? 0xe8bd62 }] : [];
  try {
    const r = await post(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: "TW2 Companion", content, embeds, allowed_mentions: { parse: look.mention ? ["everyone"] : [] } }) });
    return r.ok;
  } catch {
    return false;
  }
}
