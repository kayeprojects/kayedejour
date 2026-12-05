const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/

/** Today (or the given date) as YYYY-MM-DD in the user's local timezone. */
export function toLocalDateKey(input: string | Date = new Date()): string {
  const d = typeof input === 'string' ? parseLocalDate(input) : input
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/**
 * Parses YYYY-MM-DD as local noon. `new Date('2026-01-15')` is UTC midnight and
 * renders as Jan 14 in any timezone west of UTC.
 */
export function parseLocalDate(value: string): Date {
  if (DATE_ONLY.test(value)) {
    const [y, m, d] = value.split('-').map(Number)
    return new Date(y, m - 1, d, 12, 0, 0)
  }
  return new Date(value)
}

export function formatJournalDate(value: string, withTime = false): string {
  const d = parseLocalDate(value)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: withTime ? '2-digit' : undefined,
    minute: withTime ? '2-digit' : undefined,
  })
}
