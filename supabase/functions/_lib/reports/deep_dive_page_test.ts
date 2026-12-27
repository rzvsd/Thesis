// The shared Deep Dive page helpers: loading rules and the render/fallback choice.
import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.13";
import { memoryArtifactReader } from "./artifacts.ts";
import { loadDeepDive, renderDeepDivePage } from "./deep_dive_page.ts";
import { READER_CSP, READER_V2_CSP, readerHtml } from "./share_reader.ts";
import { sampleInstitutionalReport } from "./testdata/editorial_institutional.ts";
import type { CompanyFiling } from "../sec/filings.ts";
import type { FactPack } from "./deep_dive_v2/fact_pack.ts";
import { sampleApplePack, sampleReport } from "./deep_dive_v2/testdata_pack.ts";
import type { AnalysisReport, ReportRecord } from "./types.ts";

const RECORD: ReportRecord = {
  id: "r-1",
  jobId: "job-1",
  type: "deep_dive",
  ticker: "AAPL",
  schemaVersion: "2.0",
  artifactKey: "deep_dive/r-1.json",
  createdAt: "2026-03-30T09:31:00.000Z",
  isCurrent: true,
};

const issuer = {
  getSupportedTicker: () => Promise.resolve({ companyName: "Apple Inc.", exchange: "NASDAQ" }),
  fetchStructuralContext: () => Promise.resolve(undefined),
};

Deno.test("loadDeepDive: deep_dive rows with a valid artifact only; read errors count as missing", async () => {
  const good = memoryArtifactReader({ [RECORD.artifactKey]: sampleInstitutionalReport("job-1", "r-1") });
  assertEquals((await loadDeepDive(good, RECORD))?.report_id, "r-1");
  assertEquals(await loadDeepDive(good, undefined), undefined);
  assertEquals(await loadDeepDive(good, { ...RECORD, type: "market_pulse" }), undefined);
  assertEquals(await loadDeepDive(memoryArtifactReader({}), RECORD), undefined);
  const bad = memoryArtifactReader({ [RECORD.artifactKey]: { report_id: "r-1", type: "deep_dive" } });
  assertEquals(await loadDeepDive(bad, RECORD), undefined);
  assertEquals(await loadDeepDive(() => Promise.reject(new Error("storage down")), RECORD), undefined);
});

Deno.test("renderDeepDivePage: v2 under READER_V2_CSP, editorial under READER_CSP when v2 throws", async () => {
  const report = sampleInstitutionalReport("job-1", "r-1") as unknown as AnalysisReport;
  const read = () => Promise.resolve(undefined);
  const v2 = await renderDeepDivePage({ readArtifact: read, issuer }, "r-1", report, {
    downloadUrl: "https://d",
  });
  assertEquals([v2.csp, v2.fallback], [READER_V2_CSP, false]);
  assertStringIncludes(v2.body, "<title>Apple Inc. Deep Dive</title>");

  const throwing = {
    readArtifact: read,
    issuer,
    renderV2: () => {
      throw new Error("boom");
    },
  };
  const orig = console.error;
  console.error = () => {};
  try {
    const fb = await renderDeepDivePage(throwing, "r-1", report, { downloadUrl: "https://d" });
    assertEquals([fb.csp, fb.fallback], [READER_CSP, true]);
    assertStringIncludes(fb.body, '<a href="https://d"');
    const fbEmbed = await renderDeepDivePage(throwing, "r-1", report, {
      downloadUrl: "https://d",
      embed: true,
    });
    assertEquals(fbEmbed.body.includes("https://d"), false);
    assertEquals(fbEmbed.body.includes("Get the Thesis app"), false);
  } finally {
    console.error = orig;
  }
});

Deno.test("the page says when the company has published since, from what is known on the day it is opened", async () => {
  // The figures were read on 8 May 2026, from the report of 7 May.
  const pack = sampleApplePack();
  Object.assign(pack.latest_filing!, { filing_date: "2026-05-07", form: "10-Q" });
  pack.retrieved_at = "2026-05-08T10:00:00Z";
  // A copy for a second reader carries a later day of its own.
  const report = {
    ...sampleReport(pack),
    sample: false,
    generated_at: "2026-09-01T10:00:00Z",
  } as AnalysisReport;
  const line = async (
    now: string,
    kept?: { newest: string; read: string } | "down",
    on = report,
  ): Promise<string | undefined> => {
    const deps = {
      readArtifact: () => Promise.resolve(undefined),
      issuer,
      now: () => new Date(now),
      filings: () =>
        kept === "down" ? Promise.reject(new Error("database down")) : Promise.resolve(
          kept && {
            filingsFetchedAt: kept.read,
            filings: [
              { form: "8-K", accepted_at: "2026-12-01T21:00:00Z" },
              { form: "10-Q", accepted_at: kept.newest },
            ] as CompanyFiling[],
          },
        ),
    };
    const { body } = await renderDeepDivePage(deps, "r-1", on, { downloadUrl: "https://d" });
    assertEquals(body.includes("1 Sep 2026"), false);
    return /<p class="older" role="note">([^<]*)</.exec(body)?.[1];
  };
  const made = "This Deep Dive was made on 8 May 2026. The company ";
  const same = "2026-05-07T20:05:00Z";
  assertEquals(await line("2026-05-09T00:00:00Z", { newest: same, read: "2026-05-09T00:00:00Z" }), undefined);
  assertEquals(await line("2026-06-20T00:00:00Z"), undefined);
  assertEquals(
    await line("2026-08-10T00:00:00Z", { newest: "2026-08-06T20:05:00Z", read: "2026-08-10T00:00:00Z" }),
    `${made}published a newer report on 6 August 2026, which is not in it.`,
  );
  // Nothing is known of today.
  for (const kept of [undefined, "down", { newest: same, read: "2026-05-09T00:00:00Z" }] as const) {
    assertEquals(
      await line("2027-05-08T00:00:00Z", kept),
      `${made}has probably published a newer report since.`,
    );
  }
  // The list was read this week, and the company is late.
  assertEquals(await line("2026-10-08T00:00:00Z", { newest: same, read: "2026-10-07T00:00:00Z" }), undefined);

  // The newest report was out when the Deep Dive was made, but its numbers were not.
  const late = structuredClone(report) as unknown as { fact_pack: FactPack };
  late.fact_pack.latest_filing!.period_label = "2026-Q1";
  late.fact_pack.newer_report = { form: "10-Q", filing_date: "2026-08-06", period_end: "2026-06-30" };
  assertEquals(
    await line("2026-08-20T00:00:00Z", undefined, late as unknown as AnalysisReport),
    "This Deep Dive looks at Q1 2026. The company published a newer report on 6 August 2026, but its numbers were not at the SEC yet.",
  );
});

Deno.test("readerHtml: a null download link leaves only the notice in the banner", () => {
  const page = "<html><head></head><body><p>x</p></body></html>";
  assertStringIncludes(readerHtml(page, "https://d"), "Get the Thesis app");
  const embed = readerHtml(page, null);
  assertEquals(embed.includes("Get the Thesis app"), false);
  assertStringIncludes(embed, "Thesis is research, not financial advice.");
});
