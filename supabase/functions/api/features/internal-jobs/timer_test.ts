import { assertEquals } from "jsr:@std/assert@1.0.13";
import { handle } from "../../app.ts";

const call = (headers: Record<string, string>) =>
  handle(new Request("https://x.supabase.co/functions/v1/api/internal/timer", { method: "POST", headers }));

// The watch behind the timer reads the database. This test is about who may call the timer, so it runs without a
// database, whatever the machine has set: the watch then fails quietly and the timer still answers.
const NOT_HERE = ["THESIS_DB_URL", "SUPABASE_DB_URL", "ALARM_URL"];

Deno.test("only the Worker's own timer can start the morning jobs", async () => {
  const saved = NOT_HERE.map((name) => [name, Deno.env.get(name)] as const);
  for (const name of NOT_HERE) Deno.env.delete(name);
  // No GitHub token: a call that gets in answers without starting anything.
  Deno.env.delete("GITHUB_DISPATCH_TOKEN");
  Deno.env.delete("EDGE_TOKEN");
  assertEquals((await call({ "x-thesis-timer": "1", "x-thesis-edge-token": "edge" })).status, 404);
  Deno.env.set("EDGE_TOKEN", "edge");
  Deno.env.set("INTERNAL_API_TOKEN", "internal");
  try {
    assertEquals((await call({ "x-thesis-timer": "1" })).status, 404);
    assertEquals((await call({ "x-thesis-timer": "1", "x-thesis-edge-token": "wrong" })).status, 404);
    // What a visitor's request looks like when it comes through the Worker.
    assertEquals((await call({ "x-thesis-edge-token": "edge" })).status, 404);
    assertEquals((await call({ "x-thesis-timer": "1", "x-internal-token": "internal" })).status, 404);

    const answer = await call({ "x-thesis-timer": "1", "x-thesis-edge-token": "edge" });
    const body = await answer.json();
    assertEquals([body.started, body.already_started], [[], []]);
    assertEquals(answer.status, body.failed.length > 0 ? 502 : 200);
  } finally {
    Deno.env.delete("EDGE_TOKEN");
    Deno.env.delete("INTERNAL_API_TOKEN");
    for (const [name, value] of saved) if (value !== undefined) Deno.env.set(name, value);
  }
});
