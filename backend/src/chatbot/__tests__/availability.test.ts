// Unit tests for pure availability / interval-intersection logic.
// Run: npm run test:bot  (node:test via tsx, no extra test framework)
import { describe, it } from "node:test"
import assert from "node:assert/strict"
import {
  clipIntervals,
  coversRange,
  findCommonSlotsForDay,
  formatTime,
  intersectIntervals,
  isPointFree,
  longestInterval,
  mergeIntervals,
  rankByLongestStretch,
  subtractBusy,
  topSlots,
} from "../availability.js"

describe("mergeIntervals", () => {
  it("merges overlapping intervals", () => {
    assert.deepEqual(
      mergeIntervals([{ start: 60, end: 120 }, { start: 90, end: 150 }]),
      [{ start: 60, end: 150 }]
    )
  })
  it("merges adjacent intervals", () => {
    assert.deepEqual(
      mergeIntervals([{ start: 60, end: 120 }, { start: 120, end: 180 }]),
      [{ start: 60, end: 180 }]
    )
  })
  it("keeps disjoint intervals and sorts them", () => {
    assert.deepEqual(
      mergeIntervals([{ start: 300, end: 360 }, { start: 60, end: 120 }]),
      [{ start: 60, end: 120 }, { start: 300, end: 360 }]
    )
  })
  it("drops empty intervals", () => {
    assert.deepEqual(mergeIntervals([{ start: 60, end: 60 }, { start: 70, end: 50 }]), [])
  })
})

describe("subtractBusy (free = window - busy)", () => {
  const W_START = 480 // 08:00
  const W_END = 1320 // 22:00

  it("returns the whole window when nothing is busy", () => {
    assert.deepEqual(subtractBusy(W_START, W_END, []), [{ start: W_START, end: W_END }])
  })
  it("returns nothing when busy covers the whole window", () => {
    assert.deepEqual(subtractBusy(W_START, W_END, [{ start: 0, end: 1440 }]), [])
  })
  it("splits free time around a mid-day class", () => {
    assert.deepEqual(subtractBusy(W_START, W_END, [{ start: 600, end: 660 }]), [
      { start: 480, end: 600 },
      { start: 660, end: 1320 },
    ])
  })
  it("handles busy slots crossing midnight (clipped to the working window)", () => {
    // Busy 23:00 -> 01:00 next day, given as 1380..1500
    assert.deepEqual(subtractBusy(W_START, W_END, [{ start: 1380, end: 1500 }]), [
      { start: 480, end: 1320 },
    ])
    // Busy 00:00 -> 09:00 given as 0..540: free starts at 09:00
    assert.deepEqual(subtractBusy(W_START, W_END, [{ start: 0, end: 540 }]), [
      { start: 540, end: 1320 },
    ])
  })
  it("handles overlapping busy slots", () => {
    assert.deepEqual(
      subtractBusy(W_START, W_END, [
        { start: 600, end: 700 },
        { start: 650, end: 720 },
      ]),
      [
        { start: 480, end: 600 },
        { start: 720, end: 1320 },
      ]
    )
  })
  it("treats a busy slot ending exactly at window start as not blocking", () => {
    assert.deepEqual(subtractBusy(W_START, W_END, [{ start: 420, end: 480 }]), [
      { start: 480, end: 1320 },
    ])
  })
})

describe("clipIntervals", () => {
  it("clips to the window", () => {
    assert.deepEqual(clipIntervals([{ start: 0, end: 600 }], 480, 1320), [{ start: 480, end: 600 }])
  })
})

describe("intersectIntervals", () => {
  it("finds common free time between two people", () => {
    const a = [{ start: 480, end: 720 }, { start: 840, end: 1080 }]
    const b = [{ start: 600, end: 960 }]
    assert.deepEqual(intersectIntervals(a, b), [
      { start: 600, end: 720 },
      { start: 840, end: 960 },
    ])
  })
  it("returns empty when there is no overlap", () => {
    assert.deepEqual(intersectIntervals([{ start: 480, end: 540 }], [{ start: 600, end: 660 }]), [])
  })
})

describe("point / range checks", () => {
  const free = [{ start: 480, end: 600 }, { start: 660, end: 1320 }]
  it("isPointFree respects boundaries (start inclusive, end exclusive)", () => {
    assert.equal(isPointFree(free, 480), true)
    assert.equal(isPointFree(free, 599), true)
    assert.equal(isPointFree(free, 600), false)
    assert.equal(isPointFree(free, 659), false)
    assert.equal(isPointFree(free, 660), true)
  })
  it("coversRange requires the whole range to be free", () => {
    assert.equal(coversRange(free, 480, 600), true)
    assert.equal(coversRange(free, 480, 660), false)
    assert.equal(coversRange(free, 600, 660), false)
  })
  it("longestInterval picks the longest stretch", () => {
    assert.deepEqual(longestInterval(free), { start: 660, end: 1320 })
    assert.equal(longestInterval([]), null)
  })
})

