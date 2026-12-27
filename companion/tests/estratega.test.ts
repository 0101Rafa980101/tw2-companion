import { EventEmitter } from "node:events";
import type { WebContents } from "electron";
import { describe, expect, it, vi } from "vitest";
import { createLoader, worldKey } from "../electron/estratega";

const A = "https://pt.tribalwars2.com/game.php?world=pt99&character_id=1";
let ids = 0;
const guest = (url: string) => Object.assign(new EventEmitter(), {
  id: ++ids, url, getURL() { return this.url; }, executeJavaScript: vi.fn(() => Promise.resolve(0))
});
const setup = (enabled = true) => {
  const onDuplicate = vi.fn(), onError = vi.fn(), onLoaded = vi.fn(), onGone = vi.fn();
  const watch = createLoader({ read: () => "window.x = 1", enabled: () => enabled, onDuplicate, onLoaded, onGone, onError });
  return { onDuplicate, onError, onLoaded, onGone, open: (url: string) => { const g = guest(url); watch(g as unknown as WebContents); g.emit("dom-ready"); return g; } };
};
const settle = () => new Promise(r => setTimeout(r, 40));

describe("Estratega TW2", () => {
  it("só reconhece a página de um mundo", () => {
    expect(worldKey(A)).toBe("pt.tribalwars2.com/pt99/1");
    for (const url of ["https://pt.tribalwars2.com/", "http://pt.tribalwars2.com/game.php", "https://tribalwars2.com.mau.pt/game.php", "https://mautribalwars2.com/game.php", "x"]) expect(worldKey(url)).toBeNull();
  });
  it("carrega uma vez por página e volta a carregar depois de recarregar", async () => {
    const s = setup(), g = s.open(A);
    g.emit("dom-ready"); await settle();
    expect(g.executeJavaScript).toHaveBeenCalledTimes(1);
    g.emit("did-navigate"); g.emit("dom-ready"); await settle();
    expect(g.executeJavaScript).toHaveBeenCalledTimes(2);
  });
  it("não trabalha a dobrar no mesmo mundo", async () => {
    const s = setup(), a = s.open(A), b = s.open(A), c = s.open(A.replace("pt99", "pt98")); await settle();
    expect(b.executeJavaScript).not.toHaveBeenCalled(); expect(s.onDuplicate).toHaveBeenCalledTimes(1);
    expect(c.executeJavaScript).toHaveBeenCalledTimes(1);
    expect(s.onLoaded).toHaveBeenCalledTimes(2); expect(s.onLoaded.mock.calls[0][1]).toBe("pt.tribalwars2.com/pt99/1");
    a.emit("destroyed"); expect(s.onGone).toHaveBeenCalledWith(a.id); b.emit("dom-ready"); await settle();
    expect(b.executeJavaScript).toHaveBeenCalledTimes(1);
  });
  it("desligada não carrega nada", async () => {
    const g = setup(false).open(A); await settle();
    expect(g.executeJavaScript).not.toHaveBeenCalled();
  });
});
