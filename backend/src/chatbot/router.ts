// Router: message -> (pending slot fill) -> NLP intent -> required-slot check
// -> handler -> plain-text reply. Read-only; no writes to the database.

import { classify } from "./nlp.js"
import { parseQuery, type ParsedQuery } from "./parser.js"
import { findMember, findSkill, findSubteams, findTeams, normalizeForNlp, type ChatMember, type ChatSubteam, type ChatTask, type EntityDB } from "./entities.js"
import { clearPending, getPending, setPending } from "./session.js"
import { CONFIDENCE_THRESHOLD } from "./config.js"
import * as handlers from "./handlers.js"
import type { ChatUser, HandlerContext } from "./handlers.js"

export interface ChatResult {
  reply: string
  intent: string
  confidence: number
}

export interface RouterContext {
  user: ChatUser
  members: ChatMember[]
  orgMembers: ChatMember[]
  orgSubteams: ChatSubteam[]
  entities: EntityDB
  teams: string[]
  tasks: ChatTask[]
}

/** Strip question phrasing to get the raw task name being asked about. */
export function extractTaskQuery(text: string): string {
  let t = text.toLowerCase().replace(/[?.,!]+/g, " ").replace(/\s+/g, " ").trim()
  const leadIns = [
    "who is working on", "who's working on", "who works on", "who is assigned to",
    "who is doing", "who is responsible for", "who is working at", "who is on",
    "who works at", "who is working", "working on", "is working on",
    "who" , "the", "a", "an", "any", "find", "show", "tell me", "me",
    "what task is", "which task is", "what task", "which task",
    "is", "on", "for", "to", "task", "please",
  ].sort((a, b) => b.length - a.length)
  let changed = true
  while (changed) {
    changed = false
    for (const phrase of leadIns) {
      if (t === phrase) { t = ""; changed = true; break }
      if (t.startsWith(phrase + " ")) { t = t.slice(phrase.length + 1).trim(); changed = true; break }
    }
  }
  t = t.replace(/\s+task$/, "").trim()
  return t
}

function extractRoles(text: string): string[] {
  const t = text.toLowerCase()
  const roles: string[] = []
  if (/\bteam lead\b|\blead\b/.test(t)) roles.push("lead")
  else if (/\bteam manager\b/.test(t)) roles.push("team-manager")
  else if (/\bmanager\b/.test(t)) roles.push("manager")
  if (/\bmembers?\b|\bpeople\b|\bwho is in\b/.test(t) && !roles.includes("manager")) roles.push("member")
  return roles
}

interface Extracted {
  parsed: ParsedQuery
  subteams: ChatSubteam[]
  team: string | null
  teams: string[]
  majority: boolean
  taskQuery: string
  member: ChatMember | null
  ambiguous: ChatMember[]
  skill: string | null
  roles: string[]
}

function extractAll(text: string, ctx: RouterContext): Extracted {
  const parsed = parseQuery(text)
  const subteams = findSubteams(text, ctx.entities.subteams)
  const teams = findTeams(text, ctx.teams ?? [])
  // Detect the named member org-wide; handlers enforce visibility (refusal)
  const { member, ambiguous } = findMember(text, ctx.orgMembers)
  const skill = findSkill(text, ctx.entities.skills ?? [])
  return {
    parsed,
    subteams,
    team: teams[0] ?? null,
    teams,
    majority: /\bmajority\b/.test(text.toLowerCase()),
    taskQuery: extractTaskQuery(text),
    member,
    ambiguous,
    skill,
    roles: extractRoles(text),
  }
}

const REQUIRED: Record<string, { missing: (e: Extracted) => string | null }> = {
  member_availability: {
    missing: (e) => (e.member ? null : "Which member did you mean?"),
  },
  find_available_members: {
    missing: (e) => (e.parsed.count ? null : "How many members do you need?"),
  },
  common_meeting_slots: {
    missing: (e) => (e.subteams.length + e.teams.length >= 1 ? null : "Which sub-team or team?"),
  },
  team_info: {
    missing: (e) => (e.subteams.length > 0 || e.teams.length > 0 || e.roles.length > 0 ? null : "Which sub-team or role did you mean?"),
  },
  member_skills: {
    missing: (e) => (e.member ? null : "Which member did you mean?"),
  },
  skill_members: {
    missing: (e) => (e.skill ? null : "Which skill did you mean?"),
  },
  member_next_free: {
    missing: (e) => (e.member ? null : "Which member did you mean?"),
  },
  member_classes: {
    missing: (e) => (e.member ? null : "Which member did you mean?"),
  },
  member_free_times: {
    missing: (e) => (e.member ? null : "Which member did you mean?"),
  },
  member_week_free: {
    missing: (e) => (e.member ? null : "Which member did you mean?"),
  },
  member_week_classes: {
    missing: (e) => (e.member ? null : "Which member did you mean?"),
  },
  task_lookup: {
    missing: (e) => (e.taskQuery ? null : "Which task?"),
  },
}

