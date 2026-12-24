import { assertEquals } from "jsr:@std/assert@1.0.13";
import { handle } from "../../app.ts";

const call = (headers: Record<string, string>) =>
  handle(new Request("https://x.supabase.co/functions/v1/api/internal/timer", { method: "POST", headers }));

Deno.test("only the Worker's own timer can start the morning jobs", async () => {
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
  }
});
