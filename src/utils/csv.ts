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
