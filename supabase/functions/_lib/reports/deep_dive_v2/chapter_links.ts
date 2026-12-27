// Deep Dive 2.0 chapter 04, only for a Deep Dive that holds names of customers, suppliers or rivals. Pure TS (no Deno
// APIs).
import { esc } from "./format.ts";
import type { Chapter, Ctx } from "./story.ts";

export function links(c: Ctx): Chapter | null {
  const { short: S } = c;
  const names = c.f.relationships;
  if (!names.length) return null;
  return {
    id: "links",
    chip: "Customers & suppliers",
    src: "Names found when this Deep Dive was made",
    h2: "Customers, suppliers and rivals",
    verdict: {
      lead: `${names.length === 1 ? "One name is" : `${names.length} names are`} linked to ${S}.`,
      body: "The names come without figures, so they do not say how much one side depends on the other.",
    },
    story: [],
    cards: [{
      id: "lk-names",
      title: `Names linked to ${S}`,
      span2: true,
      html: `<div class="chips">${
        names.map((r) =>
          `<span class="chip"><b>${esc(r.name)}</b>${r.kind ? ` · ${esc(r.kind)}` : ""}</span>`
        )
          .join("")
      }</div>`,
    }],
    upshot: null,
  };
}
