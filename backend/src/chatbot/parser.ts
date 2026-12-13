// Deterministic (rule-based) extraction of time, date, range, count and duration.
// No ML here: explicit patterns only, so "after 3 PM" / "between 2 and 4" are exact.

import { addDays, DAY_ALIASES, dhakaNow, nextWeekdayDate, dateRange } from "./dates.js"
import { WORK_END_MIN, WORK_START_MIN } from "./config.js"

export type TimeQuery =
  | { kind: "point"; date: string; minutes: number }
  | { kind: "range"; date: string; start: number; end: number }
  | { kind: "after"; date: string; minutes: number }
  | { kind: "before"; date: string; minutes: number }

export interface ParsedQuery {
  text: string
  today: string // today in Dhaka time (for relative labels like "tomorrow")
  date: string // resolved single date (default: today in Dhaka time)
  timeQuery: TimeQuery | null // null => "now" (point at the current Dhaka time)
  dates: string[] | null // explicit multi-day range for meeting-slot questions
  count: number | null
  durationMin: number | null
  wantsNow: boolean
}

const WORD_NUMBERS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5,
  six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  a: 1, an: 1,
}

/** Parse a single time token: "3 pm", "3:30pm", "15:00", "3", "noon", "midnight", "12 pm". */
export function parseTimeToken(raw: string): number | null {
  const t = raw.trim().toLowerCase()
  if (t === "noon") return 12 * 60
  if (t === "midnight") return 0
  const m = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/.exec(t)
  if (!m) return null
  let h = Number(m[1])
  const min = m[2] ? Number(m[2]) : 0
  if (min > 59) return null
  const meridiem = m[3]
  if (meridiem === "pm") {
    if (h < 12) h += 12
  } else if (meridiem === "am") {
    if (h === 12) h = 0
  } else if (h > 23) {
    return null
  }
  return h * 60 + min
}

const TIME_TOKEN = "(?:\\d{1,2}(?::\\d{2})?\\s*(?:am|pm)?|noon|midnight)"

function resolveDate(text: string, today: string): string {
  if (/\btomorrow\b/.test(text)) return addDays(today, 1)
  if (/\btoday\b|\btonight\b/.test(text)) return today
  for (const [name, weekday] of Object.entries(DAY_ALIASES)) {
    if (new RegExp(`\\b${name}\\b`).test(text)) return nextWeekdayDate(today, weekday)
  }
  return today
}

/** Explicit date ranges like "today and tomorrow", "tomorrow", weekday-only. */
function resolveDates(text: string, today: string): string[] | null {
  const hasTomorrow = /\btomorrow\b/.test(text)
  const hasToday = /\btoday\b|\btonight\b/.test(text)
  if (hasToday && hasTomorrow) return [today, addDays(today, 1)]
  if (hasTomorrow) return [addDays(today, 1)]
  for (const [name, weekday] of Object.entries(DAY_ALIASES)) {
    if (new RegExp(`\\b${name}\\b`).test(text)) return [nextWeekdayDate(today, weekday)]
  }
  if (/\bthis week\b/.test(text)) return dateRange(today, addDays(today, 6))
  if (/\bnext week\b/.test(text)) return dateRange(addDays(today, 7), addDays(today, 13))
  return null
}

export function extractCount(text: string): number | null {
  const t = text.toLowerCase()
  const digit = /\b(\d{1,2})\b/.exec(t)
  if (digit) {
    const n = Number(digit[1])
    // Avoid treating years/times as counts: counts are small and not followed by ":" or am/pm
    if (n >= 1 && n <= 20 && !/[:](\d{2})/.test(t) && !/\b(am|pm)\b/.test(t)) return n
    if (n >= 1 && n <= 20) return n
  }
  for (const [word, n] of Object.entries(WORD_NUMBERS)) {
    if (new RegExp(`\\b${word}\\b`).test(t) && n > 0) return n
  }
  return null
}

export function extractDuration(text: string): number | null {
  const t = text.toLowerCase()
  const m = /(?:for\s+)?(\d{1,3})\s*(minutes?|mins?|hours?|hrs?)\b/.exec(t)
  if (!m) return null
  const n = Number(m[1])
  return /^(hours?|hrs?)$/.test(m[2]) ? n * 60 : n
}

