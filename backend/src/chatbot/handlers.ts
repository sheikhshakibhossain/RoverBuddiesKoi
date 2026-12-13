// Intent handlers: turn parsed intent + entities into a short plain-text reply.
// Read-only: handlers only read the database (via the busy-slot adapter and
// the scoped member list passed in). They never create, edit or delete anything.

import { getBusySlots, freeIntervalsFor } from "./busy-slots.js"
import {
  coversRange,
  findCommonSlotsForDay,
  formatDuration,
  formatTime,
  isPointFree,
  longestInterval,
  overlapsRange,
  rankByLongestStretch,
  topSlots,
  type Interval,
} from "./availability.js"
import { addDays, dateLabel, dateRange } from "./dates.js"
import { DEFAULT_MIN_SLOT_MINUTES, MAX_NAMES_IN_REPLY, WORK_END_MIN, WORK_START_MIN } from "./config.js"
import { queryWindow, type ParsedQuery, type TimeQuery } from "./parser.js"
import type { ChatMember, ChatSubteam, ChatTask } from "./entities.js"

export interface ChatUser {
  id: string
  name: string
  role: string
  organizationId: string
  teamId: string | null
  subteamIds: string[]
}

export interface HandlerContext {
  user: ChatUser
  /** Members the viewer may see (already scoped by visibleUsersWhere, blocked users removed). */
  members: ChatMember[]
  /** Org-wide directory for team_info (names + roles only, no contact details). */
  orgMembers: ChatMember[]
  orgSubteams: ChatSubteam[]
  parsed: ParsedQuery
  subteams: ChatSubteam[]
  team: string | null
  teams: string[]
  majority: boolean
  tasks: ChatTask[]
  taskQuery: string
  member: ChatMember | null
  skill: string | null
  roles: string[]
}

const isManager = (m: ChatMember) => m.role === "SUBTEAM_MANAGER"
const isTeamManager = (m: ChatMember) => m.role === "TEAM_MANAGER"

function names(list: ChatMember[]): string {
  const shown = list.slice(0, MAX_NAMES_IN_REPLY).map((m) => m.name)
  const extra = list.length - shown.length
  return extra > 0 ? `${shown.join(", ")} and ${extra} more` : shown.join(", ")
}

function refusal(what: string): string {
  return `Sorry, I can't share ${what} — it's outside what you can see in the app.`
}

function freeForQuery(free: Interval[], tq: TimeQuery): boolean {
  switch (tq.kind) {
    case "point": return isPointFree(free, tq.minutes)
    case "range": return coversRange(free, tq.start, tq.end)
    case "after": return overlapsRange(free, tq.minutes, WORK_END_MIN)
    case "before": return overlapsRange(free, WORK_START_MIN, tq.minutes)
  }
}

function describeWindow(tq: TimeQuery | null, date: string, today: string): string {
  const when = dateLabel(date, today)
  if (!tq) return `now (${when})`
  switch (tq.kind) {
    case "point": return `at ${formatTime(tq.minutes)} ${when}`
    case "range": return `between ${formatTime(tq.start)} and ${formatTime(tq.end)} ${when}`
    case "after": return `after ${formatTime(tq.minutes)} ${when}`
    case "before": return `before ${formatTime(tq.minutes)} ${when}`
  }
}

/** Resolve the effective time query: explicit, or "now" by default. */
function effectiveTimeQuery(parsed: ParsedQuery, today: string): TimeQuery {
  if (parsed.timeQuery) return parsed.timeQuery
  const now = new Date()
  // Default: now in Dhaka time, today. (The router passes dhakaNow via parsed.date.)
  return { kind: "point", date: parsed.date, minutes: dhakaNowMinutes(now) }
}

function dhakaNowMinutes(now: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Dhaka",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now)
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0)
  return (get("hour") % 24) * 60 + get("minute")
}

