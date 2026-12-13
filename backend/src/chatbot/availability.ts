// Pure interval math for availability. No I/O, no Date objects —
// everything is minutes from midnight (within one calendar day) unless noted.
// Free time = working window minus busy slots.

export interface Interval {
  start: number
  end: number // exclusive
}

export interface Slot {
  date: string // YYYY-MM-DD
  start: number
  end: number
}

/** Sort intervals and merge overlapping or adjacent ones. */
export function mergeIntervals(intervals: Interval[]): Interval[] {
  const sorted = intervals
    .filter((i) => i.end > i.start)
    .map((i) => ({ start: i.start, end: i.end }))
    .sort((a, b) => a.start - b.start || a.end - b.end)
  const out: Interval[] = []
  for (const iv of sorted) {
    const last = out[out.length - 1]
    if (last && iv.start <= last.end) {
      if (iv.end > last.end) last.end = iv.end
    } else {
      out.push({ ...iv })
    }
  }
  return out
}

/** Keep only the part of each interval inside [start, end]. */
export function clipIntervals(intervals: Interval[], start: number, end: number): Interval[] {
  return intervals
    .map((i) => ({ start: Math.max(i.start, start), end: Math.min(i.end, end) }))
    .filter((i) => i.end > i.start)
}

/** Free intervals = working window minus busy slots (busy is merged + clipped first). */
export function subtractBusy(windowStart: number, windowEnd: number, busy: Interval[]): Interval[] {
  const clipped = clipIntervals(mergeIntervals(busy), windowStart, windowEnd)
  const free: Interval[] = []
  let cursor = windowStart
  for (const b of clipped) {
    if (b.start > cursor) free.push({ start: cursor, end: b.start })
    cursor = Math.max(cursor, b.end)
  }
  if (cursor < windowEnd) free.push({ start: cursor, end: windowEnd })
  return free
}

/** Intervals present in both lists. */
export function intersectIntervals(a: Interval[], b: Interval[]): Interval[] {
  const out: Interval[] = []
  let i = 0
  let j = 0
  const A = mergeIntervals(a)
  const B = mergeIntervals(b)
  while (i < A.length && j < B.length) {
    const start = Math.max(A[i].start, B[j].start)
    const end = Math.min(A[i].end, B[j].end)
    if (end > start) out.push({ start, end })
    if (A[i].end < B[j].end) i++
    else j++
  }
  return out
}

export function isPointFree(free: Interval[], t: number): boolean {
  return free.some((i) => t >= i.start && t < i.end)
}

/** True when the whole [start, end] range is free. */
export function coversRange(free: Interval[], start: number, end: number): boolean {
  return free.some((i) => start >= i.start && end <= i.end)
}

/** True when any free interval overlaps [start, end]. */
export function overlapsRange(free: Interval[], start: number, end: number): boolean {
  return free.some((i) => i.start < end && i.end > start)
}

/** Longest interval (optionally clipped to [start, end]), or null. */
export function longestInterval(intervals: Interval[], start = -Infinity, end = Infinity): Interval | null {
  let best: Interval | null = null
  for (const iv of clipIntervals(intervals, start, end)) {
    if (!best || iv.end - iv.start > best.end - best.start) best = iv
  }
  return best
}

/** Minutes of free time inside [start, end]. */
export function freeMinutesIn(free: Interval[], start: number, end: number): number {
  return clipIntervals(free, start, end).reduce((acc, i) => acc + (i.end - i.start), 0)
}

export interface RankedItem<T> {
  item: T
  stretch: number
  free: Interval[]
}

/** Rank items by their longest free stretch inside [start, end], longest first. */
export function rankByLongestStretch<T>(
  items: T[],
  freeOf: (item: T) => Interval[],
  start: number,
  end: number
): RankedItem<T>[] {
  return items
    .map((item) => {
      const free = freeOf(item)
      const longest = longestInterval(free, start, end)
      return { item, free, stretch: longest ? longest.end - longest.start : 0 }
    })
    .sort((a, b) => b.stretch - a.stretch || String((a.item as any)?.name ?? "").localeCompare(String((b.item as any)?.name ?? "")))
}

export interface CommonSlotOptions {
  minDuration: number
  /** All of these members must be free for the whole slot. */
  requiredIds: string[]
  /** Alternatively: requiredIds must be free AND at least this many of majorityIds must be free. */
  majorityIds?: string[]
  majorityThreshold?: number
  stepMinutes?: number
}

/**
 * Scan a day in steps and merge contiguous qualifying windows into slots.
 * freeByMember keys are member ids; values are that member's free intervals for the day.
 */
export function findCommonSlotsForDay(
  date: string,
  freeByMember: Map<string, Interval[]>,
  windowStart: number,
  windowEnd: number,
  opts: CommonSlotOptions
): Slot[] {
  const step = opts.stepMinutes ?? 15
  const qualifying: Interval[] = []
  for (let s = windowStart; s + opts.minDuration <= windowEnd; s += step) {
    const e = s + opts.minDuration
    const covers = (id: string) => coversRange(freeByMember.get(id) ?? [], s, e)
    if (!opts.requiredIds.every(covers)) continue
    if (opts.majorityIds && opts.majorityThreshold !== undefined) {
      const count = opts.majorityIds.filter(covers).length
      if (count < opts.majorityThreshold) continue
    }
    qualifying.push({ start: s, end: e })
  }
  // Merge adjacent qualifying steps into maximal slots
  const merged: Interval[] = []
  for (const q of qualifying) {
    const last = merged[merged.length - 1]
    if (last && q.start <= last.end) last.end = Math.max(last.end, q.end)
    else merged.push({ ...q })
  }
  return merged
    .filter((i) => i.end - i.start >= opts.minDuration)
    .map((i) => ({ date, start: i.start, end: i.end }))
}

/** Top slots across days: longest first, then earliest. */
export function topSlots(slots: Slot[], n: number): Slot[] {
  return [...slots]
    .sort((a, b) => b.end - b.start - (a.end - a.start) || a.date.localeCompare(b.date) || a.start - b.start)
    .slice(0, n)
}

/** "3:00 PM" style 12-hour format for minutes from midnight. */
export function formatTime(minutes: number): string {
  const h24 = Math.floor(minutes / 60) % 24
  const m = minutes % 60
  const meridiem = h24 < 12 ? "AM" : "PM"
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12
  return `${h12}:${String(m).padStart(2, "0")} ${meridiem}`
}

/** "1 hour 30 minutes" / "45 minutes" / "1 hour". */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h > 0 && m > 0) return `${h} hour${h > 1 ? "s" : ""} ${m} minute${m > 1 ? "s" : ""}`
  if (h > 0) return `${h} hour${h > 1 ? "s" : ""}`
  return `${m} minute${m > 1 ? "s" : ""}`
}