describe("rankByLongestStretch", () => {
  it("ranks by longest free stretch, longest first", () => {
    const items = [
      { name: "A", free: [{ start: 480, end: 600 }] },
      { name: "B", free: [{ start: 480, end: 1080 }] },
      { name: "C", free: [{ start: 480, end: 540 }] },
    ]
    const ranked = rankByLongestStretch(items, (i) => i.free, 480, 1320)
    assert.deepEqual(ranked.map((r) => r.item.name), ["B", "A", "C"])
    assert.deepEqual(ranked.map((r) => r.stretch), [600, 120, 60])
  })
})

describe("findCommonSlotsForDay", () => {
  const day = "2026-11-09"
  it("finds slots where everyone is free (all-required rule), one-member team included", () => {
    const freeByMember = new Map([
      ["m1", [{ start: 480, end: 1320 }]],
    ])
    const slots = findCommonSlotsForDay(day, freeByMember, 480, 1320, {
      minDuration: 60,
      requiredIds: ["m1"],
    })
    assert.equal(slots.length, 1)
    assert.deepEqual([slots[0].start, slots[0].end], [480, 1320])
  })

  it("finds the intersection across two members", () => {
    const freeByMember = new Map([
      ["m1", [{ start: 480, end: 720 }, { start: 840, end: 1320 }]],
      ["m2", [{ start: 600, end: 960 }]],
    ])
    const slots = findCommonSlotsForDay(day, freeByMember, 480, 1320, {
      minDuration: 60,
      requiredIds: ["m1", "m2"],
    })
    assert.deepEqual(slots.map((s) => [s.start, s.end]), [
      [600, 720],
      [840, 960],
    ])
  })

  it("returns no slots when there is no common free time", () => {
    const freeByMember = new Map([
      ["m1", [{ start: 480, end: 600 }]],
      ["m2", [{ start: 900, end: 1320 }]],
    ])
    assert.deepEqual(
      findCommonSlotsForDay(day, freeByMember, 480, 1320, { minDuration: 60, requiredIds: ["m1", "m2"] }),
      []
    )
  })

  it("respects the minimum duration", () => {
    const freeByMember = new Map([["m1", [{ start: 480, end: 510 }]]])
    assert.deepEqual(
      findCommonSlotsForDay(day, freeByMember, 480, 1320, { minDuration: 60, requiredIds: ["m1"] }),
      []
    )
  })

  it("supports the managers + majority rule", () => {
    // mgr free all day; of 4 members only 1 is free mid-day (not a majority),
    // while 3 of 4 are free in the evening (majority)
    const freeByMember = new Map<string, { start: number; end: number }[]>([
      ["mgr", [{ start: 480, end: 1320 }]],
      ["m1", [{ start: 900, end: 1320 }]],
      ["m2", [{ start: 900, end: 1320 }]],
      ["m3", [{ start: 900, end: 1320 }]],
      ["m4", [{ start: 480, end: 540 }]],
    ])
    const slots = findCommonSlotsForDay(day, freeByMember, 480, 1320, {
      minDuration: 60,
      requiredIds: ["mgr"],
      majorityIds: ["m1", "m2", "m3", "m4"],
      majorityThreshold: 3,
    })
    assert.deepEqual(slots.map((s) => [s.start, s.end]), [[900, 1320]])
  })
})

describe("topSlots", () => {
  it("returns the longest slots first, capped at n", () => {
    const slots = [
      { date: "2026-11-09", start: 480, end: 540 },
      { date: "2026-11-10", start: 480, end: 1320 },
      { date: "2026-11-09", start: 600, end: 900 },
      { date: "2026-11-10", start: 600, end: 700 },
    ]
    const top = topSlots(slots, 3)
    assert.equal(top.length, 3)
    assert.deepEqual([top[0].start, top[0].end], [480, 1320])
    assert.equal(top[0].date, "2026-11-10")
  })
})

describe("formatTime", () => {
  it("formats minutes as 12-hour time", () => {
    assert.equal(formatTime(0), "12:00 AM")
    assert.equal(formatTime(480), "8:00 AM")
    assert.equal(formatTime(720), "12:00 PM")
    assert.equal(formatTime(900), "3:00 PM")
    assert.equal(formatTime(1320), "10:00 PM")
    assert.equal(formatTime(1439), "11:59 PM")
  })
})
