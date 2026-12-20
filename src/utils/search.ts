/**
 * Words in a search box, lower-cased. A search matches when every word matches some field,
 * so "pune nashik" finds the Pune → Nashik trip and "ramesh pune" finds Ramesh from Pune,
 * even though no single field contains the whole phrase.
 */
export function searchWords(query: string): string[] {
  return query.trim().toLowerCase().split(/\s+/).filter(Boolean)
}
