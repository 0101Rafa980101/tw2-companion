import { useEffect, useRef, useState } from "react";
import { Bell, Crown, Download, MonitorCog, Smartphone, Upload } from "lucide-react";
import qrcode from "qrcode-generator";
import { parseBackup } from "./lib/store";
import type { Alert, DiscordPrefs, Prefs, Root } from "./lib/store";
import { DeleteButton, Row, Section, Toggle } from "./ui";

type Toast = (text: string) => void;
const WARNINGS: [Alert, string, string][] = [
  ["session", "Jogo parado", "A sessão caiu ou o jogo bloqueou"],
  ["stopped", "Partes que pararam", "O jogo recusou as ordens várias vezes"],
  ["commander", "Comandante desligado", "Há ataques agendados que não vão sair"],
  ["full", "Armazém cheio", "Uma vez por aldeia, até haver espaço"],
  ["soon", "Armazém quase cheio", "Antes de encher, pela produção"],
  ["idle", "Nada em construção", "Uma aldeia ficou sem obras"],
  ["goal", "Metas atrasadas", "As que marcaste em Construção"],
  ["target", "Alvos a repetir", "Chegou a hora que marcaste em Alvos"],
  ["nobles", "Nobres prontos", "Uma aldeia tem nobres à espera"],
  ["summary", "Resumo do dia", "Farm, construções, pontos e tropas"],
  ["weekly", "Relatório da semana", "À segunda, comparado com a semana anterior"]
];
type Props = { root: Root; setRoot: (fn: (r: Root) => Root) => void; toast: Toast; onTestAlarm: () => void };
const TABS = [["alerts", Bell, "Avisos"], ["estratega", Crown, "Estratega"], ["phone", Smartphone, "Telemóvel"], ["app", MonitorCog, "Aplicação"]] as const;

