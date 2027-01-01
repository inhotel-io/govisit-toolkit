export const validId = /^[0-9a-f-]{8,}$/i;

export function inboxId(cardUrl: string): string | null {
  try {
    const url = new URL(cardUrl);
    const label = url.hostname.split(".")[0];
    const last = url.pathname.split("/").filter(Boolean).pop() || "";
    return validId.test(label) ? label : validId.test(last) ? last : null;
  } catch {
    return null;
  }
}

// The launcher uses the same HTTPS/loopback-only address policy as the card parser,
// without loading the card parser or its shared UI configuration.
export function resolveCardUrl(input: unknown): string | null {
  if (typeof input !== "string" || !input.trim()) return null;
  try {
    const url = new URL(input, document.baseURI);
    const safe = url.protocol === "https:" || (url.protocol === "http:" && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(url.hostname));
    return safe && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}
