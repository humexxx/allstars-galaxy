import { describe, expect, it } from "vitest";

import { formatSinpeId } from "@/lib/integrations/sinpe";

describe("formatSinpeId", () => {
  it("writes a cédula física as papajohns.cr does, with its leading zero", () => {
    expect(formatSinpeId("fisica", "1-2345-6789")).toBe("01-2345-6789");
    expect(formatSinpeId("fisica", "123456789")).toBe("01-2345-6789");
    expect(formatSinpeId("fisica", "01-2345-6789")).toBe("01-2345-6789");
  });

  it("writes a cédula jurídica with its dashes", () => {
    expect(formatSinpeId("juridica", "3101123456")).toBe("3-101-123456");
  });

  it("refuses a cédula jurídica one digit short", () => {
    expect(formatSinpeId("juridica", "3-101-12345")).toBeNull();
  });

  it("keeps a DIMEX as its digits", () => {
    expect(formatSinpeId("dimex", "1234 5678 9012")).toBe("123456789012");
  });

  it("refuses what is not one", () => {
    expect(formatSinpeId("fisica", "12345")).toBeNull();
    expect(formatSinpeId("juridica", "1101123456")).toBeNull();
    expect(formatSinpeId("dimex", "123")).toBeNull();
  });
});