async function freeMapFor(
  members: ChatMember[],
  dates: string[]
): Promise<Map<string, Map<string, Interval[]>>> {
  const start = dates[0]
  const end = dates[dates.length - 1]
  const out = new Map<string, Map<string, Interval[]>>()
  for (const d of dates) out.set(d, new Map())
  await Promise.all(
    members.map(async (m) => {
      const busy = await getBusySlots(m.id, start, end)
      for (const d of dates) out.get(d)!.set(m.id, freeIntervalsFor(busy.get(d) ?? []))
    })
  )
  return out
}

function subteamMembers(ctx: HandlerContext, subteam: ChatSubteam): ChatMember[] {
  return ctx.members.filter((m) => m.subteamIds.includes(subteam.id))
}

/** Apply team, sub-team and skill filters (each narrows the pool further). */
function applyFilters(
  members: ChatMember[],
  ctx: HandlerContext
): { pool: ChatMember[]; scopeLabel: string; refusal: string | null } {
  let pool = members
  const labels: string[] = []
  if (ctx.team) {
    pool = pool.filter((m) => m.teamName === ctx.team)
    if (pool.length === 0) return { pool, scopeLabel: "", refusal: refusal(`members of team ${ctx.team}`) }
    labels.push(ctx.team)
  }
  if (ctx.subteams.length > 0) {
    const ids = new Set(ctx.subteams.map((s) => s.id))
    pool = pool.filter((m) => m.subteamIds.some((id) => ids.has(id)))
    if (pool.length === 0) return { pool, scopeLabel: "", refusal: refusal(`members of ${ctx.subteams[0].name}`) }
    labels.push(ctx.subteams[0].name)
  }
  if (ctx.skill) {
    pool = pool.filter((m) => (m.skills ?? []).some((s) => s.toLowerCase() === ctx.skill!.toLowerCase()))
    labels.push(`${ctx.skill} skill`)
  }
  const scopeLabel = labels.length > 0 ? ` (${labels.join(" + ")})` : ""
  return { pool, scopeLabel, refusal: null }
}

// ─── who_is_free ────────────────────────────────────────────────────────────

export async function handleWhoIsFree(ctx: HandlerContext): Promise<string> {
  const { parsed, members } = ctx
  const today = parsed.today
  const { pool, scopeLabel, refusal: refused } = applyFilters(members, ctx)
  if (refused) return refused
  const tq = effectiveTimeQuery(parsed, today)
  const freeMap = await freeMapFor(pool, [tq.date])
  const dayFree = freeMap.get(tq.date)!
  const free = pool.filter((m) => freeForQuery(dayFree.get(m.id) ?? [], tq))
  if (free.length === 0) return `No one is free ${describeWindow(tq, tq.date, today)}${scopeLabel}.`
  return `${free.length} ${free.length === 1 ? "person is" : "people are"} free ${describeWindow(tq, tq.date, today)}${scopeLabel}: ${names(free)}.`
}

// ─── find_available_members ────────────────────────────────────────────────

export async function handleFindAvailableMembers(ctx: HandlerContext): Promise<string> {
  const { parsed, members } = ctx
  const want = parsed.count ?? 1
  const { pool, scopeLabel, refusal: refused } = applyFilters(members, ctx)
  if (refused) return refused
  const tq = effectiveTimeQuery(parsed, parsed.date)
  const { start, end } = queryWindow(parsed)
  const freeMap = await freeMapFor(pool, [tq.date])
  const dayFree = freeMap.get(tq.date)!

  const candidates = pool.filter((m) => freeForQuery(dayFree.get(m.id) ?? [], tq))
  const ranked = rankByLongestStretch(candidates, (m) => dayFree.get(m.id) ?? [], start, end)
  const chosen = ranked.slice(0, want)
  const scope = scopeLabel ? ` from${scopeLabel}` : ""
  if (chosen.length === 0) {
    return `No free members found${scope} ${describeWindow(tq, tq.date, parsed.today)}.`
  }
  const detail = chosen
    .map(({ item, free }) => {
      const longest = longestInterval(free, start, end)
      const until = longest ? ` (free ${formatTime(longest.start)} - ${formatTime(longest.end)})` : ""
      return `${item.name}${until}`
    })
    .join(", ")
  const foundNote = chosen.length < want ? `Found ${chosen.length} of ${want} requested: ` : ""
  return `${foundNote}${chosen.length} free member${chosen.length === 1 ? "" : "s"}${scope} ${describeWindow(tq, tq.date, parsed.today)}: ${detail}.`
}

