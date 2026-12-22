// Intl formatters are costly to build and these run for every row on every render,
// so each one is created once and reused.
const IST_ISO_DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

const IN_DISPLAY_DATE = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

const IST_MONTH = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  month: 'short',
  year: 'numeric',
})

/** Calendar "today" in India — avoids UTC midnight skew for IST fleets. */
export function todayIso(now = new Date()): string {
  return IST_ISO_DATE.format(now)
}

export function isExpired(isoDate: string, today = todayIso()): boolean {
  return isoDate < today
}

/** Whole calendar days from today until an ISO date (negative once it has passed). */
export function daysUntil(isoDate: string, today = todayIso()): number {
  const due = new Date(`${isoDate}T00:00:00`)
  const now = new Date(`${today}T00:00:00`)
  return Math.round((due.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
}

/** Short countdown label for document expiry pills, e.g. "today", "in 3d". */
export function dueInLabel(isoDate: string, today = todayIso()): string {
  const days = daysUntil(isoDate, today)
  if (days <= 0) return 'today'
  if (days === 1) return 'tomorrow'
  return `in ${days}d`
}

export function isDueSoon(
  isoDate: string,
  today = todayIso(),
  withinDays = 45,
): boolean {
  if (isoDate < today) return false
  return daysUntil(isoDate, today) <= withinDays
}

/** Display an ISO date (YYYY-MM-DD) in en-IN style, e.g. 23 Sept 2026. */
export function formatDateIn(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00`)
  if (Number.isNaN(d.getTime())) return isoDate
  return IN_DISPLAY_DATE.format(d)
}

/** Whole calendar days past an ISO date (0 if still on/before today). */
export function daysOverdue(isoDate: string, today = todayIso()): number {
  return Math.max(0, -daysUntil(isoDate, today))
}

/** Short lateness label for overdue ETAs, e.g. "1d late", "30d late". */
export function overdueByLabel(isoDate: string, today = todayIso()): string {
  const days = daysOverdue(isoDate, today)
  if (days <= 0) return 'today'
  if (days === 1) return '1d late'
  return `${days}d late`
}

/** Short lateness label for expired documents, e.g. "expired 1d ago", "expired 45d ago". */
export function expiredAgoLabel(isoDate: string, today = todayIso()): string {
  const days = daysOverdue(isoDate, today)
  if (days <= 0) return 'expired'
  return `expired ${days}d ago`
}

/** Current month label in India, e.g. "Oct 2026" — for the app header. */
export function currentMonthLabel(now = new Date()): string {
  return IST_MONTH.format(now)
}
