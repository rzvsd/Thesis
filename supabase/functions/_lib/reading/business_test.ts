import { assertEquals } from "jsr:@std/assert@1.0.13";
import { businessPart, readBusiness } from "./business.ts";

const SELLS =
  "We make and sell potash, which farmers spread on their fields, and we sell it to dealers in 12 countries.";
const ONE = "In 2025, one customer, Farm Supply Inc., was 34% of our net sales.";
const REPORT = [
  "Item 1. Business",
  "Item 1A. Risk Factors",
  "Item 2. Properties",
  "Item 1. Business",
  SELLS,
  ONE,
  "We dig it out of our own mines and send it by train. ".repeat(40).trim(),
  "Item 1A. Risk Factors",
  "Prices may fall.",
  "Item 2. Properties",
].join("\n");
const answer = (value: unknown) => () => Promise.resolve(JSON.stringify(value));

Deno.test("the business part is the one with the text, not the table of contents", () => {
  assertEquals(businessPart(REPORT)?.includes("potash"), true);
  assertEquals(businessPart(REPORT)?.includes("Prices may fall"), false);
  assertEquals(businessPart("Item 1. Business\nItem 1A. Risk Factors"), undefined);
});

Deno.test("each point stands on a sentence of the report, without new numbers or praise", async () => {
  const read = await readBusiness(
    "X",
    REPORT,
    answer({
      sells: [
        { words: "Potash, a salt that feeds plants.", quote: SELLS },
        { words: "The best potash there is.", quote: SELLS },
        { words: "Fertiliser for corn.", quote: "We also sell fertiliser for corn to farmers in Iowa." },
      ],
      customers: [{ words: "Dealers in 40 countries.", quote: SELLS }],
      hangs_on: [{ words: "One customer pays for 34% of its sales.", quote: ONE }],
    }),
  );
  assertEquals(read, {
    sells: [{ words: "Potash, a salt that feeds plants.", quote: SELLS }],
    customers: [],
    hangs_on: [{ words: "One customer pays for 34% of its sales.", quote: ONE }],
  });
});

Deno.test("a finance business of its own that lends to its customers", async () => {
  const LENDS = "Our finance company gives farmers loans and leases for the spreaders that they buy from us.";
  const sells = [{ words: "Potash, a salt that feeds plants.", quote: SELLS }];
  const said = (lends: unknown) =>
    readBusiness("X", REPORT.replace(ONE, `${ONE}\n${LENDS}`), answer({ sells, lends }));
  const point = { words: "It lends farmers the money for its spreaders.", quote: LENDS };
  assertEquals((await said([point]))?.lends, point);
  // The sentence has to speak of lending, and has to be there.
  assertEquals((await said([{ ...point, quote: SELLS }]))?.lends, undefined);
  assertEquals((await said([]))?.lends, undefined);
});

Deno.test("nothing sure about what it sells is no answer", async () => {
  assertEquals(await readBusiness("X", REPORT, answer({ sells: [] })), null);
  assertEquals(await readBusiness("X", REPORT, () => Promise.resolve(null)), null);
  assertEquals(
    await readBusiness("X", "No such part.", answer({ sells: [{ words: "a", quote: SELLS }] })),
    null,
  );
});
