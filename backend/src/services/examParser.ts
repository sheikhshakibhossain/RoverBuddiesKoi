import xlsx from "xlsx"
import { DayOfWeek } from "@prisma/client"

export interface ParsedExamRow {
  course: string
  date: string | null      // YYYY-MM-DD when the sheet provides a date
  day: DayOfWeek | null    // explicit day column (or derived from date)
  startTime: string       // HH:mm
  endTime: string         // HH:mm
  room?: string
  studentKey?: string     // optional University ID / email / name to target one member
}

const DAYS_MAP: Record<string, DayOfWeek> = {
  sun: "Sun", sunday: "Sun",
  mon: "Mon", monday: "Mon",
  tue: "Tue", tuesday: "Tue",
  wed: "Wed", wednesday: "Wed",
  thu: "Thu", thursday: "Thu",
  fri: "Fri", friday: "Fri",
  sat: "Sat", saturday: "Sat",
}

function pad(n: number): string {
  return n.toString().padStart(2, "0")
}

function convertTo24h(h: number, m: number, meridiem: string): string {
  const mer = meridiem.toUpperCase()
  if (mer === "AM") { if (h === 12) h = 0 }
  else { if (h !== 12) h += 12 }
  return `${pad(h)}:${pad(m)}`
}

// Accepts "10:00 AM - 11:30 AM", "10:00:AM - 11:30:AM", "10:00-11:30", Excel serials.
export function parseExamTimeRange(raw: any): { startTime: string; endTime: string } | null {
  if (raw === null || raw === undefined || raw === "") return null
  if (typeof raw === "number") {
    // Excel serial fraction of a day → start time. End time defaults to +90 min.
    const total = Math.round(raw * 24 * 60)
    const h = Math.floor(total / 60) % 24
    const m = total % 60
    const end = (h * 60 + m + 90) % (24 * 60)
    return { startTime: `${pad(h)}:${pad(m)}`, endTime: `${pad(Math.floor(end / 60))}:${pad(end % 60)}` }
  }
  const str = String(raw).trim()

  const uiu = str.match(/^(\d{1,2}):(\d{2}):(AM|PM)\s*[-–to]+\s*(\d{1,2}):(\d{2}):(AM|PM)$/i)
  if (uiu) {
    return {
      startTime: convertTo24h(+uiu[1], +uiu[2], uiu[3]),
      endTime: convertTo24h(+uiu[4], +uiu[5], uiu[6]),
    }
  }
  const std = str.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)\s*[-–to]+\s*(\d{1,2}):(\d{2})\s*(AM|PM)$/i)
  if (std) {
    return {
      startTime: convertTo24h(+std[1], +std[2], std[3]),
      endTime: convertTo24h(+std[4], +std[5], std[6]),
    }
  }
  const h24 = str.match(/^(\d{1,2}):(\d{2})\s*[-–to]+\s*(\d{1,2}):(\d{2})$/)
  if (h24) {
    return { startTime: `${pad(+h24[1])}:${h24[2]}`, endTime: `${pad(+h24[3])}:${h24[4]}` }
  }
  const single = str.match(/^(\d{1,2}):(\d{2})(?::(AM|PM))?$/i)
  if (single) {
    const start = single[3]
      ? convertTo24h(+single[1], +single[2], single[3])
      : `${pad(+single[1])}:${single[2]}`
    const [sh, sm] = start.split(":").map(Number)
    const endTotal = (sh * 60 + sm + 90) % (24 * 60)
    return { startTime: start, endTime: `${pad(Math.floor(endTotal / 60))}:${pad(endTotal % 60)}` }
  }
  return null
}

