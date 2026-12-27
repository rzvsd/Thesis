// Two phones with one code (audit C-4), against a real database.
import { assertEquals, assertMatch } from "jsr:@std/assert@1.0.13";
import { deleteCompanyNote, getCompanyNote, listCompanyNotes, saveCompanyNote } from "./company_notes.ts";
import { cleanup, dbTest, insertUser } from "./profile_testdb.ts";

dbTest("company note: saved only over the text the phone saw", async () => {
  const u = await insertUser();
  const save = (content: string, base?: string | null) => saveCompanyNote(u, "AAPL", content, base);
  try {
    const first = (await save("from phone A", null)).note;
    assertMatch(first.updated_at, /T\d\d:\d\d:\d\d\.\d{6}Z$/);
    assertEquals(await getCompanyNote(u, "AAPL"), first);
    assertEquals(await listCompanyNotes(u), [first]);

    // B saw nothing, or an older text: nothing is written and B gets what is stored.
    assertEquals(await save("from phone B", null), { saved: false, note: first });
    const second = (await save("A again", first.updated_at)).note;
    assertEquals(await save("from phone B", first.updated_at), { saved: false, note: second });
    // The answer to A was lost and A sends the same again.
    const again = await save("A again", first.updated_at);
    assertEquals(again.saved, true);
    // A copy kept by the app from before has three decimals.
    assertEquals((await save("kept copy", again.note.updated_at.replace(/\d{3}Z$/, "Z"))).saved, true);
    // An old app sends nothing: the last one wins, as before.
    const last = (await save("old app")).note;

    assertEquals(await deleteCompanyNote(u, "AAPL", first.updated_at), last);
    assertEquals(await deleteCompanyNote(u, "AAPL", last.updated_at), undefined);
    assertEquals(await getCompanyNote(u, "AAPL"), undefined);
    // Removed on the other phone: nothing is lost by saving.
    assertEquals((await save("new", last.updated_at)).saved, true);
    assertEquals(await deleteCompanyNote(u, "AAPL"), undefined);
  } finally {
    await cleanup([u], []);
  }
});

dbTest("company note: of many phones saving at the same moment exactly one wins", async () => {
  const u = await insertUser();
  try {
    let base: string | null = null;
    for (let round = 0; round < 5; round++) {
      const all = await Promise.all(
        Array.from({ length: 5 }, (_, i) => saveCompanyNote(u, "KO", `round ${round} phone ${i}`, base)),
      );
      const won = all.filter((r) => r.saved);
      assertEquals(won.length, 1);
      for (const r of all) assertEquals(r.note, won[0].note);
      base = won[0].note.updated_at;
    }
  } finally {
    await cleanup([u], []);
  }
});
