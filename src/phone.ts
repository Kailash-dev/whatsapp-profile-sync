/** Normalize phone to digits-only for matching (keeps country code if present). */
export function normalizePhone(input: string): string {
  const digits = input.replace(/\D/g, "");
  if (digits.length === 10) {
    // Common India mobile without country code
    return `91${digits}`;
  }
  return digits;
}

export function phonesEqual(a: string, b: string): boolean {
  return normalizePhone(a) === normalizePhone(b);
}

export function isAllowlisted(from: string, allowlist: string[]): boolean {
  if (allowlist.length === 0) return true;
  const normalized = normalizePhone(from);
  return allowlist.some((entry) => normalizePhone(entry) === normalized);
}
