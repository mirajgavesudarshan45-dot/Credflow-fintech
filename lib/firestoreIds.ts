/**
 * Pure, deterministic Firestore document ID helpers.
 * Kept free of Firebase SDK imports so they can be unit-tested in isolation.
 */

/**
 * Deterministic 32-bit FNV-1a hash encoded as an 8-character lowercase hex string.
 * Prevents collisions when invoice numbers with different punctuation/slashes
 * normalize to the same slug (e.g. "INV/2026/01" vs "INV-2026-01").
 */
export function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * Maps an arbitrary invoice number (potentially containing slashes, spaces, or
 * Unicode characters) to a safe, deterministic Firestore document ID.
 */
export function toInvoiceDocId(invoiceNo: string): string {
  const normalized = invoiceNo.trim();
  const slug = normalized
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 40);
  return `inv_${slug || 'row'}_${fnv1aHex(normalized.toLowerCase())}`;
}

/**
 * Validates or hashes an arbitrary record identifier into a Firestore-safe ID
 * matching `^[a-zA-Z0-9_-]{1,120}$`.
 */
export function toSafeDocId(raw: string, prefix: string): string {
  const trimmed = raw.trim();
  if (/^[a-zA-Z0-9_-]{1,120}$/.test(trimmed)) {
    return trimmed;
  }
  const slug = trimmed
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 40);
  return `${prefix}_${slug || 'item'}_${fnv1aHex(trimmed)}`;
}