// ─── member_availability ───────────────────────────────────────────────────

export async function handleMemberAvailability(ctx: HandlerContext): Promise<string> {
  const { parsed, member } = ctx
  if (!member) return "Which member did you mean?"
  // Permission: the member must be in the viewer's visible set.
  if (!ctx.members.some((m) => m.id === member.id)) {
    return refusal(`availability for ${member.name}`)
  }
  const tq = effectiveTimeQuery(parsed, parsed.date)
  const busy = await getBusySlots(member.id, tq.date, tq.date)
  const busyDay = busy.get(tq.date) ?? []
  const free = freeIntervalsFor(busyDay)
  const at = tq.kind === "point" ? tq.minutes : tq.kind === "after" ? tq.minutes : tq.kind === "before" ? tq.minutes - 1 : tq.start
  const dateLabelText = dateLabel(tq.date, parsed.today)
  if (isPointFree(free, at)) {
    const interval = free.find((i) => at >= i.start && at < i.end)!
    const until = interval.end < WORK_END_MIN ? ` until ${formatTime(interval.end)}` : ""
    const atLabel = tq.kind === "point"
      ? parsed.timeQuery
        ? `at ${formatTime(at)}`
        : "now"
      : describeWindow(tq, tq.date, parsed.today)
    return `${member.name} is free ${atLabel} ${dateLabelText}${until}.`
  }
  const nextFree = free.find((i) => i.end > at)
  const busyNow = busyDay.find((b) => at >= b.start && at < b.end)
  const busyNote = busyNow?.label ? ` (${busyNow.label})` : ""
  if (nextFree) {
    return `${member.name} is busy ${describeWindow(tq, tq.date, parsed.today)}${busyNote} — free from ${formatTime(nextFree.start)} ${dateLabelText}.`
  }
  return `${member.name} is busy all day ${dateLabelText} (working window ${formatTime(WORK_START_MIN)} - ${formatTime(WORK_END_MIN)}).`
}

// ─── member_next_free ("When will X be free?") ─────────────────────────────

export async function handleMemberNextFree(ctx: HandlerContext): Promise<string> {
  const { parsed, member } = ctx
  if (!member) return "Which member did you mean?"
  if (!ctx.members.some((m) => m.id === member.id)) {
    return refusal(`availability for ${member.name}`)
  }
  const date = parsed.date
  const busy = await getBusySlots(member.id, date, date)
  const free = freeIntervalsFor(busy.get(date) ?? [])
  const now = date === parsed.today ? dhakaNowMinutes(new Date()) : WORK_START_MIN
  const dateLabelText = dateLabel(date, parsed.today)

  const current = free.find((i) => now >= i.start && now < i.end)
  if (current) {
    const until = current.end < WORK_END_MIN ? ` until ${formatTime(current.end)}` : " for the rest of the day"
    return `${member.name} is free now${until} ${dateLabelText}.`
  }
  const next = free.find((i) => i.start > now)
  if (next) {
    return `${member.name} will be free from ${formatTime(next.start)} ${dateLabelText} (free until ${formatTime(next.end)}).`
  }
  return `${member.name} has no free time left ${dateLabelText} (working window ${formatTime(WORK_START_MIN)} - ${formatTime(WORK_END_MIN)}).`
}

// ─── member_classes ("What are X's classes / routine?") ────────────────────