function slotsOf(e: Extracted): Record<string, unknown> {
  return {
    subteams: e.subteams,
    team: e.team,
    teams: e.teams,
    majority: e.majority,
    taskQuery: e.taskQuery,
    member: e.member,
    ambiguous: e.ambiguous,
    skill: e.skill,
    count: e.parsed.count,
    roles: e.roles,
    parsed: e.parsed,
  }
}

function mergeSlots(prev: Record<string, unknown>, next: Extracted): Extracted | null {
  // Merge previous answers into the new extraction when the new message adds info.
  // Time/date from the original question survive unless the follow-up says otherwise.
  const prevParsed = prev.parsed as ParsedQuery | undefined
  const subteams = next.subteams.length > 0 ? next.subteams : ((prev.subteams as ChatSubteam[]) ?? [])
  const teams = next.teams.length > 0 ? next.teams : ((prev.teams as string[]) ?? [])
  const team = next.team ?? (prev.team as string | null) ?? null
  const majority = next.majority || (prev.majority as boolean | undefined) || false
  const taskQuery = next.taskQuery || (prev.taskQuery as string | undefined) || ""
  let member = next.member ?? (prev.member as ChatMember | null) ?? null
  const skill = next.skill ?? (prev.skill as string | null) ?? null
  // Answering "the Software one" resolves a previous same-name ambiguity
  if (!member) {
    const prevAmbiguous = (prev.ambiguous as ChatMember[] | undefined) ?? []
    if (prevAmbiguous.length > 0) {
      const bySubteam = prevAmbiguous.filter((m) =>
        next.subteams.some((s) => m.subteamIds.includes(s.id)) ||
        (next.team !== null && m.teamName === next.team)
      )
      if (bySubteam.length === 1) member = bySubteam[0]
    }
  }
  const count = next.parsed.count ?? (prev.count as number | null) ?? null
  const roles = next.roles.length > 0 ? next.roles : ((prev.roles as string[]) ?? [])
  const parsed: ParsedQuery = {
    ...next.parsed,
    count,
    ...(next.parsed.timeQuery ? {} : { timeQuery: prevParsed?.timeQuery ?? null }),
    ...(next.parsed.dates ? {} : { dates: prevParsed?.dates ?? null }),
  }
  // If the follow-up message itself mentioned a date, keep it; otherwise keep the original date
  const followUpHasDate = /\b(today|tomorrow|tonight|monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|wed|thu|fri|sat|sun)\b/i.test(next.parsed.text)
  if (!followUpHasDate && prevParsed) parsed.date = prevParsed.date
  return {
    parsed,
    subteams,
    team,
    teams,
    majority,
    taskQuery,
    member,
    ambiguous: next.ambiguous,
    skill,
    roles,
  }
}

async function runHandler(intent: string, ctx: RouterContext, e: Extracted): Promise<string> {
  const handlerCtx: HandlerContext = {
    user: ctx.user,
    members: ctx.members,
    orgMembers: ctx.orgMembers,
    orgSubteams: ctx.orgSubteams,
    parsed: e.parsed,
    subteams: e.subteams,
    team: e.team,
    teams: e.teams,
    majority: e.majority,
    tasks: ctx.tasks ?? [],
    taskQuery: e.taskQuery,
    member: e.member,
    skill: e.skill,
    roles: e.roles,
  }
  switch (intent) {
    case "who_is_free": return handlers.handleWhoIsFree(handlerCtx)
    case "find_available_members": return handlers.handleFindAvailableMembers(handlerCtx)
    case "member_availability": return handlers.handleMemberAvailability(handlerCtx)
    case "member_next_free": return handlers.handleMemberNextFree(handlerCtx)
    case "member_classes": return handlers.handleMemberClasses(handlerCtx)
    case "member_free_times": return handlers.handleMemberFreeTimes(handlerCtx)
    case "member_week_free": return handlers.handleMemberWeekFree(handlerCtx)
    case "member_week_classes": return handlers.handleMemberWeekClasses(handlerCtx)
    case "common_meeting_slots": return handlers.handleCommonMeetingSlots(handlerCtx)
    case "team_info": return handlers.handleTeamInfo(handlerCtx)
    case "member_skills": return handlers.handleMemberSkills(handlerCtx)
    case "skill_members": return handlers.handleSkillMembers(handlerCtx)
    case "task_lookup": return handlers.handleTaskLookup(handlerCtx)
    case "greeting": return handlers.handleGreeting()
    case "goodbye": return handlers.handleGoodbye()
    case "help": return handlers.handleHelp()
    default: return handlers.handleFallback()
  }
}

