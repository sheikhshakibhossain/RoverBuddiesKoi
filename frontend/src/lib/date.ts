/**
 * Shared date helpers.
 *
 * Due dates are stored as ISO calendar dates (`YYYY-MM-DD`), but the UI shows
 * and accepts them as `dd/mm/yyyy`. Older tasks may still carry free-text due
 * values, so those are passed through untouched.
 */

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const DISPLAY_DATE = /^(\d{2})\/(\d{2})\/(\d{4})$/

export function isIsoDate(value?: string | null): boolean {
  return !!value && ISO_DATE.test(value)
}

/** Convert `YYYY-MM-DD` to `dd/mm/yyyy` (empty string if not an ISO date). */
export function isoToDisplayDate(iso: string): string {
  const match = ISO_DATE.exec(iso)
  return match ? `${match[3]}/${match[2]}/${match[1]}` : ""
}

/**
 * Convert a typed `dd/mm/yyyy` value to `YYYY-MM-DD`.
 * Returns an empty string while the value is incomplete or not a real date.
 */
export function displayDateToIso(display: string): string {
  const match = DISPLAY_DATE.exec(display)
  if (!match) return ""
  const [, dd, mm, yyyy] = match
  const day = Number(dd)
  const month = Number(mm)
  const year = Number(yyyy)
  const date = new Date(Date.UTC(year, month - 1, day))
  const valid =
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  if (!valid || year < 1900) return ""
  return `${yyyy}-${mm}-${dd}`
}

/** Format a stored due date for display: `dd/mm/yyyy`, or pass legacy text through. */
export function formatDateDisplay(value?: string | null): string {
  if (!value) return ""
  return isIsoDate(value) ? isoToDisplayDate(value) : value
}

/** Mask raw input into `dd/mm/yyyy`, keeping only digits. */
export function maskDisplayDate(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 8)
  if (digits.length > 4) return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`
  if (digits.length > 2) return `${digits.slice(0, 2)}/${digits.slice(2)}`
  return digits
}
