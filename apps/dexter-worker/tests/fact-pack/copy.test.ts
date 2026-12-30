// The screen that sells a Deep Dive counts failing tests with the api's copy of these files, and the report is built
// from the originals here. This fails when one side changes and the other does not.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";

// The code without what the api's formatter and import paths change.
const plain = (text: string): string =>
  text
    .replace(/^\/\/ Copy of .*\n/, "")
    .replace(/from "[^"]+"/g, "from")
    .replace(/[\s(){},;|]+/g, "");

// The tests run in apps/dexter-worker.
const read = async (path: string): Promise<string> => plain(await readFile(join(process.cwd(), path), "utf8"));

for (const name of ["companyfacts", "currency", "fields", "debt", "tied", "splits", "quarters", "successors", "linked"]) {
  test(`fact pack: the api's copy of ${name}.ts is the same`, async () => {
    const copy = await read(`../../supabase/functions/_lib/sec/fact_pack/${name}.ts`);
    const source = await read(`src/fact-pack/${name}.ts`);
    assert.ok(copy === source, `copy src/fact-pack/${name}.ts to supabase/functions/_lib/sec/fact_pack again`);
  });
}