export async function handleMemberClasses(ctx: HandlerContext): Promise<string> {
  const { parsed, member } = ctx
  if (!member) return "Which member did you mean?"
  if (!ctx.members.some((m) => m.id === member.id)) {
    return refusal(`routine for ${member.name}`)
  }
  const date = parsed.date
  const busy = await getBusySlots(member.id, date, date)
  const slots = [...(busy.get(date) ?? [])].sort((a, b) => a.start - b.start)
  const when = dateLabel(date, parsed.today)
  if (slots.length === 0) return `${member.name} has no classes ${when}.`
  const lines = slots.map((s) => `- ${formatTime(s.start)} - ${formatTime(s.end)}${s.label ? ` (${s.label})` : ""}`)
  return `${member.name}'s classes ${when}:\n${lines.join("\n")}`
}

// ─── member_free_times ("What are X's free times today/tomorrow?") ─────────

export async function handleMemberFreeTimes(ctx: HandlerContext): Promise<string> {
  const { parsed, member } = ctx
  if (!member) return "Which member did you mean?"
  if (!ctx.members.some((m) => m.id === member.id)) {
    return refusal(`free times for ${member.name}`)
  }
  const date = parsed.date
  const busy = await getBusySlots(member.id, date, date)
  const free = freeIntervalsFor(busy.get(date) ?? [])
  const when = dateLabel(date, parsed.today)
  if (free.length === 0) {
    return `${member.name} has no free time ${when} (working window ${formatTime(WORK_START_MIN)} - ${formatTime(WORK_END_MIN)}).`
  }
  if (free.length === 1 && free[0].start <= WORK_START_MIN && free[0].end >= WORK_END_MIN) {
    return `${member.name} is free all day ${when}.`
  }
  const lines = free.map((i) => `- ${formatTime(i.start)} - ${formatTime(i.end)} (${formatDuration(i.end - i.start)})`)
  return `${member.name}'s free times ${when}:\n${lines.join("\n")}`
}

// ─── member_week_free ("Total free time list for the week") ────────────────

export async function handleMemberWeekFree(ctx: HandlerContext): Promise<string> {
  const { parsed, member } = ctx
  if (!member) return "Which member did you mean?"
  if (!ctx.members.some((m) => m.id === member.id)) {
    return refusal(`weekly free time for ${member.name}`)
  }
  const dates = parsed.dates && parsed.dates.length > 0 ? parsed.dates : dateRange(parsed.today, addDays(parsed.today, 6))
  const busy = await getBusySlots(member.id, dates[0], dates[dates.length - 1])
  const lines: string[] = []
  let total = 0
  for (const d of dates) {
    const free = freeIntervalsFor(busy.get(d) ?? [])
    const minutes = free.reduce((acc, i) => acc + (i.end - i.start), 0)
    total += minutes
    lines.push(minutes > 0
      ? `- ${dateLabel(d, parsed.today)}: ${formatDuration(minutes)} free`
      : `- ${dateLabel(d, parsed.today)}: no free time`)
  }
  return `${member.name}'s free time (${dates.length} days):\n${lines.join("\n")}\nTotal: ${formatDuration(total)} free.`
}

// ─── member_week_classes ("Arman's class times this week") ─────────────────

export async function handleMemberWeekClasses(ctx: HandlerContext): Promise<string> {
  const { parsed, member } = ctx
  if (!member) return "Which member did you mean?"
  if (!ctx.members.some((m) => m.id === member.id)) {
    return refusal(`weekly class times for ${member.name}`)
  }
  const dates = parsed.dates && parsed.dates.length > 0 ? parsed.dates : dateRange(parsed.today, addDays(parsed.today, 6))
  const busy = await getBusySlots(member.id, dates[0], dates[dates.length - 1])
  const lines: string[] = []
  let total = 0
  for (const d of dates) {
    const slots = [...(busy.get(d) ?? [])].sort((a, b) => a.start - b.start)
    const minutes = slots.reduce((acc, s) => acc + (s.end - s.start), 0)
    total += minutes
    const detail = slots.length > 0
      ? slots.map((s) => `${formatTime(s.start)} - ${formatTime(s.end)}${s.label ? ` (${s.label})` : ""}`).join(", ")
      : "no classes"
    lines.push(`- ${dateLabel(d, parsed.today)}: ${detail}`)
  }
  return `${member.name}'s classes (${dates.length} days):\n${lines.join("\n")}\nTotal class time: ${formatDuration(total)}.`
}

