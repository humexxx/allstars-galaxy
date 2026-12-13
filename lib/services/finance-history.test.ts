import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import { confirmationsOf, historyOwner, snapshotsOf } from "./finance-history";

const USER_ID = "22222222-2222-2222-2222-222222222222";
const PLAN_ID = "11111111-1111-1111-1111-111111111111";

const render = (owned: ReturnType<typeof snapshotsOf>): { sql: string; params: unknown[] } =>
  new PgDialect().sqlToQuery(owned);

describe("history ownership", () => {
  it("finds the main plan in the statement, with no lookup before it", async () => {
    const owner = await historyOwner(USER_ID);
    expect(owner).toEqual({ userId: USER_ID });

    const query = render(snapshotsOf(owner));
    expect(query.sql).toContain('"finance_plan_snapshots"."user_id" = $1');
    expect(query.sql).toContain('"finance_plan_snapshots"."user_id" is null');
    expect(query.sql).toMatch(/"plan_id" in \(select "finance_plans"\."id" from "finance_plans" where .*"user_id" = \$2 and .*"is_main"\)/);
    expect(query.params).toEqual([USER_ID, USER_ID]);
  });

  it("takes a main plan the caller already holds", () => {
    const query = render(confirmationsOf({ userId: USER_ID, mainPlanId: PLAN_ID }));
    expect(query.sql).toContain('"finance_plan_confirmations"."plan_id" = $2');
    expect(query.params).toEqual([USER_ID, PLAN_ID]);
  });

  it("counts only the user's own rows when there is no main plan", () => {
    const query = render(snapshotsOf({ userId: USER_ID, mainPlanId: null }));
    expect(query.sql).toBe('"finance_plan_snapshots"."user_id" = $1');
  });
});
