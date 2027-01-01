import { assertEquals } from "jsr:@std/assert@1.0.13";
import { mayStart, moneyLeft } from "./account.ts";

const service =
  (answers: Record<string, unknown>, asked: string[] = []): typeof fetch =>
  (input, init) => {
    const path = String(input).split("/").at(-1)!;
    asked.push(
      `${path} ${
        new Headers((init as { headers?: HeadersInit } | undefined)?.headers)
          .get("authorization")
      }`,
    );
    const body = answers[path];
    return Promise.resolve(
      body === undefined
        ? new Response("no", { status: 403 })
        : new Response(JSON.stringify({ data: body })),
    );
  };

Deno.test("the money left is the lower of the account's and the key's", async () => {
  const asked: string[] = [];
  const both = service({
    credits: { total_credits: 10, total_usage: 9.25 },
    key: { limit_remaining: 3 },
  }, asked);
  assertEquals(await moneyLeft("k", both), 0.75);
  assertEquals(asked.sort(), ["credits Bearer k", "key Bearer k"]);
  const keyLower = service({
    credits: { total_credits: 10, total_usage: 2 },
    key: { limit_remaining: 0.5 },
  });
  assertEquals(await moneyLeft("k", keyLower), 0.5);
  // A key without a limit of its own, and an account that this key may not see.
  const noLimit = service({
    credits: { total_credits: 10, total_usage: 2 },
    key: { limit_remaining: null },
  });
  assertEquals(await moneyLeft("k", noLimit), 8);
  assertEquals(
    await moneyLeft("k", service({ key: { limit_remaining: 1.5 } })),
    1.5,
  );
  assertEquals(await moneyLeft("k", service({})), null);
  const down: typeof fetch = () => Promise.reject(new Error("no network"));
  assertEquals(await moneyLeft("k", down), null);
});

Deno.test("a paid run does not start on an account with less than it may cost", () => {
  assertEquals(mayStart(0.31, 0.6), {
    start: false,
    words:
      "Not started: the AI account has $0.31 left, and this run may cost $0.60.",
  });
  assertEquals(mayStart(0.6, 0.6).start, true);
  assertEquals(mayStart(null, 0.6).start, true);
  assertEquals(mayStart(-0.2, 0.6).words.includes("$0.00 left"), true);
});
