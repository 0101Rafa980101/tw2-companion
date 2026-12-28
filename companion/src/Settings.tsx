import { useEffect, useRef, useState } from "react";
import { Download, Upload } from "lucide-react";
import qrcode from "qrcode-generator";
import { parseBackup } from "./lib/store";
import type { DiscordPrefs, Prefs, Root } from "./lib/store";
import { DeleteButton, Row, Section, Toggle } from "./ui";

type Toast = (text: string) => void;
const WARNINGS = [
  ["session", "Jogo parado", "A sessão caiu, ou o jogo bloqueou e não consegui voltar a abri-lo"],
  ["stopped", "Partes que pararam", "Quando o jogo recusa as ordens várias vezes seguidas"],
  ["full", "Armazém cheio", "Uma vez por aldeia, até voltar a haver espaço"],
  ["summary", "Resumo do dia", "À hora escolhida em cima"]
] as const;
type Props = { root: Root; setRoot: (fn: (r: Root) => Root) => void; toast: Toast };

function DiscordSection({ toast, value, onChange }: { toast: Toast; value: DiscordPrefs; onChange: (change: Partial<DiscordPrefs>) => void }) {
  const [on, setOn] = useState(false);
  const [url, setUrl] = useState("");
  useEffect(() => { void window.tw2?.discordStatus().then(setOn); }, []);
  const save = async () => {
    if (!(await window.tw2?.discordSet(url))) { toast("Esse endereço não é de um webhook do Discord"); return; }
    setUrl(""); setOn(true);
    toast((await window.tw2?.discordTest()) ? "Ligado: vê a mensagem de teste no Discord" : "Guardado, mas o Discord não aceitou a mensagem de teste");
  };
  return <Section title="Avisos no Discord">
    {on ? <Row dot="green" title="Ligado" sub="Escolhe em baixo o que recebes">
      <button className="small" onClick={() => void window.tw2?.discordTest().then(ok => toast(ok ? "Mensagem de teste enviada" : "O Discord não aceitou a mensagem"))}>Testar</button>
      <DeleteButton label="Desligar o Discord" onClick={() => void window.tw2?.discordSet(null).then(() => setOn(false))}/></Row>
      : <><Row title="Endereço do webhook" sub="No Discord: Definições do canal, Integrações, Webhooks, Novo webhook, Copiar URL"><input aria-label="Endereço do webhook" type="password" placeholder="https://discord.com/api/webhooks/…" value={url} onChange={e => setUrl(e.target.value)}/><button className="small" disabled={!url.trim()} onClick={() => void save()}>Ligar</button></Row></>}
    {on && <>
      <Row title="Ataques a chegar" sub="Precisa dos Avisos ligados na Estratega TW2"><select aria-label="Ataques a chegar" value={value.attacks} onChange={e => onChange({ attacks: e.target.value as DiscordPrefs["attacks"] })}><option value="all">Todos</option><option value="nobles">Só com nobres</option><option value="none">Nenhum</option></select></Row>
      {WARNINGS.map(([key, title, sub]) => <Row key={key} title={title} sub={sub}><Toggle on={value[key]} label={`Discord: ${title}`} onChange={v => onChange({ [key]: v })}/></Row>)}
    </>}
    <p className="caption">Usa um canal só teu: as mensagens dizem que aldeias estão a ser atacadas. O endereço fica cifrado neste computador e não entra nas cópias.</p>
  </Section>;
}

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

