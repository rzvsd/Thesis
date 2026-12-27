// Runs only when THESIS_TEST_DB_URL points at a Postgres with the migrations (CI has none).
import { assertEquals } from "jsr:@std/assert@1.0.13";
import { db } from "../store/common.ts";
import { cleanup, dbTest, insertUser, testSymbol } from "../store/profile_testdb.ts";
import { pgBudget } from "./ai.ts";
import { pgPurchaseStore as store, type Work } from "./store.ts";

dbTest("postgres: a purchase is kept, changed and deleted with its person", async () => {
  const [user, other, ticker] = [await insertUser(), await insertUser(), testSymbol()];
  const purchase = {
    bought_on: "2025-01-02",
    paid: 75.6789,
    reason: "Shoes.",
    reason_on: "2026-12-27",
    price_now: null,
    price_now_on: null,
  };
  const work: Work = {
    snapshot_key: "a",
    snapshot: { state: null, year: { fiscal_year: 2024, sales: 1.5, shares: null }, currency: "USD" },
    events_key: "b",
    events: { list: [], since: null },
  };
  const story = { key: "k", story: { headline: 'It\'s "told".', text: "a", question: "b?" } };
  const [day, later] = ["2025-01-02", "2025-06-02"];
  try {
    assertEquals([await store.get(user, ticker, day), await store.days(user, ticker)], [undefined, []]);
    assertEquals(await store.save(user, ticker, purchase), "ok");
    await store.saveWork(user, ticker, day, work);
    await store.saveStory(user, ticker, day, story);
    // Made for a day that the person has changed since.
    await store.saveStory(user, ticker, "2025-01-03", { key: "old", story: null });
    assertEquals(await store.get(user, ticker, day), { ...purchase, work, story });
    assertEquals(await store.get(other, ticker, day), undefined);

    // One more, the same once more, and another one on a day that is there.
    const second = { ...purchase, bought_on: later, paid: null };
    assertEquals(await store.save(user, ticker, second), "ok");
    assertEquals(await store.save(user, ticker, second), "ok");
    assertEquals(await store.save(user, ticker, { ...second, paid: 5 }), "taken");
    assertEquals(await store.save(user, ticker, { ...second, bought_on: day }, later), "taken");
    assertEquals(await store.days(user, ticker), [day, later]);

    const changed = {
      ...purchase,
      bought_on: "2025-01-05",
      paid: null,
      reason: "",
      reason_on: null,
      price_now: 37,
      price_now_on: "2026-12-27",
    };
    assertEquals(await store.save(user, ticker, changed, day), "ok");
    assertEquals(await store.get(user, ticker, "2025-01-05"), { ...changed, work, story });
    assertEquals((await store.get(user, ticker, later))?.paid, null);
    await store.save(other, ticker, purchase);
    await store.remove(user, ticker, "2025-01-05");
    assertEquals([await store.days(user, ticker), await store.days(other, ticker)], [[later], [day]]);
    // Deleted on another phone: the change is saved all the same.
    assertEquals(await store.save(user, ticker, changed, "2025-01-05"), "ok");
    for (let i = 10; i < 28; i++) await store.save(user, ticker, { ...purchase, bought_on: `2024-01-${i}` });
    assertEquals(await store.save(user, ticker, purchase), "full");
  } finally {
    await cleanup([user, other], []);
  }
  assertEquals(await store.days(other, ticker), []);
});

dbTest("postgres: many questions at once cannot spend more than the month's money", async () => {
  const sql = db();
  const month = new Date().toISOString().slice(0, 7);
  const own = () => sql`delete from ai_spend where month = ${month} and purpose = 'autopsy'`;
  await own();
  try {
    // The month's limit is $5.
    const taken = await Promise.all(Array.from({ length: 12 }, () => pgBudget.take(1)));
    assertEquals(taken.filter(Boolean).length, 5);
    await pgBudget.settle(-0.5);
    assertEquals([await pgBudget.take(0.6), await pgBudget.take(0.5)], [false, true]);
  } finally {
    await own();
  }
});