export function parseTimeQuery(text: string, date: string, nowMinutes: number): TimeQuery | null {
  const t = text.toLowerCase()

  // Range: "between 2 and 4 pm", "from 2 to 4", "2 to 4 pm", "2-4 pm", "2 - 4"
  const range =
    /\bbetween\s+(\d{1,2}(?::\d{2})?)\s+and\s+(\d{1,2}(?::\d{2})?)\s*(am|pm)?\b/.exec(t) ||
    /\bfrom\s+(\d{1,2}(?::\d{2})?)\s+to\s+(\d{1,2}(?::\d{2})?)\s*(am|pm)?\b/.exec(t) ||
    /\b(\d{1,2}(?::\d{2})?)\s*(?:-|–|to)\s*(\d{1,2}(?::\d{2})?)\s*(am|pm)\b/.exec(t)
  if (range) {
    const meridiem = range[3]
    const startRaw = meridiem && !/(am|pm)$/i.test(range[1]) ? `${range[1]} ${meridiem}` : range[1]
    const endRaw = meridiem && !/(am|pm)$/i.test(range[2]) ? `${range[2]} ${meridiem}` : range[2]
    const start = parseTimeToken(startRaw)
    const end = parseTimeToken(endRaw)
    if (start !== null && end !== null && end > start) {
      return { kind: "range", date, start, end }
    }
  }

  // After / before
  const after = new RegExp(`\\bafter\\s+(${TIME_TOKEN})`).exec(t)
  if (after) {
    const minutes = parseTimeToken(after[1])
    if (minutes !== null) return { kind: "after", date, minutes }
  }
  const before = new RegExp(`\\bbefore\\s+(${TIME_TOKEN})`).exec(t)
  if (before) {
    const minutes = parseTimeToken(before[1])
    if (minutes !== null) return { kind: "before", date, minutes }
  }

  // Point: "at 4 pm", "4:30 pm", "15:00", "free 4 pm", "by 5"
  const point =
    new RegExp(`\\b(?:at|by|around|on)\\s+(${TIME_TOKEN})\\b`).exec(t) ||
    new RegExp(`\\b(${TIME_TOKEN})\\b`).exec(t)
  if (point) {
    const minutes = parseTimeToken(point[1])
    if (minutes !== null) {
      // Bare numbers without am/pm or ":" are only times after at/by/around/on,
      // otherwise "find 3 members" would parse 3 as 3 AM.
      // ("from Software at 4 pm" is a filter, not a range — ranges matched above.)
      const explicit = /\b(?:at|by|around|on)\s+/.test(t) || /(:|am|pm|noon|midnight)/.test(point[1].toLowerCase())
      if (explicit) return { kind: "point", date, minutes }
    }
  }

  if (/\bnow\b|\bright now\b|\bcurrently\b/.test(t)) {
    return { kind: "point", date, minutes: nowMinutes }
  }
  return null
}

export function parseQuery(rawText: string, now: Date = new Date()): ParsedQuery {
  const text = rawText.trim().replace(/\s+/g, " ")
  const lower = text.toLowerCase()
  const dhaka = dhakaNow(now)
  const date = resolveDate(lower, dhaka.dateStr)
  const wantsNow = /\bnow\b|\bright now\b|\bcurrently\b/.test(lower)
  const timeQuery = parseTimeQuery(lower, date, dhaka.minutes)
  return {
    text,
    today: dhaka.dateStr,
    date,
    timeQuery,
    dates: resolveDates(lower, dhaka.dateStr),
    count: extractCount(lower),
    durationMin: extractDuration(lower),
    wantsNow,
  }
}

/** Window [start, end] in minutes for a time query (defaults: now, today). */
export function queryWindow(q: ParsedQuery): { start: number; end: number } {
  const dhaka = dhakaNow()
  const tq = q.timeQuery
  if (!tq) return { start: dhaka.minutes, end: WORK_END_MIN }
  switch (tq.kind) {
    case "point": return { start: tq.minutes, end: WORK_END_MIN }
    case "range": return { start: tq.start, end: tq.end }
    case "after": return { start: tq.minutes, end: WORK_END_MIN }
    case "before": return { start: WORK_START_MIN, end: tq.minutes }
  }
}

export { WORK_START_MIN, WORK_END_MIN }
