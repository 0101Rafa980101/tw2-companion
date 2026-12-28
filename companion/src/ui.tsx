import type { ReactNode } from "react";
import { Trash2 } from "lucide-react";

export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return <section className="section"><header><h3>{title}</h3>{aside}</header><div className="box">{children}</div></section>;
}
export function Row({ dot, title, sub, children, dim }: { dot?: "green" | "red" | "amber" | "grey" | "blue"; title: ReactNode; sub?: ReactNode; children?: ReactNode; dim?: boolean }) {
  return <div className={`row ${dim ? "dim" : ""}`}>
    {dot && <i className={`dot ${dot}`}/>}
    <div className="row-text"><b>{title}</b>{sub && <small>{sub}</small>}</div>
    {children && <div className="row-actions">{children}</div>}
  </div>;
}
export function Toggle({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} title={label} className={`toggle ${on ? "on" : ""}`} onClick={() => onChange(!on)}><i/></button>;
}
export function DeleteButton({ onClick, label = "Remover" }: { onClick: () => void; label?: string }) {
  return <button type="button" className="icon danger" title={label} aria-label={label} onClick={onClick}><Trash2 size={15}/></button>;
}