export async function handleChat(message: string, ctx: RouterContext): Promise<ChatResult> {
  const sessionId = ctx.user.id
  const extracted = extractAll(message, ctx)
  const normalized = normalizeForNlp(message, ctx.entities)
  const { intent, score } = await classify(normalized)

  // 1) Pending slot filling: use this message to fill the earlier question
  const pending = getPending(sessionId)
  if (pending) {
    // Task lookup: the next message IS the task name (free text, not an intent)
    if (pending.intent === "task_lookup") {
      clearPending(sessionId)
      const filled: Extracted = { ...extracted, taskQuery: message.trim() }
      const reply = await runHandler("task_lookup", ctx, filled)
      return { reply, intent: "task_lookup", confidence: score }
    }
    const merged = mergeSlots(pending.slots, extracted)
    const needs = REQUIRED[pending.intent]
    if (merged && needs && needs.missing(merged) === null) {
      clearPending(sessionId)
      const reply = await runHandler(pending.intent, ctx, merged)
      return { reply, intent: pending.intent, confidence: score }
    }
    // Gibberish: keep the pending question open so the user can retry
    if (intent === "None" || score < CONFIDENCE_THRESHOLD) {
      return { reply: `${handlers.handleFallback()} (Still waiting on: ${pending.intent === "member_availability" || pending.intent === "member_skills" || pending.intent === "member_next_free" ? "which member" : pending.intent === "find_available_members" ? "how many members" : pending.intent === "common_meeting_slots" ? "which sub-team or team" : pending.intent === "skill_members" ? "which skill" : pending.intent === "task_lookup" ? "which task" : "which sub-team"})`, intent: "fallback", confidence: score }
    }
    // A new valid intent supersedes the pending question
    clearPending(sessionId)
  }

  // 2) Low confidence -> friendly fallback with examples
  if (intent === "None" || score < CONFIDENCE_THRESHOLD) {
    return { reply: handlers.handleFallback(), intent: "fallback", confidence: score }
  }

  // 2b) Meeting scheduling is for managers + the org owner only.
  // Members get a polite pointer instead of an answer (or a raw refusal).
  if (intent === "common_meeting_slots" && ctx.user.role === "MEMBER") {
    return {
      reply: "Meeting scheduling is handled by managers. Please ask your sub-team manager or team manager for a meeting time — I can still help you check availability and skills.",
      intent,
      confidence: score,
    }
  }

  // 3) Ambiguous member name -> ask which one (with sub-team context)
  const MEMBER_INTENTS = ["member_availability", "member_skills", "member_next_free", "member_classes", "member_free_times", "member_week_free", "member_week_classes"]
  if (MEMBER_INTENTS.includes(intent) && extracted.ambiguous.length > 1) {
    const options = extracted.ambiguous
      .slice(0, 4)
      .map((m) => `${m.name}${m.subteamNames.length ? ` (${m.subteamNames.join("/")})` : ""}`)
      .join(", ")
    setPending(sessionId, intent, slotsOf(extracted))
    return { reply: `There is more than one ${extracted.ambiguous[0].firstName}. Which one did you mean: ${options}?`, intent, confidence: score }
  }

  // 4) Required-slot check -> one short clarifying question
  const needs = REQUIRED[intent]
  if (needs) {
    const question = needs.missing(extracted)
    if (question) {
      if (MEMBER_INTENTS.includes(intent) && !extracted.member && extracted.ambiguous.length === 0 && ctx.members.length > 0) {
        // Named member does not exist in the visible set: say who does exist
        const firstNames = [...new Set(ctx.members.map((m) => m.firstName))].slice(0, 8)
        setPending(sessionId, intent, slotsOf(extracted))
        return { reply: `I couldn't find that member. I can see: ${firstNames.join(", ")}. Who did you mean?`, intent, confidence: score }
      }
      setPending(sessionId, intent, slotsOf(extracted))
      return { reply: question, intent, confidence: score }
    }
  }

  const reply = await runHandler(intent, ctx, extracted)
  return { reply, intent, confidence: score }
}