// ─── common_meeting_slots ──────────────────────────────────────────────────

export async function handleCommonMeetingSlots(ctx: HandlerContext): Promise<string> {
  const { parsed, subteams, teams, majority: wantMajority } = ctx
  // Meeting scheduling is reserved for managers + the org owner.
  if (ctx.user.role === "MEMBER") {
    return "Meeting scheduling is handled by managers. Please ask your sub-team manager or team manager for a meeting time — I can still help you check availability and skills."
  }
  const minDuration = parsed.durationMin ?? DEFAULT_MIN_SLOT_MINUTES
  const today = parsed.today
  const dates = parsed.dates && parsed.dates.length > 0 ? parsed.dates : [today, addDays(today, 1)]

  // Groups = named sub-teams and/or teams (visible set only).
  // Same-name sub-teams (e.g. "Software" in two teams) merge into one group.
  const byLabel = new Map<string, Map<string, ChatMember>>()
  const addToGroup = (label: string, member: ChatMember) => {
    if (!byLabel.has(label)) byLabel.set(label, new Map())
    byLabel.get(label)!.set(member.id, member)
  }
  for (const st of subteams) {
    for (const m of subteamMembers(ctx, st)) addToGroup(st.name, m)
  }
  for (const tm of teams) {
    for (const m of ctx.members.filter((m) => m.teamName === tm)) addToGroup(tm, m)
  }
  if (byLabel.size === 0) {
    const label = subteams[0]?.name ?? teams[0] ?? "that group"
    return refusal(`members of ${label}`)
  }
  const groups = [...byLabel.entries()].map(([label, map]) => ({ label, members: [...map.values()] }))

  const union = new Map<string, ChatMember>()
  for (const g of groups) for (const m of g.members) union.set(m.id, m)
  const everyone = [...union.values()]
  const freeMap = await freeMapFor(everyone, dates)
  const names = groups.map((g) => g.label).join(" and ")
  const countsFor = (slot: { date: string; start: number; end: number }) =>
    everyone.filter((m) => coversRange(freeMap.get(slot.date)!.get(m.id) ?? [], slot.start, slot.end)).length

  const scan = (requiredIds: string[], majorityIds?: string[], majorityThreshold?: number): ReturnType<typeof findCommonSlotsForDay>[] => {
    const slots: ReturnType<typeof findCommonSlotsForDay> = []
    for (const d of dates) {
      const dayMap = new Map<string, Interval[]>()
      for (const m of everyone) dayMap.set(m.id, freeMap.get(d)!.get(m.id) ?? [])
      slots.push(...findCommonSlotsForDay(d, dayMap, WORK_START_MIN, WORK_END_MIN, {
        minDuration,
        requiredIds,
        majorityIds,
        majorityThreshold,
      }))
    }
    return slots
  }

  const allIds = everyone.map((m) => m.id)
  const managers = everyone.filter(isManager)
  const regularMembers = everyone.filter((m) => !isManager(m))
  const majorityIds = regularMembers.map((m) => m.id)
  const threshold = Math.floor(majorityIds.length / 2) + 1
  const slotLines = (slots: ReturnType<typeof findCommonSlotsForDay>[], withCounts = false) =>
    slots.map((s) => {
      const when = `${dateLabel(s.date, today)} ${formatTime(s.start)} - ${formatTime(s.end)} (${formatDuration(s.end - s.start)})`
      return withCounts ? `- ${when} (${countsFor(s)} of ${everyone.length} free)` : `- ${when}`
    })

  // Single group: "When is Software all free?" / "When is Software majority free?"
  if (groups.length === 1) {
    const strict = topSlots(scan(allIds), 3)
    if (!wantMajority && strict.length > 0) {
      return `All-free slots for ${names} (everyone free, at least ${formatDuration(minDuration)}):\n${slotLines(strict).join("\n")}`
    }
    const relaxed = topSlots(scan(managers.map((m) => m.id), majorityIds, threshold), 3)
    if (relaxed.length > 0) {
      const rule = wantMajority
        ? `majority rule (all managers plus ${threshold} of ${majorityIds.length} members)`
        : `no slot works for everyone, so I used the majority rule (all managers plus ${threshold} of ${majorityIds.length} members)`
      return `Majority slots for ${names} (${rule}):\n${slotLines(relaxed, true).join("\n")}`
    }
    return `No slot found for ${names} in ${dates.map((d) => dateLabel(d, today)).join(", ")} (at least ${formatDuration(minDuration)}).`
  }

  const strict = topSlots(scan(allIds), 3)
  if (strict.length > 0) {
    return `Common slots for ${names} (everyone across ${groups.length} groups free, at least ${formatDuration(minDuration)}):\n${slotLines(strict).join("\n")}`
  }

  // Fallback rule: all managers + a majority of members
  const relaxed = topSlots(scan(managers.map((m) => m.id), majorityIds, threshold), 3)
  if (relaxed.length > 0) {
    return `No slot works for everyone in ${names}, so I used a relaxed rule: all managers plus a majority of members (${threshold} of ${majorityIds.length}).\n${slotLines(relaxed, true).join("\n")}`
  }

  return `No common slot found for ${names} in ${dates.map((d) => dateLabel(d, today)).join(", ")} (at least ${formatDuration(minDuration)}). Try a longer window or fewer sub-teams.`
}

