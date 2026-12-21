/**
 * SINPE Móvil at Papa John's Costa Rica, as papajohns.cr does it: the client
 * transfers the exact total to the chain's SINPE number from their own bank
 * app, then gives the ID they paid with, and Papa John's matches the transfer
 * to the order. The money never passes through this app.
 */

/** Papa John's SINPE Móvil number, as papajohns.cr shows it. */
export const PAPAJOHNS_SINPE_NUMBER = "7300-7340";

export const SINPE_ID_KINDS = ["fisica", "juridica", "dimex"] as const;
export type SinpeIdKind = (typeof SINPE_ID_KINDS)[number];

export const SINPE_ID_LABEL: Record<SinpeIdKind, string> = {
  fisica: "Cédula física",
  juridica: "Cédula jurídica",
  dimex: "DIMEX",
};

export const SINPE_ID_PLACEHOLDER: Record<SinpeIdKind, string> = {
  fisica: "1-2345-6789",
  juridica: "3-101-123456",
  dimex: "123456789012",
};

/**
 * The ID written the way Papa John's matches it, or `null` when it is not
 * one: a cédula física is nine digits sent as `0X-XXXX-XXXX`, a jurídica
 * `3-XXX-XXXXXX`, a DIMEX eleven or twelve digits.
 */
export function formatSinpeId(kind: SinpeIdKind, raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  if (kind === "fisica") {
    const nine = digits.length === 10 && digits.startsWith("0") ? digits.slice(1) : digits;
    if (nine.length !== 9) return null;
    return `0${nine[0]}-${nine.slice(1, 5)}-${nine.slice(5)}`;
  }
  if (kind === "juridica") {
    if (!/^3\d{8,9}$/.test(digits)) return null;
    return `3-${digits.slice(1, 4)}-${digits.slice(4)}`;
  }
  return /^\d{11,12}$/.test(digits) ? digits : null;
}
