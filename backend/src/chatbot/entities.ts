// DB-driven entities: sub-teams (with aliases) and members (full + first name).
// Loaded from the database, cached, and refreshed periodically.

import { prisma } from "../db.js"
import { ENTITY_REFRESH_MS } from "./config.js"

export interface ChatSubteam {
  id: string
  name: string
  teamId: string
  teamName: string
  aliases: string[]
}

export interface ChatMember {
  id: string
  name: string
  firstName: string
  role: string // Prisma Role enum value: ORG_OWNER | TEAM_MANAGER | SUBTEAM_MANAGER | MEMBER
  teamId: string | null
  teamName: string
  subteamIds: string[]
  subteamNames: string[]
  skills: string[] // APPROVED skill names only (matches member profile behavior)
}

export interface ChatTask {
  id: string
  title: string
  projectName: string
  assigneeName: string | null
  assignedSubteamName: string | null
  status: string
  due: string | null
}

export interface EntityDB {
  subteams: ChatSubteam[]
  members: ChatMember[]
  skills: string[] // skill catalog names (DB-driven)
  teams: string[] // team names (DB-driven)
  loadedAt: number
}

const KNOWN_ALIASES: Record<string, string[]> = {
  software: ["sw", "software team", "software dev", "programming", "dev", "coding"],
  mechanical: ["mech", "mechanical team"],
  electronics: ["elec", "electronics", "electrical", "electronics team", "electrical team"],
  electrical: ["elec", "electronics", "electrical", "electronics team", "electrical team"],
  communication: ["comm", "comms", "communication team"],
  science: ["science team", "sci"],
  media: ["pr", "media team", "public relations"],
  "ui/ux": ["ui ux", "uiux", "ui/ux team", "design", "design team"],
}

function aliasesFor(name: string): string[] {
  const lower = name.toLowerCase()
  const set = new Set<string>([lower, `${lower} team`])
  for (const extra of KNOWN_ALIASES[lower] ?? []) set.add(extra)
  // First word of multi-word names, e.g. "High Voltage" -> also allow "high voltage team" already added
  const first = lower.split(/[\s/]+/)[0]
  if (first && first !== lower) set.add(first)
  return [...set]
}

let cache: EntityDB | null = null
let inflight: Promise<EntityDB> | null = null

export async function loadEntities(force = false): Promise<EntityDB> {
  if (!force && cache && Date.now() - cache.loadedAt < ENTITY_REFRESH_MS) return cache
  if (inflight) return inflight
  inflight = (async () => {
    const [subteams, users, skills] = await Promise.all([
      prisma.subteam.findMany({
        include: { team: { select: { id: true, name: true } } },
        orderBy: { name: "asc" },
      }),
      prisma.user.findMany({
        where: { role: { not: "DEV" } },
        include: {
          team: { select: { id: true, name: true } },
          subteams: { include: { subteam: true } },
          // Approved only — pending/rejected requests are never exposed by the chatbot
          skills: { where: { status: "APPROVED" }, include: { skill: true } },
        },
        orderBy: { name: "asc" },
      }),
      prisma.skill.findMany({ orderBy: { name: "asc" } }),
    ])
    const db: EntityDB = {
      loadedAt: Date.now(),
      subteams: subteams.map((s) => ({
        id: s.id,
        name: s.name,
        teamId: s.teamId,
        teamName: s.team?.name ?? "",
        aliases: aliasesFor(s.name),
      })),
      members: users.map((u) => ({
        id: u.id,
        name: u.name,
        firstName: (u.name.trim().split(/\s+/)[0] || u.name).toLowerCase(),
        role: u.role,
        teamId: u.teamId,
        teamName: u.team?.name ?? "",
        subteamIds: u.subteams.map((st) => st.subteamId),
        subteamNames: u.subteams.map((st) => st.subteam.name),
        skills: u.skills.map((s) => s.skill.name),
      })),
      skills: skills.map((s) => s.name),
      teams: [...new Set([...subteams.map((s) => s.team?.name ?? ""), ...users.map((u) => u.team?.name ?? "")].filter(Boolean))],
    }
    cache = db
    return db
  })()
  try {
    return await inflight
  } finally {
    inflight = null
  }
}

export function refreshEntities(): Promise<EntityDB> {
  return loadEntities(true)
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

/** All sub-teams mentioned in the text, in order of first appearance. */
export function findSubteams(text: string, subteams: ChatSubteam[]): ChatSubteam[] {
  const lower = text.toLowerCase()
  const hits: { subteam: ChatSubteam; index: number }[] = []
  for (const st of subteams) {
    for (const alias of st.aliases) {
      const idx = new RegExp(`\\b${escapeRegExp(alias)}\\b`).exec(lower)?.index
      if (idx !== undefined) {
        hits.push({ subteam: st, index: idx })
        break
      }
    }
  }
  const unique = new Map<string, { subteam: ChatSubteam; index: number }>()
  for (const h of hits) {
    const prev = unique.get(h.subteam.id)
    if (!prev || h.index < prev.index) unique.set(h.subteam.id, h)
  }
  return [...unique.values()].sort((a, b) => a.index - b.index).map((h) => h.subteam)
}

/** Case-insensitive substring check whether a sub-team name/alias appears. */
export function mentionsSubteam(text: string, subteam: ChatSubteam): boolean {
  const lower = text.toLowerCase()
  return subteam.aliases.some((a) => new RegExp(`\\b${escapeRegExp(a)}\\b`).test(lower))
}

function levenshtein(a: string, b: string): number {
  const m = a.length
  const n = b.length
  if (Math.abs(m - n) > 3) return Math.abs(m - n)
  const dp = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)])
  for (let j = 0; j <= n; j++) dp[0][j] = j
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
  }
  return dp[m][n]
}