// ─── member_skills (approved skills only) ──────────────────────────────────

export async function handleMemberSkills(ctx: HandlerContext): Promise<string> {
  const { member, skill } = ctx
  if (!member) return "Which member did you mean?"
  // Permission: member must be in the viewer's visible set
  const visible = ctx.members.find((m) => m.id === member.id)
  if (!visible) return refusal(`skills for ${member.name}`)
  const skills = [...new Set(visible.skills ?? [])].sort()
  if (skill) {
    const has = skills.some((s) => s.toLowerCase() === skill.toLowerCase())
    return has
      ? `Yes, ${member.name} has ${skill} (approved).`
      : `No, ${member.name} does not have ${skill} approved.`
  }
  if (skills.length === 0) return `${member.name} has no approved skills yet.`
  return `${member.name} has ${skills.length} approved ${skills.length === 1 ? "skill" : "skills"}: ${skills.join(", ")}.`
}

// ─── skill_members (members with an approved skill) ────────────────────────

export async function handleSkillMembers(ctx: HandlerContext): Promise<string> {
  const { parsed, members, skill } = ctx
  if (!skill) return "Which skill did you mean?"
  const withSkill = members.filter((m) =>
    (m.skills ?? []).some((s) => s.toLowerCase() === skill.toLowerCase())
  )
  // Optional availability filter when the user named a time
  const hasTime = !!parsed.timeQuery || parsed.wantsNow
  if (hasTime && withSkill.length > 0) {
    const tq = effectiveTimeQuery(parsed, parsed.date)
    const freeMap = await freeMapFor(withSkill, [tq.date])
    const dayFree = freeMap.get(tq.date)!
    const free = withSkill.filter((m) => freeForQuery(dayFree.get(m.id) ?? [], tq))
    if (free.length === 0) {
      return `No members with ${skill} are free ${describeWindow(tq, tq.date, parsed.today)} (${withSkill.length} ${withSkill.length === 1 ? "has" : "have"} ${skill} in total).`
    }
    return `${free.length} ${free.length === 1 ? "member with" : "members with"} ${skill} ${free.length === 1 ? "is" : "are"} free ${describeWindow(tq, tq.date, parsed.today)}: ${names(free)}.`
  }
  if (withSkill.length === 0) return `No members have ${skill} approved yet.`
  return `${withSkill.length} ${withSkill.length === 1 ? "member has" : "members have"} ${skill}: ${names(withSkill)}.`
}

