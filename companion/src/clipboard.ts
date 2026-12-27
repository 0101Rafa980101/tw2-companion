/** Copia pelo processo principal: navigator.clipboard falha quando o foco está dentro do jogo. */
export async function copyText(text: string): Promise<boolean> {
  if (window.tw2) return window.tw2.copy(text);
  return navigator.clipboard.writeText(text).then(() => true, () => false);
}
