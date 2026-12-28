import { assertEquals } from "jsr:@std/assert@1.0.13";
import { fallingCompany } from "../../../_lib/autopsy/testing.ts";
import type { ProductId } from "../../../_lib/billing/products.ts";
import type { CompanyResult } from "../../../_lib/sec/company.ts";
import type { HeldDive } from "../../../_lib/what_changed/dives.ts";
import { ctx, jsonRequest } from "../../../_lib/store/testing.ts";
import { noLimit } from "../user/http.ts";
import { whatChangedRoutes } from "./what_changed.ts";

const dive = (period: string): HeldDive => ({
  ticker: "SMPL",
  period,
  report_id: `r-${period}`,
  got_at: "2026-09-14T10:00:00.000Z",
  paid: true,
});
const listed = {
  kind: "found",
  name: "SAMPLE CORP",
  exchange: "NYSE",
  stale: false,
  row: fallingCompany(),
} as unknown as CompanyResult;

async function ask(
  periods: string[],
  { product = null, company = listed, ticker = "smpl" }: {
    product?: ProductId | null | "refused";
    company?: CompanyResult;
    ticker?: string;
  } = {},
) {
  const res = await whatChangedRoutes(() => ({
    limit: noLimit,
    company: () => Promise.resolve(company),
    unlisted: () => Promise.resolve(undefined),
    heldDives: () => Promise.resolve(periods.map(dive)),
    soldAs: () => Promise.resolve(product),
  }))[0].handler(ctx(jsonRequest("GET", "/x"), { userId: "u1", params: { ticker } }));
  return { status: res.status, body: await res.json() };
}

Deno.test("what changed: against a newer report, without saying which warning is new", async () => {
  const { status, body } = await ask(["2025-FY"], { product: "deep_dive_update_quarter" });
  assertEquals([status, body.data], [200, {
    ticker: "SMPL",
    company: "Sample",
    update: {
      before: { period: "2025-FY", report_id: "r-2025-FY", got_at: "2026-09-14T10:00:00.000Z", paid: true },
      after: { period: "2026-Q3", filed: "2026-11-15", report_id: null },
      changes: [{
        key: "new_warnings",
        tone: "warning",
        text: "Four new warning signs appeared that weren’t there before.",
      }],
      product: "deep_dive_update_quarter",
      available: true,
    },
    sec_unavailable: false,
  }]);
});

Deno.test("what changed: with the newer Deep Dive come the numbers, and nothing is sold", async () => {
  const { body } = await ask(["2025-FY", "2026-Q3"], { product: "deep_dive" });
  const { after, changes, product } = body.data.update;
  assertEquals([after.report_id, product], ["r-2026-Q3", null]);
  assertEquals(changes[0].detail.startsWith("Sales fell 10% in a year. Profit fell 33% in a year."), true);
});

Deno.test("what changed: nothing to show, not for sale now, unknown company and bad symbol", async () => {
  assertEquals((await ask([])).body, { data: { ticker: "SMPL", update: null } });
  assertEquals((await ask(["2026-Q3"])).body.data.update, null);
  const refused = (await ask(["2026-Q2"], { product: "refused" })).body.data.update;
  assertEquals([refused.product, refused.available], [null, false]);
  assertEquals((await ask(["2026-Q2"], { company: { kind: "unknown" } })).status, 404);
  assertEquals((await ask(["2026-Q2"], { ticker: "not a symbol" })).status, 422);
});
