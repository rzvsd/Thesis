// JSON helpers. The error shape matches the old server: { error, error_message }.

export type Json = Record<string, unknown> | unknown[];

export function json(body: unknown, status = 200, headers: HeadersInit = {}): Response {
  const h = new Headers(headers);
  h.set("content-type", "application/json");
  return new Response(JSON.stringify(body), { status, headers: h });
}

export function apiError(
  status: number,
  error: string,
  errorMessage?: string,
  extra: Record<string, unknown> = {},
): Response {
  const body: Record<string, unknown> = { error, ...extra };
  if (errorMessage) body.error_message = errorMessage;
  return json(body, status);
}

// JSON.parse, without zero characters in the texts: Postgres cannot store one, so a note with one was lost.
export function parseJson(text: string): unknown {
  if (!text.includes("\\u0000")) return JSON.parse(text);
  return JSON.parse(text, (_key, value) => typeof value === "string" ? value.replaceAll("\0", "") : value);
}

export async function readJson<T = Record<string, unknown>>(req: Request): Promise<T | null> {
  try {
    const text = await req.text();
    if (!text) return null;
    return parseJson(text) as T;
  } catch {
    return null;
  }
}
