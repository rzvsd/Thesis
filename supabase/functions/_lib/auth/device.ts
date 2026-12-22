// The hidden ID of a phone (DECISIONS D8: no accounts). The app makes one random recovery code on first open and
// keeps it on the phone. The code is the whole secret: the address and password Supabase Auth needs are worked out
// from it here, so the server stores no copy of it and never shows an address to anyone.

// 26 characters of Crockford base32 = 130 random bits. Dashes, spaces and lower case are fine; O reads as 0, I and
// L as 1, so a code copied by hand still works.
const CODE_RE = /^[0-9A-HJKMNP-TV-Z]{26}$/;

// .invalid can never receive mail (RFC 2606). Email queries leave these addresses out.
export const DEVICE_EMAIL_DOMAIN = "device.thesis.invalid";

export function normalizeRecoveryCode(raw: unknown): string | undefined {
  if (typeof raw !== "string" || raw.length > 80) return undefined;
  const code = raw.toUpperCase().replace(/[\s-]/g, "").replaceAll("O", "0").replace(/[IL]/g, "1");
  return CODE_RE.test(code) ? code : undefined;
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function deviceCredentials(code: string): Promise<{ email: string; password: string }> {
  const id = (await sha256Hex(`thesis-device-id:${code}`)).slice(0, 40);
  // 64 characters: under bcrypt's 72 byte limit.
  return { email: `${id}@${DEVICE_EMAIL_DOMAIN}`, password: await sha256Hex(`thesis-device-secret:${code}`) };
}
