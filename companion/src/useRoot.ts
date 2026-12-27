import { useEffect, useRef, useState } from "react";
import { STORAGE_KEY, loadRoot, sanitizeRoot } from "./lib/store";
import type { Root } from "./lib/store";

/** Estado partilhado entre a janela principal, o painel destacado e o mini contador. */
export function useRoot(primary: boolean) {
  const [root, setRoot] = useState<Root>(() => loadRoot(localStorage));
  // O que veio de outra janela (ou acabou de ser lido) não volta a ser publicado, senão andava em círculos.
  const synced = useRef<Root | null>(primary ? null : root);

  useEffect(() => {
    const receive = (json: string | null) => {
      if (!json) return;
      const next = sanitizeRoot(JSON.parse(json));
      synced.current = next;
      setRoot(next);
    };
    if (!primary) void window.tw2?.lastState().then(receive);
    return window.tw2?.onState(receive);
  }, [primary]);

  useEffect(() => {
    if (synced.current === root) return;
    synced.current = root;
    const json = JSON.stringify(root);
    // Sem espaço em disco isto lança erro; não pode deitar a interface abaixo.
    try { localStorage.setItem(STORAGE_KEY, json); } catch (e) { console.error("Não foi possível guardar", e); }
    window.tw2?.push(json);
  }, [root]);

  return [root, setRoot] as const;
}

export function useNow(interval = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), interval); return () => clearInterval(t); }, [interval]);
  return now;
}
