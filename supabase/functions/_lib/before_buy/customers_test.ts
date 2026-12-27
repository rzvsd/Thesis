// The companies are made up; the sentences are of the kinds found in real reports.
import { assertEquals } from "jsr:@std/assert@1.0.13";
import { customersIn as read } from "./customers.ts";

const customersIn = (html: string, text: string, end = "2026-12-31") => read(html, text, end);

const context = (id: string, year: number, members: Record<string, string>, months = 12) =>
  `<xbrli:context id="${id}"><xbrli:entity><xbrli:segment>${
    Object.entries(members).map(([axis, member]) =>
      `<xbrldi:explicitMember dimension="${axis}">${member}</xbrldi:explicitMember>`
    ).join("")
  }</xbrli:segment></xbrli:entity><xbrli:period><xbrli:startDate>${year}-${
    months === 12 ? "01" : "10"
  }-01</xbrli:startDate><xbrli:endDate>${year}-12-31</xbrli:endDate></xbrli:period></xbrli:context>`;
const share = (id: string, printed: string) =>
  `<ix:nonFraction unitRef="number" contextRef="${id}" scale="-2" name="us-gaap:ConcentrationRiskPercentage1" id="f1">${printed}</ix:nonFraction>`;
const of = (customer: string, base = "us-gaap:SalesRevenueNetMember") => ({
  "srt:MajorCustomersAxis": customer,
  "us-gaap:ConcentrationRiskByBenchmarkAxis": base,
  "us-gaap:ConcentrationRiskByTypeAxis": "us-gaap:CustomerConcentrationRiskMember",
});

Deno.test("customers: the marked shares of the newest year, largest first, and those of the year before", () => {
  const html = [
    context("b", 2026, of("acme:CustomerBMember")),
    context("a", 2026, of("acme:CustomerAMember")),
    context("old", 2025, of("acme:CustomerCMember")),
    share("b", "14"),
    share("a", "22"),
    share("old", "<span>12</span>"),
  ].join("");
  assertEquals(customersIn(html, ""), {
    shares: [{ percent: 22, who: "Customer A" }, { percent: 14, who: "Customer B" }],
    before: [{ percent: 12, who: "Customer C" }],
    none: false,
    from: "marked",
  });
});

Deno.test("customers: unpaid bills, groups, parts of the company and single quarters do not count", () => {
  const html = [
    context("bills", 2026, of("acme:CustomerAMember", "us-gaap:AccountsReceivableMember")),
    context("group", 2026, of("acme:TenLargestCustomersMember")),
    context("part", 2026, {
      ...of("acme:CustomerAMember"),
      "us-gaap:StatementBusinessSegmentsAxis": "acme:ChipsMember",
    }),
    context("quarter", 2026, of("acme:CustomerAMember"), 3),
    ...["bills", "group", "part", "quarter"].map((id) => share(id, "40")),
  ].join("");
  assertEquals(customersIn(html, "").from, null);
});

Deno.test("customers: a share marked with a segment counts when the words say it is of all sales", () => {
  const html = context("a", 2026, {
    ...of("acme:CustomerTwoMember"),
    "us-gaap:StatementBusinessSegmentsAxis": "acme:ChipsMember",
  }) + share("a", "22");
  const said = "Sales to one direct customer represented 22% of total revenue, all from Chips.";
  assertEquals(customersIn(html, said).shares, [{ percent: 22, who: "Customer Two" }]);
  assertEquals(customersIn(html, "One customer represented 22% of the revenue of Chips.").from, null);
});

Deno.test("customers: shares of earlier years only are not this year's", () => {
  const html = context("a", 2025, of("acme:CustomerAMember")) + share("a", "18");
  assertEquals(customersIn(html, "").from, null);
});

Deno.test("customers: a sentence that gives the share of one customer", () => {
  const answer = (text: string) => {
    const { shares, from } = customersIn("", text);
    return from === "sentence" ? shares : null;
  };
  assertEquals(
    answer(
      "In fiscal year 2026, sales to one direct customer represented 22% of total revenue, all in Compute.",
    ),
    [{ percent: 22, who: "one direct customer" }],
  );
  assertEquals(
    answer("One customer represented 16% of revenue and the other customer represented 26% of revenue."),
    null,
    "two shares in one sentence",
  );
  assertEquals(answer("In fiscal year 2024, one customer accounted for 17% of total revenues."), null, "old");
  assertEquals(
    answer(
      "Walmart Inc. and its affiliates accounted for approximately 15% of our net sales. It is our largest customer.",
    ),
    null,
    "the word customer stands in another sentence, so we do not take it",
  );
  assertEquals(
    answer(
      "Our largest customer, Walmart Inc. and its affiliates, accounted for 16% of consolidated net sales in 2026.",
    )?.[0]?.percent,
    16,
  );
  assertEquals(
    answer("One customer could account for 20% of our revenue if the merger closes."),
    null,
    "a maybe",
  );
  assertEquals(answer("One customer accounted for 31% of accounts receivable."), null, "unpaid bills");
  assertEquals(
    answer("Sales to customers in China accounted for 18% of net sales."),
    null,
    "a country is not a customer",
  );
});

Deno.test("customers: a sentence about several customers is not the share of one", () => {
  for (
    const sentence of [
      "Two customers accounted for 35% of total revenues in 2026.",
      "Our ten largest customers accounted for 48% of net sales.",
      "Three distributors represented 41% of our net sales to customers in 2026.",
      "Walmart and Target accounted for 35% of net sales to customers in 2026.",
      "Revenue from Two Customers represented 35% of total revenue.",
    ]
  ) assertEquals(customersIn("", sentence).shares, [], sentence);
  assertEquals(
    customersIn("", "Walmart Inc. and its affiliates accounted for 15% of net sales to customers in 2026.")
      .shares.map((
        one,
      ) => one.percent),
    [15],
  );
});

Deno.test("customers: a report that says no customer is that large", () => {
  for (
    const text of [
      "No single customer accounted for 10% or more of our net sales in 2026, 2025 or 2024.",
      "We did not have any customer that represented more than 10 percent of revenues.",
      "None of our customers accounted for more than 10% of total revenue.",
      "Sales to any single customer did not exceed 10% of our revenue.",
    ]
  ) {
    const answer = customersIn("", text);
    assertEquals([answer.none, answer.shares.length, answer.quote], [true, 0, text], text);
  }
  assertEquals(
    customersIn("", "No customer accounted for more than 10% of accounts receivable.").none,
    false,
  );
});

Deno.test("customers: a report that says nothing about them", () => {
  assertEquals(customersIn("<p>We sell chairs.</p>", "We sell chairs.\nCustomers like them."), {
    shares: [],
    before: [],
    none: false,
    from: null,
  });
});
