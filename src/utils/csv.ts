/**
 * Spreadsheet apps run text cells that start with =, +, -, @, tab or CR as formulas.
 * Prefix those with an apostrophe so a typed description like "=HYPERLINK(...)" stays text.
 * Numbers are left alone so negative amounts still sum, and so are +91 phone numbers.
 */
/**
 * A phone number written with the country code, e.g. "+91 98220 11455" or "+91-98220-11455".
 * It starts with + but cannot be a formula: after the + there are only digits and separators.
 */
const INTL_PHONE_NUMBER = /^\+\(?\d[\d\s().-]*$/

export function neutraliseFormula(text: string): string {
  if (INTL_PHONE_NUMBER.test(text)) return text
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
}

/** Quote a CSV cell when it contains a comma, quote or line break (RFC 4180). */
export function csvCell(value: string | number): string {
  const text = typeof value === 'number' ? String(value) : neutraliseFormula(value)
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function toCsv(rows: (string | number)[][]): string {
  return rows.map((row) => row.map(csvCell).join(',')).join('\r\n')
}

/** How long a CSV blob URL stays valid after the download link is clicked. */
export const CSV_URL_REVOKE_DELAY_MS = 30_000

/** Longest search text kept in a CSV file name. */
const CSV_SEARCH_SLUG_MAX = 40

/**
 * Turn a search into a file-name piece: lower case, letters (any script) and digits kept,
 * anything else collapsed to single dashes. Empty when the search has no letters or digits.
 */
export function csvSearchSlug(query: string): string {
  return query
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, CSV_SEARCH_SLUG_MAX)
    .replace(/-+$/, '')
}

/**
 * Name a CSV export after the view it contains, e.g. "truckops-trips-settled-matching-pune-2026-12-20.csv".
 * Every export used the same dated name, so a filtered or searched download looked like the full
 * list in the downloads folder. `parts` are the active filters, in the order shown on the page.
 */
export function csvExportName(
  base: string,
  parts: (string | false | null | undefined)[],
  search: string,
  today: string,
): string {
  const pieces = [base, ...parts.filter((p): p is string => Boolean(p))]
  const slug = csvSearchSlug(search)
  if (slug) pieces.push(`matching-${slug}`)
  pieces.push(today)
  return `${pieces.join('-')}.csv`
}

/** Trigger a browser download of CSV text, with a BOM so Excel reads ₹ and → correctly. */
export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  // Firefox and Safari start the download asynchronously after click(); revoking on the
  // next tick can cancel it or save an empty file, so keep the blob URL alive for a while.
  setTimeout(() => URL.revokeObjectURL(url), CSV_URL_REVOKE_DELAY_MS)
}