// ─── task_lookup ("Who is working on <task>?") ─────────────────────────────

function tokenize(s: string): string[] {
  return s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((t) => t.length > 2)
}

export interface TaskMatch {
  task: ChatTask
  score: number
}

/** Rank tasks against a query: exact contains > token overlap > typo closeness. */
export function matchTasks(query: string, tasks: ChatTask[]): TaskMatch[] {
  const q = query.toLowerCase().trim()
  const qTokens = tokenize(q)
  return tasks
    .map((task) => {
      const title = task.title.toLowerCase()
      if (title.includes(q) || q.includes(title)) return { task, score: 100 }
      const tTokens = tokenize(title)
      const overlap = qTokens.filter((t) => tTokens.includes(t)).length
      const fraction = qTokens.length > 0 ? overlap / qTokens.length : 0
      return { task, score: Math.round(fraction * 100) }
    })
    .filter((m) => m.score > 0)
    .sort((a, b) => b.score - a.score || a.task.title.localeCompare(b.task.title))
}

export async function handleTaskLookup(ctx: HandlerContext): Promise<string> {
  const query = ctx.taskQuery.trim()
  if (!query) return "Which task?"
  const tasks = ctx.tasks
  if (tasks.length === 0) return "I can't see any tasks in your scope."
  const ranked = matchTasks(query, tasks)
  const matches = ranked.filter((m) => m.score >= 50)
  if (matches.length === 0) {
    const suggestions = ranked.slice(0, 3).map((m) => `"${m.task.title}"`)
    const hint = suggestions.length > 0
      ? ` Did you mean ${suggestions.join(" or ")}?`
      : ` Tasks I can see: ${tasks.slice(0, 5).map((t) => `"${t.title}"`).join(", ")}${tasks.length > 5 ? ", ..." : ""}.`
    return `No task found matching "${query}".${hint} Try the full task name.`
  }
  const lines = matches.slice(0, 5).map(({ task }) => {
    const who = task.assigneeName
      ? `${task.assigneeName} is working on it`
      : task.assignedSubteamName
        ? `assigned to the ${task.assignedSubteamName} team`
        : "currently unassigned"
    const due = task.due ? ` Due ${task.due}.` : ""
    return `- "${task.title}" (${task.projectName}): ${who} (${task.status}).${due}`
  })
  const extra = matches.length > 5 ? `\n…and ${matches.length - 5} more.` : ""
  return `Working on "${query}":\n${lines.join("\n")}${extra}`
}

// ─── team_info ─────────────────────────────────────────────────────────────

