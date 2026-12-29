import { assertEquals } from "jsr:@std/assert@1.0.13";
import { withoutShareValue } from "./share_value.ts";

Deno.test("a stored report is read without its value per share, and nothing else is lost", () => {
  const stored = {
    ticker: "KO",
    valuation: { fair_value_mid: 7.35 },
    visual_panels: [{ type: "range_band" }, { type: "timeline" }, { type: "valuation_bridge" }],
  };
  assertEquals<unknown>(withoutShareValue(stored), { ticker: "KO", visual_panels: [{ type: "timeline" }] });
  assertEquals(stored.valuation.fair_value_mid, 7.35);
  assertEquals([withoutShareValue(undefined), withoutShareValue(null)], [undefined, null]);
});

Deno.test("the chapter that argues from the value leaves too, in both of the older forms", () => {
  const chapters = {
    note: 1,
    sections: [{ section_id: "business" }, { section_id: "valuation_and_thesis_stance" }],
  };
  const memo = { sections: [{ section_id: "valuation" }, { section_id: "risks" }] };
  assertEquals<unknown>(withoutShareValue({ due_diligence: chapters, investment_memo: memo }), {
    due_diligence: { note: 1, sections: [{ section_id: "business" }] },
    investment_memo: { sections: [{ section_id: "risks" }] },
  });
  assertEquals<unknown>(withoutShareValue({ due_diligence: null }), { due_diligence: null });
});
