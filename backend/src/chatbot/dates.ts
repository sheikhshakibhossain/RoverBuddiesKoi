// Deterministic date helpers in the app timezone (Asia/Dhaka).
// Dates are handled as "YYYY-MM-DD" strings; times as minutes from midnight.

import { CHATBOT_TZ } from "./config.js"

export interface DhakaNow {
  dateStr: string
  minutes: number // minutes from midnight in Dhaka time
  hour: number
  minute: number
}

const pad = (n: number) => String(n).padStart(2, "0")

export function partsInTz(date: Date, timeZone: string): Record<string, string> {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    weekday: "short",
  })
  const out: Record<string, string> = {}
  for (const p of fmt.formatToParts(date)) if (p.type !== "literal") out[p.type] = p.value
  return out
}

export function dhakaNow(now: Date = new Date()): DhakaNow {
  const p = partsInTz(now, CHATBOT_TZ)
  const hour = Number(p.hour) % 24
  const minute = Number(p.minute)
  return {
    dateStr: `${p.year}-${p.month}-${p.day}`,
    minutes: hour * 60 + minute,
    hour,
    minute,
  }
}

// Serial day number for a YYYY-MM-DD string (UTC-based, so DST never matters)
export function daySerial(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number)
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000)
}

export function fromSerial(serial: number): string {
  const dt = new Date(serial * 86400000)
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`
}

export function addDays(dateStr: string, n: number): string {
  return fromSerial(daySerial(dateStr) + n)
}

// 0 = Sunday .. 6 = Saturday, matching Prisma DayOfWeek order sources
export function weekdayOf(dateStr: string): number {
  return new Date(daySerial(dateStr) * 86400000).getUTCDay()
}

export const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
export const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

export const DAY_ALIASES: Record<string, number> = {
  sunday: 0, sun: 0,
  monday: 1, mon: 1,
  tuesday: 2, tue: 2, tues: 2,
  wednesday: 3, wed: 3,
  thursday: 4, thu: 4, thur: 4, thurs: 4,
  friday: 5, fri: 5,
  saturday: 6, sat: 6,
}

/** Next date (including today) falling on the given weekday (0=Sunday). */
export function nextWeekdayDate(dateStr: string, weekday: number): string {
  let s = dateStr
  for (let i = 0; i < 7; i++) {
    if (weekdayOf(s) === weekday) return s
    s = addDays(s, 1)
  }
  return s
}

/** Inclusive list of dates from start to end (YYYY-MM-DD strings). */
export function dateRange(start: string, end: string): string[] {
  const out: string[] = []
  for (let s = daySerial(start); s <= daySerial(end); s++) out.push(fromSerial(s))
  return out
}

/** "Today" / "Tomorrow" / "Fri, Nov 14" style label for replies. */
export function dateLabel(dateStr: string, todayStr: string): string {
  if (dateStr === todayStr) return "today"
  if (dateStr === addDays(todayStr, 1)) return "tomorrow"
  const [y, m, d] = dateStr.split("-").map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  const weekday = WEEKDAY_SHORT[dt.getUTCDay()]
  const month = dt.toLocaleString("en-US", { month: "short", timeZone: "UTC" })
  return `${weekday}, ${month} ${d}`
}
