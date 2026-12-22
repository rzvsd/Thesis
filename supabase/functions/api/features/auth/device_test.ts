import { assert, assertEquals, assertNotEquals } from "jsr:@std/assert@1.0.13";
import { deviceCredentials, normalizeRecoveryCode } from "../../../_lib/auth/device.ts";
import { registeredVerifiedUser, setup } from "./test_harness.ts";

const CODE = "7K3QXW9RZT0V5B2M8NHC4DPEGA";
const OTHER = "8K3QXW9RZT0V5B2M8NHC4DPEGA";

Deno.test("recovery code: dashes, spaces, case and look-alikes are fine, anything else is not", () => {
  assertEquals(normalizeRecoveryCode("7k3qx-w9rzt-0v5b2-m8nhc-4dpeg-a"), CODE);
  assertEquals(normalizeRecoveryCode(" 7K3QXW9RZTOV5B2M8NHC4DPEGA "), CODE);
  for (const bad of ["", CODE.slice(1), `${CODE}A`, CODE.replace("A", "U"), 12, null, undefined]) {
    assertEquals(normalizeRecoveryCode(bad), undefined);
  }
});

Deno.test("credentials: stable per code, never contain it, address cannot receive mail", async () => {
  const a = await deviceCredentials(CODE);
  assertEquals(a, await deviceCredentials(CODE));
  assertNotEquals(a.email, (await deviceCredentials(OTHER)).email);
  assert(a.email.endsWith(".invalid"));
  assert(a.password.length <= 72);
  assert(!JSON.stringify(a).toUpperCase().includes(CODE));
});

Deno.test("first open makes an ID while registration is closed; the same code comes back to it", async () => {
  const t = setup({ config: { registrationOpen: false } });
  const first = await t.call("POST", "/auth/device", { code: CODE });
  assertEquals(first.status, 201);
  assertEquals(first.json.token_type, "Bearer");
  assertEquals(t.store.users.size, 1);
  const [user] = [...t.store.users.values()];
  assert(user.verifiedAt);
  assertEquals(t.fake.outbox.length, 0);
  assert(!JSON.stringify(t.store.audit).includes(CODE));

  const again = await t.call("POST", "/auth/device", { code: CODE.toLowerCase(), create: false });
  assertEquals(again.status, 200);
  assertEquals(t.store.users.size, 1);

  await t.call("POST", "/auth/device", { code: OTHER });
  assertEquals(t.store.users.size, 2);
});

Deno.test("restore with an unknown code makes nothing", async () => {
  const t = setup();
  const res = await t.call("POST", "/auth/device", { code: CODE, create: false });
  assertEquals([res.status, res.json.error], [404, "recovery_code_unknown"]);
  assertEquals(t.fake.users.size, 0);
  assertEquals((await t.call("POST", "/auth/device", { code: "abc" })).status, 422);
});

Deno.test("a call that broke off before the user row is repaired by the next one", async () => {
  const t = setup();
  const { email, password } = await deviceCredentials(CODE);
  await t.fake.client().adminCreateUser({ email, password, email_confirm: true });
  assertEquals((await t.call("POST", "/auth/device", { code: CODE })).status, 200);
  assertEquals(t.store.users.size, 1);
});

Deno.test("an outage is 503 and makes no second ID; the new-phone limit is 429", async () => {
  const t = setup();
  t.fake.failNext["POST /token"] = 500;
  assertEquals((await t.call("POST", "/auth/device", { code: CODE })).status, 503);
  assertEquals(t.fake.users.size, 0);

  const full = setup({ newDeviceAllowed: () => Promise.resolve(false) });
  assertEquals((await full.call("POST", "/auth/device", { code: CODE })).status, 429);
  assertEquals(full.fake.users.size, 0);
});

Deno.test("link: an email account becomes the phone's ID, keeps its user id, and the email is gone", async () => {
  const t = setup();
  const email = "old@example.com";
  const id = await registeredVerifiedUser(t, email);
  const linked = await t.call("POST", "/auth/device/link", { code: CODE }, { userId: id });
  assertEquals(linked.status, 200);
  assertEquals([...t.store.users.keys()], [id]);
  assertEquals(t.fake.byEmail(email), undefined);
  assertEquals(await t.store.findUserByEmail(email), undefined);
  assert(t.store.strippedUserIds.includes(id));

  // The code now restores the same user.
  assertEquals((await t.call("POST", "/auth/device", { code: CODE, create: false })).status, 200);
  assertEquals(t.store.users.size, 1);
});

Deno.test("link: a code that already has data is refused and changes nothing", async () => {
  const t = setup();
  await t.call("POST", "/auth/device", { code: CODE });
  const id = await registeredVerifiedUser(t, "old@example.com");
  const res = await t.call("POST", "/auth/device/link", { code: CODE }, { userId: id });
  assertEquals([res.status, res.json.error], [409, "recovery_code_in_use"]);
  assert(t.fake.byEmail("old@example.com"));
});

Deno.test("link: broken off before our own row changed, the next call still removes the old email", async () => {
  const t = setup();
  const email = "old@example.com";
  const id = await registeredVerifiedUser(t, email);
  const device = await deviceCredentials(CODE);
  await t.fake.client().adminUpdateUser(id, { ...device, email_confirm: true });

  assertEquals((await t.call("POST", "/auth/device", { code: CODE })).status, 200);
  assertEquals(await t.store.findUserByEmail(email), undefined);
  assertEquals([...t.store.users.values()].map((u) => [u.id, u.email]), [[id, device.email]]);
  assert(t.store.strippedUserIds.includes(id));
});
