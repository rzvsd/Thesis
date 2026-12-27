// What a company's bosses and board members bought and sold of its own shares, from one Form 4 (the report they owe the
// SEC within two business days). Only real purchases (code P) and sales (code S) count: grants, options, gifts and
// shares kept back for tax say nothing about what a boss thinks. A person's name, number and address are never kept:
// only the job.
import { numberBefore } from "./fact_pack/successors.ts";

export interface InsiderTrade {
  side: "bought" | "sold";
  // The day of the trade, YYYY-MM-DD.
  on: string;
  job: string;
  shares: number;
  // Dollars a share; null when the report gives none, or one that cannot be right.
  price: number | null;
  // Under a plan written in advance (SEC rule 10b5-1).
  planned: boolean;
}

export interface InsiderFiling {
  accession: string;
  filed: string;
  url: string;
}

// Berkshire Hathaway's dear share costs under a million dollars; a "price" above it is the whole amount, mistyped.
const MAX_PRICE = 1_000_000;

// The Form 4 reports in the SEC's list of a company's filings since `since` (YYYY-MM-DD), newest first. Corrections
// (4/A) are left out: most repeat the whole report, and would count its trades twice.
export function insiderFilings(submissions: unknown, cik10: string, since: string): InsiderFiling[] {
  const recent = (submissions as { filings?: { recent?: Record<string, unknown> } } | null)?.filings?.recent;
  const column = (name: string): unknown[] => {
    const value = recent?.[name];
    return Array.isArray(value) ? value : [];
  };
  const [forms, accessions, dates, documents, numbers] = [
    "form",
    "accessionNumber",
    "filingDate",
    "primaryDocument",
    "cik",
  ].map(column);
  const out: InsiderFiling[] = [];
  forms.forEach((form, i) => {
    const accession = String(accessions[i] ?? "");
    const filed = String(dates[i] ?? "");
    // "xslF345X06/form4.xml" is the page for people; the file itself lies one folder up.
    const file = String(documents[i] ?? "").split("/").pop() ?? "";
    if (form !== "4" || filed < since || !/^\d{10}-\d{2}-\d{6}$/.test(accession)) return;
    if (!/^[\w.-]+\.xml$/i.test(file)) return;
    out.push({
      accession,
      filed,
      url: `https://www.sec.gov/Archives/edgar/data/${Number(numbers[i] ?? cik10)}/${
        accession.replaceAll("-", "")
      }/${file}`,
    });
  });
  return out.sort((a, b) => b.filed.localeCompare(a.filed) || b.accession.localeCompare(a.accession));
}

// The same report as a page a person can read.
export function readablePage(xmlUrl: string): string {
  return xmlUrl.replace(/\/([^/]+)$/, "/xslF345X05/$1");
}

function blocks(xml: string, tag: string): string[] {
  return [...xml.matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "g"))].map((m) => m[1]);
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

// The text of the first `tag`, or of the <value> inside it.
function text(xml: string, tag: string): string {
  const inner = blocks(xml, tag)[0] ?? "";
  return (blocks(inner, "value")[0] ?? inner)
    .replace(/<[^>]*>/g, " ")
    .replace(/&(amp|lt|gt|quot|apos);/g, (_, name) => ENTITIES[name])
    .replace(/\s+/g, " ").trim();
}

const yes = (value: string) => value === "1" || value.toLowerCase() === "true";

function positive(value: string): number | null {
  const n = Number(value.replaceAll(",", ""));
  return value && Number.isFinite(n) && n > 0 ? n : null;
}

// Every purchase and sale in the report. Empty: none, a report about another company (a company's own list also holds
// what it reports as an owner of others), or by somebody who only owns a lot of shares.
export function insiderTrades(xml: string, cik10: string): InsiderTrade[] {
  const issuer = Number(text(xml, "issuerCik"));
  if (issuer !== Number(cik10) && issuer !== Number(numberBefore(cik10))) return [];
  const job = jobOf(blocks(xml, "reportingOwnerRelationship"));
  if (!job) return [];
  const planned = yes(text(xml, "aff10b5One"));
  const out: InsiderTrade[] = [];
  for (const row of blocks(xml, "nonDerivativeTransaction")) {
    const code = text(row, "transactionCode");
    const on = text(row, "transactionDate").slice(0, 10);
    const shares = positive(text(row, "transactionShares"));
    if ((code !== "P" && code !== "S") || !shares || !/^\d{4}-\d{2}-\d{2}$/.test(on)) continue;
    const price = positive(text(row, "transactionPricePerShare"));
    out.push({
      side: code === "P" ? "bought" : "sold",
      on,
      job,
      shares,
      price: price !== null && price <= MAX_PRICE ? price : null,
      planned,
    });
  }
  return out;
}

// One report can name several owners (a board member and their fund): the one with a job in the company counts.
function jobOf(relationships: string[]): string | undefined {
  const officer = relationships.find((r) => yes(text(r, "isOfficer")));
  if (officer !== undefined) return jobName(text(officer, "officerTitle"));
  return relationships.some((r) => yes(text(r, "isDirector"))) ? "Board member" : undefined;
}

const CEO = /\bceo\b|chief executive off(?:icer|\.)?/;
// What may stand before or after "CEO" when it means the whole company.
const WHOLE_COMPANY =
  /\b(?:co|founder|president|pres|chair(?:man|woman|person)?|executive|exec|interim|director|cob|bod|board|of|the|elect|and)\b|[^a-z]/g;

// The job in everyday words. Companies write the same job in many ways, and a title such as "CEO, International" is
// not the boss of the company.
export function jobName(title: string): string {
  const t = title.toLowerCase();
  const ceo = CEO.exec(t);
  if (ceo) {
    const before = t.slice(0, ceo.index);
    const after = t.slice(ceo.index + ceo[0].length);
    // "CEO and Chief Investment Officer" is still the CEO; "CEO of Pizza Hut" is not.
    const second = /^\s*(?:&|and\b)/.test(after);
    const rest = before + " " + (second ? "" : after);
    return rest.replace(WHOLE_COMPANY, "") === "" ? "Chief executive (CEO)" : "Head of a division";
  }
  if (/\bcfo\b|chief financial/.test(t)) return "Finance chief (CFO)";
  if (/\bcoo\b|chief operating/.test(t)) return "Chief operating officer (COO)";
  if (
    /^(?:co-?|executive |exec\.? )*chair(?:man|woman|person)?(?: of the board)?(?:\s*[,&].*)?$/.test(t.trim())
  ) return "Chair of the board";
  if (/\bgc\b|\bclo\b|gen(?:eral|\.)? counsel|chief legal|chief \w+ & legal/.test(t)) return "Head of legal";
  if (/accounting|\bcao\b|controller|comptroller/.test(t)) return "Head of accounting";
  return "Other top manager";
}