export interface MemberMatch {
  member: ChatMember | null
  ambiguous: ChatMember[]
}

/**
 * Fuzzy member lookup: exact full name > exact first name > first-name prefix
 * > small edit distance (typo tolerance). Returns ambiguous candidates on ties.
 */
export function findMember(text: string, members: ChatMember[]): MemberMatch {
  const lower = ` ${text.toLowerCase()} `
  const scored: { member: ChatMember; score: number }[] = []
  for (const member of members) {
    const full = member.name.toLowerCase()
    const first = member.firstName
    if (lower.includes(` ${full} `) || lower.includes(` ${full}`)) {
      scored.push({ member, score: 100 })
    } else if (new RegExp(`\\b${escapeRegExp(first)}\\b`).test(lower)) {
      scored.push({ member, score: 80 })
    } else {
      // Typo tolerance on tokens: compare each word against first/full name
      const tokens = text.toLowerCase().split(/[^a-z]+/).filter((t) => t.length >= 4)
      let best = Infinity
      for (const tok of tokens) {
        best = Math.min(best, levenshtein(tok, first), levenshtein(tok, full))
        if (full.includes(" ")) best = Math.min(best, levenshtein(tok, full.split(" ")[0]))
      }
      const tolerance = first.length >= 8 ? 2 : 1
      if (best <= tolerance) scored.push({ member, score: 60 - best })
      else if (first.length >= 4 && tokens.some((tok) => first.startsWith(tok) || tok.startsWith(first))) {
        scored.push({ member, score: 40 })
      }
    }
  }
  if (scored.length === 0) return { member: null, ambiguous: [] }
  // Break same-name ties when the message names a sub-team/team of one candidate
  // (e.g. "Arman from Software") — this is also how duplicate-name accounts resolve.
  const lowerText = text.toLowerCase()
  const mentioning = (m: ChatMember) =>
    m.subteamNames.some((s) => new RegExp(`\\b${escapeRegExp(s.toLowerCase())}\\b`).test(lowerText)) ||
    (m.teamName !== "" && new RegExp(`\\b${escapeRegExp(m.teamName.toLowerCase())}\\b`).test(lowerText))
  const narrowed = mentioning(scored[0].member)
    ? scored.filter((s) => mentioning(s.member))
    : scored
  const pool = narrowed.length > 0 ? narrowed : scored
  pool.sort((a, b) => b.score - a.score)
  const top = pool[0]
  const tied = pool.filter((s) => s.score === top.score && s.member.id !== top.member.id)
  if (tied.length > 0) return { member: null, ambiguous: [top.member, ...tied.map((t) => t.member)] }
  return { member: top.member, ambiguous: [] }
}

/** Teams mentioned in the text (longest names first, word boundaries). */
export function findTeams(text: string, teams: string[]): string[] {
  const lower = text.toLowerCase()
  const sorted = [...teams].sort((a, b) => b.length - a.length)
  const found: string[] = []
  for (const team of sorted) {
    if (new RegExp(`\\b${escapeRegExp(team.toLowerCase())}\\b`).test(lower) && !found.includes(team)) {
      found.push(team)
    }
  }
  return found
}

/** Find a skill mentioned in the text (longest names first, word boundaries). */
export function findSkill(text: string, skills: string[]): string | null {
  const lower = text.toLowerCase()
  const sorted = [...skills].sort((a, b) => b.length - a.length)
  for (const skill of sorted) {
    if (new RegExp(`\\b${escapeRegExp(skill.toLowerCase())}\\b`).test(lower)) return skill
  }
  return null
}

/** Replace dynamic entity mentions with canonical tokens for intent classification. */
export function normalizeForNlp(text: string, entities: EntityDB): string {
  let out = ` ${text.toLowerCase()} `
  // Members first (longest names first so they are not partially replaced)
  const members = [...entities.members].sort((a, b) => b.name.length - a.name.length)
  for (const m of members) {
    out = out.split(m.name.toLowerCase()).join(" member ")
    out = out.replace(new RegExp(`\\b${escapeRegExp(m.firstName)}\\b`, "g"), " member ")
  }
  // Sub-teams: replace any alias with the canonical sub-team name
  const subteams = [...entities.subteams].sort((a, b) => b.name.length - a.name.length)
  for (const st of subteams) {
    for (const alias of [...st.aliases].sort((a, b) => b.length - a.length)) {
      out = out.replace(new RegExp(`\\b${escapeRegExp(alias)}\\b`, "g"), ` ${st.name.toLowerCase()} `)
    }
  }
  // Skills: replace any catalog skill name with its canonical lowercase name
  for (const skill of [...(entities.skills ?? [])].sort((a, b) => b.length - a.length)) {
    out = out.replace(new RegExp(`\\b${escapeRegExp(skill.toLowerCase())}\\b`, "g"), ` ${skill.toLowerCase()} `)
  }
  // Teams: replace team names with the generic "our team" phrase for classification
  for (const team of [...(entities.teams ?? [])].sort((a, b) => b.length - a.length)) {
    out = out.replace(new RegExp(`\\b${escapeRegExp(team.toLowerCase())}(?:\\s+team)?\\b`, "g"), " our team ")
  }
  return out.replace(/\s+/g, " ").trim()
}