function DiscordSection({ toast, value, onChange }: { toast: Toast; value: DiscordPrefs; onChange: (change: Partial<DiscordPrefs>) => void }) {
  const [on, setOn] = useState(false);
  const [url, setUrl] = useState("");
  useEffect(() => { void window.tw2?.discordStatus().then(setOn); }, []);
  const save = async () => {
    if (!(await window.tw2?.discordSet(url))) { toast("Esse endereço não é de um webhook do Discord"); return; }
    setUrl(""); setOn(true);
    toast((await window.tw2?.discordTest()) ? "Ligado: vê a mensagem de teste no Discord" : "Guardado, mas o Discord não aceitou a mensagem de teste");
  };
  return <Section title="Discord">
    {on ? <Row dot="green" title="Ligado" sub="Recebes no telemóvel, mesmo fora de casa">
      <button className="small" onClick={() => void window.tw2?.discordTest().then(ok => toast(ok ? "Mensagem de teste enviada" : "O Discord não aceitou a mensagem"))}>Testar</button>
      <DeleteButton label="Desligar o Discord" onClick={() => void window.tw2?.discordSet(null).then(() => setOn(false))}/></Row>
      : <><Row title="Endereço do webhook" sub="No Discord: Definições do canal, Integrações, Webhooks, Novo webhook, Copiar URL"><input aria-label="Endereço do webhook" type="password" placeholder="https://discord.com/api/webhooks/…" value={url} onChange={e => setUrl(e.target.value)}/><button className="small" disabled={!url.trim()} onClick={() => void save()}>Ligar</button></Row></>}
    {on && <>
      <Row title="Ataques a chegar" sub="Precisa dos Avisos ligados na Estratega TW2"><select aria-label="Ataques a chegar" value={value.attacks} onChange={e => onChange({ attacks: e.target.value as DiscordPrefs["attacks"] })}><option value="all">Todos</option><option value="nobles">Só com nobres</option><option value="none">Nenhum</option></select></Row>
      <Row title="Mencionar todos quando há nobres" sub="Faz o telemóvel tocar mesmo com o canal silenciado"><Toggle on={value.mention} label="Mencionar todos quando há nobres" onChange={mention => onChange({ mention })}/></Row>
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
  const away = (l: string) => /^http:\/\/100\./.test(l);
  const address = (l: string) => l.replace(/^http:\/\/|\/#.*$/g, "");
  return <Section title="Ver no telemóvel">
    <Row title="Página para o telemóvel" sub="Ataques, aldeias, gráficos, e ligar ou desligar cada parte"><Toggle on={phone.on} label="Página para o telemóvel" onChange={on => void turn(on)}/></Row>
    {phone.error && <Row dot="red" title="Não ficou ligada" sub={phone.error}/>}
    {phone.on && !phone.error && !link && <Row dot="amber" title="Este computador não está em nenhuma rede" sub="Liga-o ao Wi-Fi ou ao cabo e volta a abrir as definições"/>}
    {link && <Row title="Código para o telemóvel" sub="Quem o tiver entra na página. Um código novo deixa de fora os telemóveis antigos">
      <button className="small" onClick={() => setShow(v => !v)}>{show ? "Esconder" : "Mostrar"}</button>
      <button className="small" onClick={() => { if (confirm("Trocar o código? Os telemóveis que já entraram têm de ler o novo.")) void turn(true).then(() => toast("Código trocado")); }}>Trocar</button></Row>}
    {link && show && <div className="qr-box"><Qr text={link}/><div>
      <b>Aponta a câmara do telemóvel</b><small>{away(link) ? "Este código é o do Tailscale: funciona em qualquer lado, com o Tailscale ligado no telemóvel." : "O telemóvel tem de estar no mesmo Wi-Fi."} Depois de abrir, guarda a página no ecrã inicial.</small>
      {phone.links.length > 1 ? <label><small>Endereço:</small><select aria-label="Endereço deste computador" value={index} onChange={e => setIndex(Number(e.target.value))}>{phone.links.map((l, i) => <option key={l} value={i}>{address(l)}{away(l) ? " (fora de casa)" : ""}</option>)}</select></label> : <small>{address(link)}</small>}
    </div></div>}
    <p className="caption">Usa só no Wi-Fi de casa ou pelo Tailscale, nunca num Wi-Fi público. Se o Windows perguntar, permite em redes privadas. O computador tem de estar ligado e com esta aplicação aberta.</p>
    {phone.on && <><h3 className="label">Fora de casa</h3>{phone.links.some(away) ? <Row dot="green" title="Tailscale pronto" sub="Mostra o código e escolhe o endereço que diz «fora de casa»"/>
      : <ol className="steps"><li>Instala o Tailscale (tailscale.com, grátis) neste computador e no telemóvel.</li><li>Entra com a mesma conta nos dois.</li><li>Volta aqui: aparece mais um endereço, que diz «fora de casa».</li></ol>}</>}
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

function AlertsTable({ prefs, setPrefs }: { prefs: Prefs; setPrefs: (change: Partial<Prefs>) => void }) {
  return <table className="alerts"><thead><tr><th scope="col">Avisar quando</th><th scope="col">Windows</th><th scope="col">Discord</th></tr></thead><tbody>{WARNINGS.map(([key, title, sub]) => <tr key={key}>
    <th scope="row"><b>{title}</b><small>{sub}</small></th>
    <td><Toggle on={prefs.pc[key]} label={`Windows: ${title}`} onChange={v => setPrefs({ pc: { ...prefs.pc, [key]: v } })}/></td>
    <td><Toggle on={prefs.discord[key]} label={`Discord: ${title}`} onChange={v => setPrefs({ discord: { ...prefs.discord, [key]: v } })}/></td></tr>)}</tbody></table>;
}

export function SettingsPanel({ root, setRoot, toast, onTestAlarm }: Props) {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("alerts");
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
  const { quiet } = prefs;
  return <>
    <nav className="drawer-tabs" aria-label="Partes das definições">{TABS.map(([id, Icon, name]) => <button key={id} aria-current={tab === id ? "page" : undefined} onClick={() => setTab(id)}><Icon size={17}/>{name}</button>)}</nav>
    <div className="drawer-body" key={tab}>
    {tab === "alerts" && <>
    <Section title="Ataques">
      <Row title="Alarme de nobres" sub="Toca nesta janela até carregares em «Já vi», mesmo com o jogo sem som. Precisa dos Avisos ligados na Estratega TW2"><button className="small" onClick={onTestAlarm}>Testar</button><Toggle on={prefs.nobleAlarm} label="Alarme de nobres" onChange={nobleAlarm => setPrefs({ nobleAlarm })}/></Row>
      <Row title="Horas de silêncio" sub="Só passam os nobres e o jogo parado. O resto fica guardado na central">
        {quiet.on && <><select aria-label="Silêncio desde" value={quiet.from} onChange={e => setPrefs({ quiet: { ...quiet, from: Number(e.target.value) } })}>{hours}</select><span className="of">às</span><select aria-label="Silêncio até" value={quiet.to} onChange={e => setPrefs({ quiet: { ...quiet, to: Number(e.target.value) } })}>{hours}</select></>}
        <Toggle on={quiet.on} label="Horas de silêncio" onChange={on => setPrefs({ quiet: { ...quiet, on } })}/></Row>
    </Section>
    <Section title="Outros avisos" aside={<small>Na central ficam sempre todos</small>}><AlertsTable prefs={prefs} setPrefs={setPrefs}/>
      <Row title="Hora do resumo do dia">{prefs.summary && <select aria-label="Hora do resumo" value={prefs.summaryHour} onChange={e => setPrefs({ summaryHour: Number(e.target.value) })}>{hours}</select>}<Toggle on={prefs.summary} label="Resumo do dia" onChange={summary => setPrefs({ summary })}/></Row></Section>
    <DiscordSection toast={toast} value={prefs.discord} onChange={change => setRoot(r => ({ ...r, prefs: { ...r.prefs, discord: { ...r.prefs.discord, ...change } } }))}/>
    </>}
    {tab === "estratega" && <Section title="Estratega TW2">
      <Row title="Abrir a Estratega TW2 no jogo" sub="O botão com a coroa, no lado do jogo. Ao mudar, recarrega o separador"><Toggle on={prefs.estratega} label="Abrir a Estratega TW2 no jogo" onChange={estratega => setPrefs({ estratega })}/></Row>
      <Row title="Voltar a ligar o que estava ligado" sub="Depois de recarregar, atualizar ou reabrir. Parar tudo: botão direito no ícone junto ao relógio"><Toggle on={prefs.resume} label="Voltar a ligar o que estava ligado" onChange={resume => setPrefs({ resume })}/></Row>
      <Row title="Cópias das definições" sub="Uma por dia, das últimas duas semanas. Repõem-se em Guardar definições, no jogo"><button className="small" onClick={() => window.tw2?.openCopies()}>Abrir pasta</button></Row>
      <p className="caption">Na primeira vez está tudo desligado: és tu que ligas cada parte. Jogam por ti, e as regras do jogo proíbem isso, com risco de bloqueio da conta. Não uses a extensão do browser ao mesmo tempo no mesmo mundo.</p>
    </Section>}
    {tab === "phone" && <PhoneSection toast={toast}/>}
    {tab === "app" && <>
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
    <p className="caption">TW2 Companion {__APP_VERSION__}. A palavra-passe é escrita no site do jogo; esta aplicação não a lê.</p></>}
    </div>
  </>;
}
