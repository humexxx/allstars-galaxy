import "server-only";

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Encrypts a third-party credential before it is stored, and opens it again
 * on the server when an integration needs it. AES-256-GCM: a fresh 12-byte IV
 * per value and the 16-byte tag that refuses a tampered or mis-keyed blob.
 *
 * The key is `INTEGRATIONS_ENCRYPTION_KEY`, 32 bytes in base64
 * (`openssl rand -base64 32`). It is read per call, never at import: a missing
 * secret must not take the build or every other page down (see CLAUDE.md).
 * Rotating it makes every stored credential unreadable; the integration then
 * asks its owner to connect again.
 */
const VERSION = "v1";
const IV_BYTES = 12;
const TAG_BYTES = 16;

export class MissingEncryptionKeyError extends Error {
  constructor() {
    super("INTEGRATIONS_ENCRYPTION_KEY is not set to 32 bytes of base64");
  }
}

function key(): Buffer {
  const raw = process.env.INTEGRATIONS_ENCRYPTION_KEY;
  const bytes = raw ? Buffer.from(raw, "base64") : Buffer.alloc(0);
  if (bytes.length !== 32) throw new MissingEncryptionKeyError();
  return bytes;
}

/** Whether credentials can be stored at all on this deployment. */
export function isEncryptionConfigured(): boolean {
  try {
    key();
    return true;
  } catch {
    return false;
  }
}

/** `v1.<iv>.<tag>.<ciphertext>`, each part base64url. */
export function sealSecret(plain: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [VERSION, iv, cipher.getAuthTag(), body].map((p) => (typeof p === "string" ? p : p.toString("base64url"))).join(".");
}

/** The plain text again. Throws on a blob from another key, or one that was altered. */
export function openSecret(sealed: string): string {
  const [version, iv, tag, body] = sealed.split(".");
  if (version !== VERSION || !iv || !tag || body === undefined) throw new Error("Unrecognised sealed secret");
  const authTag = Buffer.from(tag, "base64url");
  // A sealed value can come back from the browser: a shortened tag would make it cheap to forge.
  if (authTag.length !== TAG_BYTES) throw new Error("Unrecognised sealed secret");
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"), { authTagLength: TAG_BYTES });
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
}
