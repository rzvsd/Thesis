// Links a reader can open. Stored reports name the address the data was read from, and for some sources that is a
// machine address: it opens as raw data in a browser (phone test, 2026-12-23: the SEC source of the Pulse). What is
// stored stays as it is; a report on its way to a reader gets the page of the same source for people.
import { fundPricesOn } from "../store/fund_prices.ts";
import type { ArtifactReader } from "./artifacts.ts";
import { withoutFunds } from "./fund_rows.ts";

const LINK_FIELDS = new Set(["url", "source_url"]);

/** The filing itself on sec.gov: its list of documents. */
export function filingPage(cik: string, accession: string): string {
  return `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${
    accession.replaceAll("-", "")
  }/${accession}-index.htm`;
}

/**
 * The page for people behind a machine address of an official source. Any other link is returned as it is. Undefined
 * for FRED: we read nothing from it (docs/rebuild/DECISIONS.md D8). Only the jobs' test numbers name it, so its page
 * shows other numbers than the report, or does not exist (phone test, 2026-12-23: the source of XLV).
 */
export function readableLink(link: string): string | undefined {
  const url = URL.canParse(link) ? new URL(link) : undefined;
  if (!url) return link;
  const path = url.pathname;
  switch (url.hostname) {
    case "data.sec.gov": {
      const cik = path.match(/CIK(\d{10})/)?.[1];
      return cik
        ? `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${cik}&owner=exclude&count=40`
        : "https://www.sec.gov/search-filings";
    }
    case "api.bls.gov": {
      const series = path.match(/\/timeseries\/data\/(\w+)/)?.[1];
      return series ? `https://data.bls.gov/timeseries/${series}` : "https://www.bls.gov/data/";
    }
    case "apps.bea.gov":
      // The one BEA number in the reports is real GDP.
      return path.startsWith("/api/") ? "https://www.bea.gov/data/gdp/gross-domestic-product" : link;
    case "api.eia.gov": {
      const oil = path.match(/\/seriesid\/PET\.(\w+)\.([DWMA])$/);
      return oil
        ? `https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?n=PET&s=${oil[1]}&f=${oil[2]}`
        : "https://www.eia.gov/";
    }
    case "api.worldbank.org": {
      const [, country, indicator] = path.match(/\/country\/(\w+)\/indicator\/([\w.]+)/) ?? [];
      if (!indicator) return "https://data.worldbank.org/";
      const place = country === "USA" ? "US" : country;
      return `https://data.worldbank.org/indicator/${indicator}${
        place.length === 2 ? `?locations=${place}` : ""
      }`;
    }
    case "fred.stlouisfed.org":
      return undefined;
    case "home.treasury.gov":
      return path.endsWith("/interest-rates/pages/xml")
        ? "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve"
        : link;
    default:
      return link;
  }
}

/** A copy of [body] in which every `url` and `source_url` opens a page for people, or is left out. */
export function withReadableLinks(body: unknown): unknown {
  if (Array.isArray(body)) return body.map(withReadableLinks);
  if (typeof body !== "object" || body === null) return body;
  return Object.fromEntries(
    Object.entries(body)
      .map(([key, value]) => [
        key,
        typeof value === "string" && LINK_FIELDS.has(key) ? readableLink(value) : withReadableLinks(value),
      ])
      .filter(([, value]) => value !== undefined),
  );
}

/** Reads a stored report for a reader (app, web page, PDF), never for a job that works with its sources. */
export function forReaders(read: ArtifactReader): ArtifactReader {
  return async (artifactKey) => {
    const body = await read(artifactKey);
    return withReadableLinks(fundPricesOn() ? body : withoutFunds(body));
  };
}
