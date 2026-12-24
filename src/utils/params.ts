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

/**
 * True when an on/off deep link such as ?overdue=1 or ?docs=1 is switched on.
 * Like the other deep-link values, flags pasted from a chat or sheet can arrive padded
 * or re-cased ("?overdue=1 ", "?docs=TRUE"), which an exact "=== '1'" check dropped.
 */
export function isFlagParam(value: string | null): boolean {
  const normalized = normalizeParam(value)
  return normalized === '1' || normalized === 'true'
}
