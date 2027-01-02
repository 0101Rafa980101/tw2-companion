// Assinaturas Ed25519 das atualizações. A chave privada nunca entra no projeto.
import { createPublicKey, verify } from "node:crypto";

/** Só a chave pública. */
export const PUBLIC_KEY = "MCowBQYDK2VwAyEAMA/YeKYFigv2OnTt6Frj12WmLEtQ0toCz8t818F+gto=";

/** Lê um envelope { data, signature } e devolve o texto assinado, ou null. */
export function readSigned(raw: string, key = PUBLIC_KEY): string | null {
  try {
    const { data, signature } = JSON.parse(raw) as { data?: unknown; signature?: unknown };
    if (typeof data !== "string" || typeof signature !== "string") return null;
    const publicKey = createPublicKey({ key: Buffer.from(key, "base64"), format: "der", type: "spki" });
    return verify(null, Buffer.from(data), publicKey, Buffer.from(signature, "base64")) ? data : null;
  } catch {
    return null;
  }
}
