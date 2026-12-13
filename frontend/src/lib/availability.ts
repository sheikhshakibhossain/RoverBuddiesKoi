import { AvailStatus, ClassSlot, DayOfWeek, Member } from "@/types/app"
import { format12Hour, getDhakaTimeParts, timeToMinutes } from "@/lib/time"
import { Check } from "lucide-react"

export function computeLiveAvailability(
  schedule: ClassSlot[],
  overrideDay?: DayOfWeek,
  overrideTimeStr?: string
): {
  status: AvailStatus
  nextChange: string
  currentClass?: string
  remainingMin?: number
} {
  if (!schedule || schedule.length === 0) {
    return {
      status: "missing",
      nextChange: "Routine not uploaded",
    }
  }

  const dhakaNow = getDhakaTimeParts()
  const targetDay = overrideDay || dhakaNow.day
  const currentMins = overrideTimeStr ? timeToMinutes(overrideTimeStr) : dhakaNow.totalMinutes

  const todayClasses = schedule.filter(s => s.day === targetDay)
  if (todayClasses.length === 0) {
    return {
      status: "free",
      nextChange: "Free all day",
    }
  }

  // 1. Check if currently in class
  for (const slot of todayClasses) {
    const startMins = timeToMinutes(slot.startTime)
    const endMins = timeToMinutes(slot.endTime)

    if (currentMins >= startMins && currentMins < endMins) {
      const remainingMin = endMins - currentMins
      return {
        status: "in-class",
        nextChange: `Free at ${format12Hour(slot.endTime)}`,
        currentClass: slot.course,
        remainingMin,
      }
    }
  }

  // 2. Check if class starting soon (within 30 mins)
  const upcoming = todayClasses
    .map(slot => ({ slot, startMins: timeToMinutes(slot.startTime) }))
    .filter(x => x.startMins > currentMins)
    .sort((a, b) => a.startMins - b.startMins)

  if (upcoming.length > 0) {
    const next = upcoming[0]
    const diff = next.startMins - currentMins
    if (diff <= 30) {
      return {
        status: "soon",
        nextChange: `Class in ${diff} min`,
        currentClass: next.slot.course,
      }
    }
    return {
      status: "free",
      nextChange: `Free until ${format12Hour(next.slot.startTime)}`,
    }
  }

  return {
    status: "free",
    nextChange: "Free rest of the day",
  }
}

export function enrichMemberWithLiveStatus(m: Member): Member {
  const live = computeLiveAvailability(m.schedule)
  return {
    ...m,
    status: live.status,
    nextChange: live.nextChange,
    currentClass: live.currentClass,
    remainingMin: live.remainingMin,
  }
}

export function isFreeAt(member: Member, day: DayOfWeek, time: string): boolean {
  if (!member.schedule || member.schedule.length === 0) return false
  const tMin = timeToMinutes(time)
  return !member.schedule.some(slot => {
    if (slot.day !== day) return false
    const startMins = timeToMinutes(slot.startTime)
    const endMins = timeToMinutes(slot.endTime)
    return tMin >= startMins && tMin < endMins
  })
}

export function isFreeDuringInterval(
  schedule: ClassSlot[],
  day: DayOfWeek,
  startTimeStr: string,
  endTimeStr: string
): { isFree: boolean; conflictCourse?: string } {
  if (!schedule || schedule.length === 0) return { isFree: false }
  const startMins = timeToMinutes(startTimeStr)
  const endMins = timeToMinutes(endTimeStr)

  for (const slot of schedule) {
    if (slot.day !== day) continue
    const slotStart = timeToMinutes(slot.startTime)
    const slotEnd = timeToMinutes(slot.endTime)

    if (startMins < slotEnd && endMins > slotStart) {
      return { isFree: false, conflictCourse: slot.course }
    }
  }
  return { isFree: true }
}