function PhoneSection({ toast }: { toast: Toast }) {
  const [phone, setPhone] = useState<{ on: boolean; links: string[]; error: string | null } | null>(null);
  const [show, setShow] = useState(false);
  const [index, setIndex] = useState(0);
  useEffect(() => { void window.tw2?.phoneStatus().then(setPhone); }, []);
  if (!phone) return null;
  const link = phone.links[index] ?? phone.links[0];
  const turn = async (on: boolean) => { const next = await (on ? window.tw2!.phoneRenew() : window.tw2!.phoneOff()); setPhone(next); setShow(on && !!next?.links.length); setIndex(0); };
  const address = (l: string) => l.replace(/^http:\/\/|\/#.*$/g, "");
  return <Section title="Ver no telemóvel">
    <Row title="Página para o telemóvel" sub="Ataques, aldeias e o que está ligado, com um botão para parar tudo"><Toggle on={phone.on} label="Página para o telemóvel" onChange={on => void turn(on)}/></Row>
    {phone.error && <Row dot="red" title="Não ficou ligada" sub={phone.error}/>}
    {phone.on && !phone.error && !link && <Row dot="amber" title="Este computador não está em nenhuma rede" sub="Liga-o ao Wi-Fi ou ao cabo e volta a abrir as definições"/>}
    {link && <Row title="Código para o telemóvel" sub="Quem o tiver entra na página. Um código novo deixa de fora os telemóveis antigos">
      <button className="small" onClick={() => setShow(v => !v)}>{show ? "Esconder" : "Mostrar"}</button>
      <button className="small" onClick={() => { if (confirm("Trocar o código? Os telemóveis que já entraram têm de ler o novo.")) void turn(true).then(() => toast("Código trocado")); }}>Trocar</button></Row>}
    {link && show && <div className="qr-box"><Qr text={link}/><div>
      <b>Aponta a câmara do telemóvel</b><small>O telemóvel tem de estar no mesmo Wi-Fi. Depois de abrir, podes guardar a página no ecrã inicial.</small>
      {phone.links.length > 1 ? <label><small>Se não abrir, experimenta outro endereço:</small><select aria-label="Endereço deste computador" value={index} onChange={e => setIndex(Number(e.target.value))}>{phone.links.map((l, i) => <option key={l} value={i}>{address(l)}</option>)}</select></label> : <small>{address(link)}</small>}
    </div></div>}
    <p className="caption">Usa só no Wi-Fi de casa, nunca num público. Se o Windows perguntar, permite em redes privadas. O computador tem de estar ligado e com esta aplicação aberta.</p>
  </Section>;
}

function PreviousRows({ toast }: { toast: Toast }) {
  const [old, setOld] = useState<{ app: string | null; estratega: string | null; script: string } | null>(null);
  const load = () => { void window.tw2?.previous().then(setOld); };
  useEffect(load, []);
  if (!old) return null;
  return <>
    <Row title={`Estratega TW2 ${old.script}`} sub={old.estratega ? "Se esta versão tiver problemas, volta à que veio com a aplicação" : "A que vem com a aplicação"}>
      {old.estratega && <button className="small" onClick={() => void window.tw2?.goBack("estratega").then(ok => { load(); toast(ok ? "Recarrega o jogo para usar a versão anterior" : "Não consegui voltar atrás"); })}>Voltar à {old.estratega}</button>}</Row>
    {old.app && <Row title="Versão anterior da aplicação" sub="Fecha, instala e volta a abrir. Os dados ficam"><button className="small" onClick={() => { if (confirm(`Voltar à versão ${old.app}?`)) void window.tw2?.goBack("app").then(ok => { if (!ok) toast("Não consegui voltar atrás"); }); }}>Voltar à {old.app}</button></Row>}
  </>;
}

export function SettingsPanel({ root, setRoot, toast }: Props) {
  const { prefs } = root;
  const file = useRef<HTMLInputElement>(null);
  const setPrefs = (change: Partial<Prefs>) => setRoot(r => ({ ...r, prefs: { ...r.prefs, ...change } }));
  const hours = Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>);
  const exportFile = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(root, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `tw2-companion-${new Date().toLocaleDateString("sv-SE")}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  return <>
    <Section title="Estratega TW2">
      <Row title="Abrir a Estratega TW2 no jogo" sub="O botão com a coroa, no lado do jogo. Ao mudar, recarrega o separador"><Toggle on={prefs.estratega} label="Abrir a Estratega TW2 no jogo" onChange={estratega => setPrefs({ estratega })}/></Row>
      <Row title="Voltar a ligar o que estava ligado" sub="Depois de recarregar, atualizar ou reabrir. Parar tudo: botão direito no ícone junto ao relógio"><Toggle on={prefs.resume} label="Voltar a ligar o que estava ligado" onChange={resume => setPrefs({ resume })}/></Row>
      <Row title="Resumo do dia" sub="Farm, construções, pontos e tropas, num aviso">
        {prefs.summary && <select aria-label="Hora do resumo" value={prefs.summaryHour} onChange={e => setPrefs({ summaryHour: Number(e.target.value) })}>{hours}</select>}
        <Toggle on={prefs.summary} label="Resumo do dia" onChange={summary => setPrefs({ summary })}/></Row>
      <Row title="Cópias das definições" sub="Uma por dia, das últimas duas semanas. Repõem-se em Guardar definições, no jogo"><button className="small" onClick={() => window.tw2?.openCopies()}>Abrir pasta</button></Row>
      <p className="caption">Na primeira vez está tudo desligado: és tu que ligas cada parte. Jogam por ti, e as regras do jogo proíbem isso, com risco de bloqueio da conta. Não uses a extensão do browser ao mesmo tempo no mesmo mundo.</p>
    </Section>
    <DiscordSection toast={toast} value={prefs.discord} onChange={change => setRoot(r => ({ ...r, prefs: { ...r.prefs, discord: { ...r.prefs.discord, ...change } } }))}/>
    <PhoneSection toast={toast}/>
    <Section title="Aplicação">
      <Row title="Abrir com o Windows" sub="Abre logo no mundo onde estavas"><Toggle on={prefs.autostart} label="Abrir com o Windows" onChange={autostart => setPrefs({ autostart })}/></Row>
      <Row title="Continuar junto ao relógio ao fechar" sub="O jogo e a Estratega TW2 continuam ligados. Para sair: botão direito no ícone"><Toggle on={prefs.closeToTray} label="Continuar junto ao relógio" onChange={closeToTray => setPrefs({ closeToTray })}/></Row>
      <Row title="Abrir o jogo ao iniciar" sub="Com os separadores da última vez"><Toggle on={prefs.openGameOnStart} label="Abrir o jogo ao iniciar" onChange={openGameOnStart => setPrefs({ openGameOnStart })}/></Row>
    </Section>
    <Section title="Dados neste computador"><div className="bar pad">
      <button onClick={exportFile}><Download size={15}/> Guardar cópia</button>
      <button onClick={() => file.current?.click()}><Upload size={15}/> Repor cópia</button>
      <input ref={file} type="file" accept="application/json,.json" hidden onChange={async e => {
        const chosen = e.target.files?.[0];
        e.target.value = "";
        if (!chosen) return;
        try {
          const next = parseBackup(await chosen.text());
          // Uma cópia vinda de fora não pode ligar a deteção das versões antigas por ti.
          if (confirm("Substituir as definições e os separadores pelos desta cópia?")) { setRoot(r => ({ ...next, prefs: { ...next.prefs, detect: r.prefs.detect === true } })); toast("Cópia reposta"); }
        } catch { toast("Esse ficheiro não é uma cópia do TW2 Companion"); }
      }}/>
    </div><p className="caption">Inclui as listas e notas dos painéis antigos, que continuam guardadas. As definições do jogo têm cópia própria, em cima.</p></Section>
    <Section title="Atualizações"><Row title={`Versão ${__APP_VERSION__}`} sub="Procura de 10 em 10 minutos e descarrega sozinha. Quando estiver pronta, aparece um botão no topo">
      <button className="small" onClick={() => void window.tw2?.checkUpdate().then(r => toast(r?.version ? `Versão ${r.version} pronta: usa o botão no topo` : r?.ok ? "Já tens a versão mais recente" : "Não consegui ligar às atualizações. Tenta mais tarde"))}>Procurar agora</button></Row><PreviousRows toast={toast}/></Section>
    <p className="caption">TW2 Companion {__APP_VERSION__}. A palavra-passe é escrita no site do jogo; esta aplicação não a lê.</p>
  </>;
}
