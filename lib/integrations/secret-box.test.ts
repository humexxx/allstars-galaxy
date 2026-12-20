import { afterEach, describe, expect, it, vi } from "vitest";

import { isEncryptionConfigured, MissingEncryptionKeyError, openSecret, sealSecret } from "./secret-box";

const KEY = Buffer.alloc(32, 7).toString("base64");

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("secret box", () => {
  it("opens what it sealed, and never stores the plain text", () => {
    vi.stubEnv("INTEGRATIONS_ENCRYPTION_KEY", KEY);
    const sealed = sealSecret("hunter2");
    expect(sealed).not.toContain("hunter2");
    expect(sealed.startsWith("v1.")).toBe(true);
    expect(openSecret(sealed)).toBe("hunter2");
  });

  it("seals the same text differently each time", () => {
    vi.stubEnv("INTEGRATIONS_ENCRYPTION_KEY", KEY);
    expect(sealSecret("same")).not.toBe(sealSecret("same"));
  });

  it("refuses a blob that was altered", () => {
    vi.stubEnv("INTEGRATIONS_ENCRYPTION_KEY", KEY);
    const [v, iv, tag, body] = sealSecret("hunter2").split(".");
    // The first character: every bit of it is data. The last one carries padding bits a swap can miss.
    const flipped = (body.startsWith("A") ? "B" : "A") + body.slice(1);
    expect(() => openSecret([v, iv, tag, flipped].join("."))).toThrow();
  });

  it("refuses a blob whose tag was shortened, which would make forging it cheap", () => {
    vi.stubEnv("INTEGRATIONS_ENCRYPTION_KEY", KEY);
    const [v, iv, tag, body] = sealSecret("hunter2").split(".");
    const short = Buffer.from(tag, "base64url").subarray(0, 4).toString("base64url");
    expect(() => openSecret([v, iv, short, body].join("."))).toThrow();
  });

  it("refuses a blob sealed with another key", () => {
    vi.stubEnv("INTEGRATIONS_ENCRYPTION_KEY", KEY);
    const sealed = sealSecret("hunter2");
    vi.stubEnv("INTEGRATIONS_ENCRYPTION_KEY", Buffer.alloc(32, 9).toString("base64"));
    expect(() => openSecret(sealed)).toThrow();
  });

  it("will not seal without a 32-byte key", () => {
    vi.stubEnv("INTEGRATIONS_ENCRYPTION_KEY", "");
    expect(isEncryptionConfigured()).toBe(false);
    expect(() => sealSecret("x")).toThrow(MissingEncryptionKeyError);
    vi.stubEnv("INTEGRATIONS_ENCRYPTION_KEY", Buffer.alloc(16).toString("base64"));
    expect(isEncryptionConfigured()).toBe(false);
  });
});
