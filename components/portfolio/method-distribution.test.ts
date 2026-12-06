import { describe, expect, it } from "vitest";

import type { PortfolioTransaction } from "@/types/portfolio";

import { methodDistribution } from "./method-distribution";

const method = (id: string, name: string): PortfolioTransaction["investmentMethod"] =>
  ({ id, name, monthlyRoi: "0.7000" }) as PortfolioTransaction["investmentMethod"];

const buy = (
  id: string,
  m: PortfolioTransaction["investmentMethod"],
  currentValue: string,
  status: PortfolioTransaction["status"] = "approved"
): PortfolioTransaction =>
  ({ id, type: "buy", status, currentValue, investmentMethod: m }) as PortfolioTransaction;

describe("methodDistribution", () => {
  const core = method("m1", "Index core");
  const crypto = method("m2", "Crypto");

  it("splits what is held by method, biggest first, with each one's positions", () => {
    const shares = methodDistribution([buy("a", crypto, "250"), buy("b", core, "500"), buy("c", core, "250")]);
    expect(shares.map((s) => [s.name, s.value, s.share, s.positions])).toEqual([
      ["Index core", 750, 0.75, 2],
      ["Crypto", 250, 0.25, 1],
    ]);
  });

  it("leaves out pending money, withdrawals and a buy drained to nothing", () => {
    const withdrawal = { ...buy("w", core, "100"), type: "withdrawal" } as PortfolioTransaction;
    const shares = methodDistribution([
      buy("a", core, "400"),
      buy("p", crypto, "900", "pending"),
      buy("d", crypto, "0", "closed"),
      withdrawal,
    ]);
    expect(shares).toEqual([{ methodId: "m1", name: "Index core", value: 400, share: 1, positions: 1, monthlyRoi: 0.7 }]);
  });

  it("is empty with nothing held", () => {
    expect(methodDistribution([])).toEqual([]);
  });
});