export async function handleTeamInfo(ctx: HandlerContext): Promise<string> {
  const { user, members, orgMembers, orgSubteams, subteams, roles } = ctx
  const wantsLead = roles.includes("lead")
  const wantsTeamManager = roles.includes("team-manager")
  const wantsManager = roles.includes("manager")
  const wantsMembers = roles.includes("member") || (!wantsLead && !wantsTeamManager && !wantsManager)

  // Sub-team scoped answers. Restrict to the viewer's team unless owner.
  // Same-name sub-teams across teams are treated as one combined group.
  if (subteams.length > 0) {
    const st = subteams[0]
    const isOwner = user.role === "ORG_OWNER"
    const inScope = subteams.filter((s) => isOwner || !user.teamId || s.teamId === user.teamId)
    if (inScope.length === 0) {
      return refusal(`info about ${st.name}`)
    }
    const inScopeIds = new Set(inScope.map((s) => s.id))
    const hasIn = (m: ChatMember) => m.subteamIds.some((id) => inScopeIds.has(id))
    if (wantsManager || wantsLead || wantsTeamManager) {
      // "Who is the lead/manager of X" with a sub-team still means the sub-team manager
      const mgrs = orgMembers.filter((m) => m.role === "SUBTEAM_MANAGER" && hasIn(m))
      if (mgrs.length === 0) return `There is no ${st.name} manager yet.`
      return `The ${st.name} manager is ${names(mgrs)}.`
    }
    if (wantsMembers) {
      const inSubteam = orgMembers.filter(hasIn)
      if (inSubteam.length === 0) return `No members in ${st.name} yet.`
      const lines = inSubteam.map((m) => `${m.name} (${roleLabel(m.role)})`)
      return `${st.name} has ${inSubteam.length} ${inSubteam.length === 1 ? "person" : "people"}: ${lines.slice(0, MAX_NAMES_IN_REPLY).join(", ")}${inSubteam.length > MAX_NAMES_IN_REPLY ? ` and ${inSubteam.length - MAX_NAMES_IN_REPLY} more` : ""}.`
    }
  }

  if (wantsLead) {
    const leads = orgMembers.filter((m) => m.role === "ORG_OWNER")
    if (leads.length === 0) return "There is no team lead assigned yet."
    return `The team lead is ${names(leads)}.`
  }

  if (wantsTeamManager) {
    const pool = user.role === "ORG_OWNER" ? orgMembers : orgMembers.filter((m) => !user.teamId || m.teamId === user.teamId)
    const mgrs = pool.filter(isTeamManager)
    if (mgrs.length === 0) return "There is no team manager assigned yet."
    return `The team manager is ${names(mgrs)}.`
  }

  if (wantsManager && !subteams.length) {
    return "Which sub-team's manager do you mean?"
  }

  // Default: list visible members
  if (members.length === 0) return "I can't see any members."
  const managers = members.filter((m) => m.role !== "MEMBER")
  const regular = members.filter((m) => m.role === "MEMBER")
  const parts: string[] = []
  if (managers.length) parts.push(`Managers: ${names(managers)}`)
  if (regular.length) parts.push(`Members: ${names(regular)}`)
  return `In your visible scope (${members.length} people): ${parts.join(". ")}.`
}

export function roleLabel(role: string): string {
  switch (role) {
    case "ORG_OWNER": return "Team Lead"
    case "TEAM_MANAGER": return "Team Manager"
    case "SUBTEAM_MANAGER": return "Subteam Manager"
    default: return "Member"
  }
}

// ─── greeting / goodbye / help / fallback ──────────────────────────────────

export const FALLBACK_EXAMPLES = [
  "Who is free after 3 PM today?",
  "Find 2 free Software members at 5 PM",
  "When can Software and Mechanical meet tomorrow?",
]

export function handleGreeting(): string {
  return `Hi! I can check availability and team info. Try: "${FALLBACK_EXAMPLES[0]}" or "${FALLBACK_EXAMPLES[2]}"`
}

export function handleGoodbye(): string {
  return "Goodbye! Let me know if you need anything else."
}

export function handleHelp(): string {
  return [
    "I can answer availability, team-info, skill and task questions only. Examples:",
    `- ${FALLBACK_EXAMPLES[0]}`,
    `- ${FALLBACK_EXAMPLES[1]}`,
    `- ${FALLBACK_EXAMPLES[2]}`,
    "- Is Rahim free at 4 PM today?",
    "- When will Rahim be free?",
    "- What are Rahim's skills?",
    "- Who has Python skill?",
    "- Who is working on Sensor Calibration?",
    "- When can Software meet today?",
    "- Who is the manager of Mechanical?",
    "- List Software members",
  ].join("\n")
}

export function handleFallback(): string {
  return `Sorry, I didn't understand that. Try asking:\n- ${FALLBACK_EXAMPLES.join("\n- ")}`
}
