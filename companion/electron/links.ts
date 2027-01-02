/** Sítios que a aplicação pode abrir no browser do sistema. */
const HOSTS = [
  "tribalwars2.com",
  "innogames.com",
  "discord.com",
  "discordapp.com",
  "discord.gg",
  "github.com",
  "tw2-companion.vercel.app"
];

export function isAllowedExternal(raw: string): boolean {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") return false;
    return HOSTS.some(host => url.hostname === host || url.hostname.endsWith(`.${host}`));
  } catch {
    return false;
  }
}
