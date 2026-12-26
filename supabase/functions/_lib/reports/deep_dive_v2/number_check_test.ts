import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.13";
import type { CheckedFigure } from "../../figure_check/types.ts";
import { readReportFacts } from "./adapter.ts";
import { derive } from "./derive.ts";
import type { FactPack } from "./fact_pack.ts";
import { readCheck } from "./number_check.ts";
import { renderDeepDiveV2 } from "./render.ts";
import { sampleApplePack, sampleCheck, sampleReport } from "./testdata_pack.ts";

const OPTS = { downloadUrl: "https://example.com" };
const text = (html: string) =>
  html.replace(/<style>[\s\S]*?<\/style>|<script[\s\S]*?<\/script>|<[^>]+>/g, " ").replace(/&#39;/g, "'")
    .replace(/\s+/g, " ");
const YEAR = sampleApplePack().annual.at(-1)!.fiscal_year;

const page = (pack: Partial<FactPack>) =>
  renderDeepDiveV2(sampleReport({ ...sampleApplePack(), ...pack }), OPTS);

const MARK = 'class="open-mark"';
const after = (html: string, words: string) =>
  html.slice(html.indexOf(words) + words.length).startsWith("<span " + MARK);

Deno.test("the end of the page says how many numbers were checked, with links to the reports", () => {
  const { html, problems } = page({
    check: sampleCheck([
      { period: `${YEAR}-FY`, field: "revenue", status: "same" },
      { period: `${YEAR}-FY`, field: "free_cash_flow", status: "worked_out" },
      { period: "2019-FY", field: "stock_comp", status: "not_found" },
    ]),
  });
  assertEquals(problems, []);
  const footer = html.slice(html.indexOf("<footer>"));
  const shown = text(footer);
  assertStringIncludes(shown, "41 of 44 numbers checked against the printed report : yearly report to ");
  assertEquals(
    footer.match(/<a href="https:\/\/www\.sec\.gov\/Archives\/[^"]+" rel="noopener">/g)?.length,
    2,
  );
  assertStringIncludes(shown, "1 of them is worked out from printed amounts");
  assert(!shown.includes("Left out") && !shown.includes("were not checked"));
  // Nothing at the top. No mark, so no words about it: pay in shares is not a number of the page.
  assertEquals(html.split("41 of 44").length, 2);
  assertEquals([html.includes(MARK), shown.includes("could not confirm")], [false, false]);
  assert(!/not checked/i.test(text(html)));
});

Deno.test("a number we could not confirm has a small mark right after it, at the top and in the tables", () => {
  const { html } = page({
    check: sampleCheck([
      { period: `${YEAR}-FY`, field: "revenue", status: "same" },
      { period: `${YEAR}-FY`, field: "operating_income", status: "not_found" },
      { period: `${YEAR - 1}-FY`, field: "free_cash_flow", status: "not_found" },
      { period: `${YEAR - 2}-FY`, field: "short_term_investments", status: "not_found" },
    ]),
  });
  const hero = html.slice(0, html.indexOf("</header>"));
  assertEquals(
    [...hero.matchAll(/<div class="l">([^<]+)<\/div><div class="v">[^<]+<span class="open-mark"/g)].map((x) =>
      x[1]
    ),
    ["Operating margin"],
  );
  // The card of changes, and the cells of that number in every table: two of margins and the full one.
  assert(after(html, "<b>Operating margin 32.0%"));
  assertEquals(
    [...html.matchAll(/<td data-l="Operating( margin)?">[^<]+<span class="open-mark"/g)].length,
    3,
  );
  assertEquals([...html.matchAll(/<td data-l="Free cash flow">[^<]+<span class="open-mark"/g)].length, 2);
  // Cash with short-term investments in the full table, cash and net cash in their own.
  assertEquals([...html.matchAll(/<td data-l="(Cash|Net cash)">[^<]+<span class="open-mark"/g)].length, 3);
  // A mark says what it means to who cannot see it.
  assertEquals(
    html.split(MARK).length,
    html.split('role="img" aria-label="not confirmed" title="We could not').length,
  );
  assertStringIncludes(
    text(html.slice(html.indexOf("<footer>"))),
    "! = we could not confirm this number in the company's printed report.",
  );
  // None in the drawings, in running text or in the data of the page.
  assert(!html.includes("\uE000"));
});

Deno.test("a figure that differs is nowhere on the page, and the end says both amounts", () => {
  const base = sampleApplePack();
  const annual = base.annual.map((row) => {
    if (row.fiscal_year !== YEAR) return row;
    const { short_term_investments: _a, cash: _b, eps_diluted: _c, ...kept } = row;
    return { ...kept, left_out: ["short_term_investments", "eps_diluted", "cash"] };
  });
  const figures: CheckedFigure[] = [{
    period: `${YEAR}-FY`,
    field: "short_term_investments",
    status: "different",
    ours: 5e9,
    printed: 7e9,
    label: "Marketable securities",
  }];
  const counts = { shown: 43, checked: 41, worked_out: 0, left_out: 1 };
  const pack = { ...base, annual, check: sampleCheck(figures, { counts }) };
  const d = derive(readReportFacts(sampleReport(pack)).annual, []);
  // Profit divided by shares is not the printed figure.
  assertEquals([d.cash.at(-1), d.netCash.at(-1), d.eps.at(-1)], [null, null, null]);
  assert(d.cash.at(-2) !== null && d.eps.at(-2) !== null);
  const shown = text(page(pack).html);
  assertStringIncludes(
    shown,
    `Left out, because the report prints another amount: short-term investments ${YEAR} ($5.0B in our data, $7.0B in the report).`,
  );
  assertStringIncludes(shown, `Left out for fiscal ${YEAR}, because a number differs from the report:`);
});

Deno.test("many numbers left out stay one sentence", () => {
  const figures = [2025, 2024, 2023, 2022, 2021, 2020].map((year): CheckedFigure => ({
    period: `${year}-FY`,
    field: "dividends",
    status: "different",
    why: "x",
  }));
  assertStringIncludes(
    text(page({ check: sampleCheck(figures) }).html),
    "Left out, because the report or our own sums do not agree: dividends 2025, dividends 2024, dividends 2023, " +
      "dividends 2022 and 2 other numbers.",
  );
});

Deno.test("a Deep Dive that was not checked says so plainly, once, at the end", () => {
  const { html } = page({ check: sampleCheck([], { done: false, why: "sec_refused", reports: [] }) });
  const shown = text(html);
  assertStringIncludes(
    shown,
    "The numbers in this Deep Dive were not checked against the company's printed report.",
  );
  assertStringIncludes(shown, "The SEC did not let us open the report.");
  assertEquals(shown.split("not checked").length, 2);
  assert(!shown.includes("41 of 44") && !html.includes(MARK));
});

Deno.test("a report made before the check says nothing about it", () => {
  const { html } = page({});
  assert(!html.includes('class="checked') && !html.includes(MARK));
});

Deno.test("a broken check draws nothing, and only links to the SEC are kept", () => {
  for (const raw of [null, 1, [], {}, { figures: "x", counts: {} }]) assertEquals(readCheck(raw), null);
  const bad = { ...sampleCheck([]).reports[0], url: "javascript:alert(1)" };
  const other = { ...sampleCheck([]).reports[0], url: "https://example.com/Archives/" };
  assertEquals(readCheck({ ...sampleCheck([]), reports: [bad, other, null] })?.reports, []);
  assertEquals(
    readCheck({ ...sampleCheck([]), figures: [{ period: "<b>", field: "revenue", status: "same" }, 3] })
      ?.figures,
    [],
  );
});
