/** 12:05, 3:12:05 ou 2 d 4 h. */
export function duration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000)), h = Math.floor(s / 3600), two = (v: number) => String(v).padStart(2, "0");
  if (h >= 24) return `${Math.floor(h / 24)} d ${h % 24} h`;
  return `${h ? `${h}:${two(Math.floor(s % 3600 / 60))}` : Math.floor(s / 60)}:${two(s % 60)}`;
}
