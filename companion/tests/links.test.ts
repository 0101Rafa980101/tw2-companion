import { describe, expect, it } from "vitest";
import { isAllowedExternal } from "../electron/links";
import { readSigned } from "../electron/sign";
import { generateKeyPairSync, sign } from "node:crypto";

describe("ligações exteriores", () => {
  it("só abre https de sítios conhecidos", () => {
    expect(isAllowedExternal("https://support.innogames.com/kb/TribalWars2/pt_PT/1542")).toBe(true);
    expect(isAllowedExternal("https://pt.tribalwars2.com/game.php")).toBe(true);
    expect(isAllowedExternal("https://github.com/0101Rafa980101/tw2-companion/releases")).toBe(true);
    expect(isAllowedExternal("https://tw2-companion.vercel.app/")).toBe(true);
    expect(isAllowedExternal("https://discord.com/channels/1/2")).toBe(true);
    for (const bad of ["http://tribalwars2.com/", "https://evil.pt/", "https://tribalwars2.com.mau.pt/", "javascript:alert(1)", "https://github.com.mau.pt/", ""]) expect(isAllowedExternal(bad)).toBe(false);
  });
});

describe("assinatura", () => {
  it("só aceita o envelope assinado com a chave certa", () => {
    const keys = generateKeyPairSync("ed25519"), other = generateKeyPairSync("ed25519");
    const pub = keys.publicKey.export({ type: "spki", format: "der" }).toString("base64");
    const data = '{"version":"0.7.0"}';
    const raw = JSON.stringify({ data, signature: sign(null, Buffer.from(data), keys.privateKey).toString("base64") });
    expect(readSigned(raw, pub)).toBe(data);
    expect(readSigned(JSON.stringify({ data, signature: sign(null, Buffer.from(data), other.privateKey).toString("base64") }), pub)).toBeNull();
    expect(readSigned(data, pub)).toBeNull();
  });
});
