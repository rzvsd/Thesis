import { assertEquals } from "jsr:@std/assert@1.0.13";
import { memoryArtifactReader } from "./artifacts.ts";
import { filingPage, forReaders, readableLink } from "./readable_links.ts";

Deno.test("a machine address of an official source becomes its page for people", () => {
  const apple =
    "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=0000320193&owner=exclude&count=40";
  const pages: Record<string, string> = {
    "https://data.sec.gov/submissions/CIK0000320193.json": apple,
    "https://data.sec.gov/api/xbrl/companyfacts/CIK0000320193.json": apple,
    "https://data.sec.gov/submissions/": "https://www.sec.gov/search-filings",
    "https://api.bls.gov/publicAPI/v2/timeseries/data/CUUR0000SA0":
      "https://data.bls.gov/timeseries/CUUR0000SA0",
    "https://apps.bea.gov/api/data/": "https://www.bea.gov/data/gdp/gross-domestic-product",
    "https://api.eia.gov/v2/seriesid/PET.RWTC.D":
      "https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?n=PET&s=RWTC&f=D",
    "https://api.worldbank.org/v2/country/USA/indicator/NY.GDP.MKTP.KD.ZG":
      "https://data.worldbank.org/indicator/NY.GDP.MKTP.KD.ZG?locations=US",
    "https://api.worldbank.org/v2/country/DEU/indicator/NY.GDP.MKTP.KD.ZG":
      "https://data.worldbank.org/indicator/NY.GDP.MKTP.KD.ZG",
    "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml?data=daily_treasury_rates":
      "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve",
  };
  for (const [machine, page] of Object.entries(pages)) {
    assertEquals(readableLink(machine), page);
    assertEquals(readableLink(page), page);
  }
});

Deno.test("every other link stays as it is", () => {
  for (
    const link of [
      "https://www.sec.gov/Archives/edgar/data/320193/000032019326000020/aapl-20260627.htm",
      "https://apps.bea.gov/iTable/",
      "not a link",
      "",
    ]
  ) assertEquals(readableLink(link), link);
});

Deno.test("a reader gets readable links at any depth, and the stored report is not changed", async () => {
  const machine = "https://data.sec.gov/submissions/CIK0000320193.json";
  const stored = {
    report_id: "r",
    sections: [{ evidence: [{ url: machine, excerpt: machine, count: 3 }], note: null }],
    digest: { source_url: machine },
  };
  const before = structuredClone(stored);
  const read = forReaders(memoryArtifactReader({ k: stored }));
  const page = readableLink(machine);
  assertEquals(await read("k"), {
    report_id: "r",
    sections: [{ evidence: [{ url: page, excerpt: machine, count: 3 }], note: null }],
    digest: { source_url: page },
  });
  assertEquals(stored, before);
  assertEquals(await read("missing"), undefined);
});

Deno.test("a test number does not claim a source", async () => {
  const xlv = "https://fred.stlouisfed.org/series/XLV";
  assertEquals(readableLink(xlv), undefined);
  const read = forReaders(
    memoryArtifactReader({ k: { label: "XLV", source: { name: "FRED XLV", source_url: xlv } } }),
  );
  assertEquals(await read("k"), { label: "XLV", source: { name: "FRED XLV" } });
});

Deno.test("the page of one filing", () => {
  assertEquals(
    filingPage("0000320193", "0001140361-26-048649"),
    "https://www.sec.gov/Archives/edgar/data/320193/000114036126048649/0001140361-26-048649-index.htm",
  );
});