// Accepts "2026-12-20", "20/12/2026", "20-12-2026", Excel date serial, Date objects.
export function parseExamDate(raw: any): string | null {
  if (raw === null || raw === undefined || raw === "") return null
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return `${raw.getFullYear()}-${pad(raw.getMonth() + 1)}-${pad(raw.getDate())}`
  }
  if (typeof raw === "number") {
    // Excel serial date (days since 1899-12-30)
    const ms = Math.round((raw - 25569) * 86400 * 1000)
    const d = new Date(ms)
    if (Number.isNaN(d.getTime())) return null
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
  }
  const str = String(raw).trim()
  const iso = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (iso) return `${iso[1]}-${pad(+iso[2])}-${pad(+iso[3])}`
  const dmy = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/)
  if (dmy) {
    let year = +dmy[3]
    if (year < 100) year += 2000
    return `${year}-${pad(+dmy[2])}-${pad(+dmy[1])}`
  }
  const parsed = new Date(str)
  if (!Number.isNaN(parsed.getTime())) {
    return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`
  }
  return null
}

function dayFromDate(date: string): DayOfWeek | null {
  const d = new Date(`${date}T00:00:00`)
  if (Number.isNaN(d.getTime())) return null
  return (["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as DayOfWeek[])[d.getDay()]
}

const ALIASES: Record<string, string[]> = {
  course: ["course", "course title", "subject", "course name", "course code", "formal code", "subject name"],
  date: ["date", "exam date", "day date"],
  day: ["day", "weekday"],
  start: ["start time", "start", "from", "time from", "begin", "starttime", "start_time"],
  end: ["end time", "end", "to", "time to", "finish", "endtime", "end_time"],
  time: ["time slot", "time", "class time", "slot", "exam time"],
  room: ["room", "venue", "location", "room no", "classroom", "hall"],
  student: ["student id", "university id", "student", "id", "email", "student email", "roll"],
}

export function parseExamExcel(buffer: Buffer): ParsedExamRow[] {
  const workbook = xlsx.read(buffer, { type: "buffer", cellDates: true })
  const sheetName = workbook.SheetNames[0]
  if (!sheetName) return []
  const sheet = workbook.Sheets[sheetName]
  const rows: any[][] = xlsx.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: "" })

  let headerRowIdx = -1
  let map: Record<string, number> = {}
  for (let r = 0; r < Math.min(rows.length, 20); r++) {
    const row = rows[r]
    if (!row) continue
    const temp: Record<string, number> = {}
    for (let c = 0; c < row.length; c++) {
      const cell = String(row[c] || "").trim().toLowerCase()
      for (const [field, aliases] of Object.entries(ALIASES)) {
        if (aliases.includes(cell) && temp[field] === undefined) temp[field] = c
      }
    }
    if (temp.course !== undefined && (temp.time !== undefined || temp.start !== undefined)) {
      map = temp
      headerRowIdx = r
      break
    }
  }
  if (headerRowIdx === -1) return []

  const parsed: ParsedExamRow[] = []
  for (let r = headerRowIdx + 1; r < rows.length; r++) {
    const row = rows[r]
    if (!row || row.length === 0) continue
    const course = map.course !== undefined ? String(row[map.course] || "").trim() : ""
    if (!course) continue

    const timeRaw = map.time !== undefined ? row[map.time] : undefined
    let range = parseExamTimeRange(timeRaw)
    if (!range && map.start !== undefined) {
      const startRaw = row[map.start]
      const endRaw = map.end !== undefined ? row[map.end] : undefined
      const startParsed = parseExamTimeRange(startRaw)
      if (startParsed) {
        range = {
          startTime: startParsed.startTime,
          endTime: endRaw !== undefined && endRaw !== "" ? (parseExamTimeRange(endRaw)?.startTime ?? startParsed.endTime) : startParsed.endTime,
        }
      }
    }
    if (!range) continue

    const date = map.date !== undefined ? parseExamDate(row[map.date]) : null
    let day: DayOfWeek | null = null
    if (map.day !== undefined) {
      day = DAYS_MAP[String(row[map.day] || "").trim().toLowerCase()] ?? null
    }
    if (!day && date) day = dayFromDate(date)

    const room = map.room !== undefined ? String(row[map.room] || "").trim() : ""
    const studentKey = map.student !== undefined ? String(row[map.student] || "").trim() : ""

    parsed.push({
      course,
      date,
      day,
      startTime: range.startTime,
      endTime: range.endTime,
      room: room || undefined,
      studentKey: studentKey || undefined,
    })
  }
  return parsed
}
