/**
 * Normalise a deep-link value such as ?status= or ?sort= before matching it.
 * Links pasted from a chat, sheet or email often arrive re-cased or padded
 * ("?status=Settled", "?sort=ETA_ASC "), and an exact match silently dropped the
 * filter and opened the full list instead.
 */
export function normalizeParam(value: string | null): string | null {
  if (value == null) return null
  const normalized = value.trim().toLowerCase()
  return normalized === '' ? null : normalized
}
