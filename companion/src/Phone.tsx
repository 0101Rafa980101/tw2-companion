import { useEffect, useState } from "react";
import { Send, Smartphone } from "lucide-react";
import qrcode from "qrcode-generator";
import { Row } from "./ui";

function Qr({ text }: { text: string }) {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  // A margem branca faz parte do código: sem ela, algumas câmaras não o leem.
  return <svg className="qr" role="img" aria-label="Código QR para o telemóvel" viewBox={`-4 -4 ${n + 8} ${n + 8}`} shapeRendering="crispEdges"><rect x="-4" y="-4" width={n + 8} height={n + 8} fill="#fff"/><path d={d} fill="#000"/></svg>;
}

/** Um só código, que serve em casa e na rua. */
export function PhonePanel({ toast }: { toast: (text: string) => void }) {
  const [phone, setPhone] = useState<PhoneStatus | null>(null);
  const [discord, setDiscord] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const read = () => void window.tw2?.phoneStatus().then(setPhone);
    read();
    void window.tw2?.discordStatus().then(setDiscord);
    const t = setInterval(read, 5000);
    return () => clearInterval(t);
  }, []);
  if (!phone) return null;
  const run = async (action: () => Promise<PhoneStatus | null>) => { const next = await action(); setPhone(next); if (next?.error) toast(next.error); };
  const send = async () => {
    setBusy(true);
    toast((await window.tw2?.phoneSend()) ? "Enviado: abre o Discord no telemóvel e toca no link" : "O Discord não aceitou a mensagem");
    setBusy(false);
  };
  if (!phone.link) return <div className="phone"><Smartphone size={54}/><b>Vê o jogo no telemóvel</b><p>Ataques, aldeias e gráficos, e liga ou desliga cada parte. Em casa ou na rua.</p>
    <button className="primary big" onClick={() => void run(window.tw2!.phoneRenew)}>Ligar</button>
    <small>Os dados passam pela internet cifrados: só este computador e o teu telemóvel os conseguem ler.</small></div>;
  return <>
    <div className="phone"><Qr text={phone.link}/><b>Aponta a câmara do telemóvel</b>
      <p>Abre a página e, no Android, podes instalar a app a partir dela.</p>
      {phone.error && <p className="bad">{phone.error}</p>}
      {discord && <><button className="primary big" disabled={busy} onClick={() => void send()}><Send size={17}/> Enviar para o meu Discord</button><small>Em vez da câmara: tocas no link e já está. Quem vê esse canal também consegue entrar.</small></>}</div>
    <div className="box">
      <Row title="Trocar o código" sub="Se mais alguém o viu. Os telemóveis que já entraram têm de ler o novo"><button className="small" onClick={() => { if (confirm("Trocar o código? Os telemóveis que já entraram têm de ler o novo.")) void run(window.tw2!.phoneRenew).then(() => toast("Código trocado")); }}>Trocar</button></Row>
      <Row title="Desligar" sub="Nenhum telemóvel consegue entrar"><button className="small" onClick={() => void run(window.tw2!.phoneOff)}>Desligar</button></Row>
      <p className="caption">O computador tem de estar ligado, com esta aplicação aberta.</p></div>
  </>;
}
