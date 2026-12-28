import { useEffect, useState } from "react";
import { STORAGE_KEY, loadRoot } from "./lib/store";
import type { Root } from "./lib/store";

/** Preferências e separadores, guardados neste computador. */
export function useRoot() {
  const [root, setRoot] = useState<Root>(() => loadRoot(localStorage));
  useEffect(() => {
    // Sem espaço em disco isto lança erro; não pode deitar a interface abaixo.
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(root)); } catch (e) { console.error("Não foi possível guardar", e); }
  }, [root]);
  return [root, setRoot] as const;
}
