import { assertEquals } from "jsr:@std/assert@1.0.13";
import { insiderFilings, insiderTrades, jobName, readablePage } from "./insider_form.ts";
import { form4, submissionsOf } from "./insider_testdata.ts";

const CIK = "0000000042";

Deno.test("insider form: a purchase and a sale, with the job and never the name", () => {
  const xml = form4({
    title: "SVP, GC &amp; Secretary",
    planned: "1",
    trades: [["S", "2026-12-22", "2,480", "345.04"], ["P", "2026-12-21", "10.5", "340"]],
  });
  const trades = insiderTrades(xml, CIK);
  assertEquals(trades, [
    { side: "sold", on: "2026-12-22", job: "Head of legal", shares: 2480, price: 345.04, planned: true },
    { side: "bought", on: "2026-12-21", job: "Head of legal", shares: 10.5, price: 340, planned: true },
  ]);
  assertEquals(/Doe|MAIN STREET|0001/.test(JSON.stringify(trades)), false);
});

Deno.test("insider form: grants, options, gifts and tax are not trades", () => {
  const trades: Array<[string, string, string, string]> = ["A", "M", "F", "G", "C", "J", "D"]
    .map((code) => [code, "2026-12-22", "100", "10"]);
  assertEquals(insiderTrades(form4({ title: "CEO", trades }), CIK), []);
});

Deno.test("insider form: a missing, zero or impossible price is no price", () => {
  const xml = form4({
    title: "CFO",
    trades: [["S", "2026-12-22", "1", ""], ["S", "2026-12-22", "1", "0"], [
      "S",
      "2026-12-22",
      "1",
      "2110482",
    ]],
  });
  assertEquals(insiderTrades(xml, CIK).map((t) => t.price), [null, null, null]);
});

Deno.test("insider form: a report about another company, or by a mere big owner, holds nothing", () => {
  const trades: Array<[string, string, string, string]> = [["S", "2026-12-22", "5", "10"]];
  assertEquals(insiderTrades(form4({ title: "CEO", trades }), "0000000043"), []);
  assertEquals(insiderTrades(form4({ trades }), CIK), []);
  assertEquals(insiderTrades(form4({ director: "true", trades }), CIK)[0].job, "Board member");
  assertEquals(insiderTrades("<html>busy</html>", CIK), []);
});

Deno.test("insider form: a company with a new number at the SEC keeps the trades from before", () => {
  const [now, then] = ["0002115436", "0000034088"];
  const xml = form4({ title: "CEO", trades: [["S", "2026-05-05", "5", "10"]] });
  const issued = (cik: string) => xml.replace(/(<issuerCik>)\d+/, `$1${cik}`);
  assertEquals([now, then, CIK].map((cik) => insiderTrades(issued(cik), now).length), [1, 1, 0]);
  const listed = submissionsOf([["4", "0000034088-26-000004", "2026-05-06", "form4.xml"]]);
  Object.assign(listed.filings.recent, { cik: [then] });
  assertEquals(insiderFilings(listed, now, "2026-01-01").map((f) => f.url), [
    "https://www.sec.gov/Archives/edgar/data/34088/000003408826000004/form4.xml",
  ]);
});

Deno.test("insider form: jobs in everyday words", () => {
  const jobs: Record<string, string[]> = {
    "Chief executive (CEO)": [
      "PRESIDENT AND CEO",
      "Exec. Chairman, Pres, & CEO",
      "Chief Executive Officer",
      "CEO, Chair of Board",
      "CEO and Chief Investment Officer",
      "CHIEF EXECUTIVE OFF.",
    ],
    "Head of a division": [
      "CEO Worldwide Amazon Stores",
      "KFC Division CEO",
      "CEO - Beauty",
      "ceo, International",
    ],
    "Finance chief (CFO)": ["Senior Vice President,  CFO", "EVP, Chief Financial Officer"],
    "Chief operating officer (COO)": ["COO"],
    "Chair of the board": ["Executive Chair", "Co-Chairman", "Chairman of the Board"],
    "Head of legal": ["SVP, GC and Government Affairs", "EVP, Gen Counsel & Secretary"],
    "Head of accounting": ["Principal Accounting Officer", "SVP & Controller"],
    "Other top manager": [
      "Senior Vice President",
      "See Remarks",
      "",
      "Vice Chairman",
      "EVP, WW Chair, MedTech",
    ],
  };
  for (const [job, titles] of Object.entries(jobs)) {
    for (const title of titles) assertEquals(jobName(title), job, title);
  }
});

Deno.test("insider form: the list holds only Form 4 since the day, newest first, with the address of the file", () => {
  const submissions = submissionsOf([
    ["4", "0000000001-26-000001", "2026-01-05", "xslF345X06/form4.xml"],
    ["4/A", "0000000001-26-000002", "2026-02-05", "xslF345X06/form4.xml"],
    ["10-K", "0000000001-26-000003", "2026-02-06", "a.htm"],
    ["4", "0000000001-26-000004", "2026-03-05", "xslF345X06/wk-form4_1.xml"],
    ["4", "0000000001-25-000005", "2025-03-05", "xslF345X06/form4.xml"],
    ["4", "bad", "2026-03-06", "form4.xml"],
    ["4", "0000000001-26-000006", "2026-03-06", "old-paper.txt"],
  ]);
  const listed = insiderFilings(submissions, CIK, "2025-12-26");
  assertEquals(listed.map((f) => f.url), [
    "https://www.sec.gov/Archives/edgar/data/42/000000000126000004/wk-form4_1.xml",
    "https://www.sec.gov/Archives/edgar/data/42/000000000126000001/form4.xml",
  ]);
  assertEquals(
    readablePage(listed[1].url),
    "https://www.sec.gov/Archives/edgar/data/42/000000000126000001/xslF345X05/form4.xml",
  );
  assertEquals(insiderFilings(null, CIK, "2025-12-26"), []);
});
