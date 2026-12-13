// Busy-slot adapter: the single place that knows where busy time is stored.
//
// Real data source (wired up):
//   - ClassRoutine rows: per-member weekly class timetable (day + start/end "HH:mm").
//   - Meeting rows created by the member (createdById): a meeting they organized
//     is treated as busy time for them.
//
// Known gaps (documented, not silently ignored):
//   - Meeting rows have no per-member attendee list (only attendeeCount), so
//     "meetings attended by the member" cannot be derived. Only meetings the
//     member created count as busy. If attendee mapping is added later, extend
//     getBusySlots here — nothing else needs to change.
//   - Task rows have only a free-text `due` (no start/end times), so tasks are
//     NOT treated as busy time.
//
// Mock fallback: if the routines table is unreachable the adapter throws and
// the chat route returns a 500 via the global error handler —
// intentionally no silent mock data in production paths.

import { prisma } from "../db.js"
import { dateRange, weekdayOf, WEEKDAY_SHORT } from "./dates.js"
import { WORK_END_MIN, WORK_START_MIN } from "./config.js"
import { subtractBusy, type Interval } from "./availability.js"

export interface BusySlot extends Interval {
  label?: string
}

const DAY_ENUM = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const

function toMinutes(hhmm: string): number {
  const parts = hhmm.split(":").map(Number)
  return (parts[0] || 0) * 60 + (parts[1] || 0)
}

/**
 * Busy intervals for one member across an inclusive date range.
 * Returns a map keyed by YYYY-MM-DD; days without busy data map to [].
 * Slots never cross midnight: routines are same-day by definition.
 */
export async function getBusySlots(
  memberId: string,
  rangeStart: string,
  rangeEnd: string
): Promise<Map<string, BusySlot[]>> {
  const dates = dateRange(rangeStart, rangeEnd)
  const result = new Map<string, BusySlot[]>(dates.map((d) => [d, []]))
  if (dates.length === 0) return result

  const wantedDays = new Set(dates.map((d) => DAY_ENUM[weekdayOf(d)]))
  const [routines, meetings] = await Promise.all([
    prisma.classRoutine.findMany({
      where: { userId: memberId, day: { in: [...wantedDays] as any } },
      select: { day: true, startTime: true, endTime: true, course: true },
    }),
    prisma.meeting.findMany({
      where: { createdById: memberId, day: { in: [...wantedDays] as any } },
      select: { day: true, startTime: true, endTime: true, title: true },
    }),
  ])

  const add = (day: string, startTime: string, endTime: string, label?: string) => {
    const start = toMinutes(startTime)
    const end = toMinutes(endTime)
    if (end <= start) return
    for (const d of dates) {
      if (DAY_ENUM[weekdayOf(d)] === day) result.get(d)!.push({ start, end, label })
    }
  }
  for (const r of routines) add(r.day, r.startTime, r.endTime, r.course)
  for (const m of meetings) add(m.day, m.startTime, m.endTime, m.title)
  return result
}

/**
 * Free intervals inside the working window for one member on one date,
 * given that date's busy slots. Pure composition of adapter + availability math.
 */
export function freeIntervalsFor(busy: BusySlot[]): Interval[] {
  return subtractBusy(WORK_START_MIN, WORK_END_MIN, busy)
}

export { WEEKDAY_SHORT }
