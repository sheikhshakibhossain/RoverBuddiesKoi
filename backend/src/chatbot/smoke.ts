// Manual smoke test: exercises the full chat pipeline (entities -> NLP ->
// router -> handlers -> busy slots) with in-memory fake rows.
// It patches Prisma's findMany methods, so NO database connection is needed
// and nothing is written. This is NOT part of the automated suites.
// Usage: npx tsx src/chatbot/smoke.ts
import { prisma } from "../db.js"

// ── Fake database rows (shapes match what the chatbot code reads) ──────────
const SUBTEAMS = [
  { id: "st-sw", name: "Software", teamId: "t1", team: { id: "t1", name: "UMRT" } },
  { id: "st-mech", name: "Mechanical", teamId: "t1", team: { id: "t1", name: "UMRT" } },
]
const SKILLS = [
  { id: "s1", name: "Python" },
  { id: "s2", name: "ROS" },
  { id: "s3", name: "CAD" },
]
const skillRow = (name: string) => ({ skill: { name } })
const USERS = [
  { id: "u-rahim", name: "Rahim Uddin", role: "MEMBER", teamId: "t1", team: { id: "t1", name: "UMRT" }, subteams: [{ subteamId: "st-sw", subteam: SUBTEAMS[0] }], skills: [skillRow("Python"), skillRow("ROS")] },
  { id: "u-karim", name: "Karim Sheikh", role: "MEMBER", teamId: "t1", team: { id: "t1", name: "UMRT" }, subteams: [{ subteamId: "st-sw", subteam: SUBTEAMS[0] }], skills: [skillRow("Python")] },
  { id: "u-tanvir", name: "Tanvir Hasan", role: "SUBTEAM_MANAGER", teamId: "t1", team: { id: "t1", name: "UMRT" }, subteams: [{ subteamId: "st-mech", subteam: SUBTEAMS[1] }], skills: [skillRow("CAD")] },
  { id: "u-lead", name: "Arman Lead", role: "ORG_OWNER", teamId: "t1", team: { id: "t1", name: "UMRT" }, subteams: [], skills: [skillRow("Python")] },
]
// Today in Dhaka time (computed at runtime so the busy slot lands on "today")
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const todayDow = DOW[new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Dhaka" })).getUTCDay()]
const ROUTINES = [
  { userId: "u-rahim", day: todayDow, startTime: "14:00", endTime: "16:00", course: "CSE 220" },
  { userId: "u-tanvir", day: todayDow, startTime: "10:00", endTime: "12:00", course: "ME 301" },
]

// Patch Prisma read methods with the fake rows
;(prisma.subteam as any).findMany = async () => SUBTEAMS
;(prisma.skill as any).findMany = async () => SKILLS
;(prisma.user as any).findMany = async () => USERS
;(prisma.classRoutine as any).findMany = async ({ where }: any) =>
  ROUTINES.filter((r) => r.userId === where.userId && where.day.in.includes(r.day))
;(prisma.meeting as any).findMany = async () => []

// Fake task rows (Prisma shape with project + assignee includes)
const TASKS = [
  { id: "tk1", title: "Sensor Calibration", project: { name: "Rover Control System", teamId: "t1" }, teamId: "t1", subteamId: "st-sw", assignedSubteamId: null, assignee: { id: "u-rahim", name: "Rahim Uddin" }, status: "In Progress", due: "Aug 15" },
  { id: "tk2", title: "Navigation Module", project: { name: "Rover Control System", teamId: "t1" }, teamId: "t1", subteamId: "st-sw", assignedSubteamId: null, assignee: { id: "u-karim", name: "Karim Sheikh" }, status: "To Do", due: "Aug 20" },
  { id: "tk3", title: "Chassis Assembly", project: { name: "Hardware Integration", teamId: "t1" }, teamId: "t1", subteamId: "st-mech", assignedSubteamId: "st-mech", assignee: null, status: "In Progress", due: null },
]
;(prisma.task as any).findMany = async () => TASKS

const { loadEntities } = await import("./entities.js")
const { handleChat } = await import("./router.js")

async function main() {
  const entities = await loadEntities(true)
  console.log(`Entities: ${entities.subteams.length} subteams, ${entities.members.length} members`)

  const user = { id: "u-lead", name: "Arman Lead", role: "ORG_OWNER", organizationId: "org1", teamId: "t1", subteamIds: [] as string[] }
  const members = entities.members
  const subteamNameById = new Map(entities.subteams.map((s) => [s.id, s.name]))
  const tasks = TASKS.map((t) => ({
    id: t.id,
    title: t.title,
    projectName: t.project.name,
    assigneeName: t.assignee?.name ?? null,
    assignedSubteamName: t.assignedSubteamId ? subteamNameById.get(t.assignedSubteamId) ?? null : null,
    status: t.status,
    due: t.due,
  }))
  const ctx = { user, members, orgMembers: members, orgSubteams: entities.subteams, entities, teams: entities.teams, tasks }

  const QUESTIONS = [
    "Who is free after 3 PM today?",
    "Is Rahim free at 3 PM?",
    "Is free at 4 PM?", // slot filling: should ask "Which member did you mean?"
    "Rahim", // fills the slot
    "Find 2 free Software members at 6 PM",
    "When can Software and Mechanical meet today?",
    "Who is the manager of Mechanical?",
    "List Software members",
    "What are Rahim's skills?",
    "What skills does Arman have?",
    "Does Rahim have ROS skill?",
    "Who has Python skill?",
    "Who knows CAD?",
    "Who has Python skill and is free now?",
    "Is Rahim free?",
    "When will Rahim be free?",
    "Who is free from Software at 4 PM?",
    "Who is free in UMRT team today?",
    "I need someone who knows ROS",
    "Who is working on Sensor Calibration?",
    "Who works on chassis assembly?",
    "Who is working on Nonexistent Thing?",
    "Who is working on",
    "Navigation Module",
    "When can Software meet today?",
    "When is Software majority free today?",
    "When is Software all free today?",
    "What are Rahim's classes today?",
    "What classes does Karim have today?",
    "What are Rahim's free times today?",
    "What are Rahim's free times tomorrow?",
    "How much free time does Rahim have this week?",
    "What are Rahim's class times this week?",
    "How many hours does Karim have class this week?",
    "Show Karim's routine today",
    "Who is the team lead?",
    "What can you do?",
    "Xyzzy nonsense qwerty blorp",
  ]
  for (const q of QUESTIONS) {
    const r = await handleChat(q, ctx)
    console.log(`\nQ: ${q}\nA: [${r.intent} ${r.confidence.toFixed(2)}] ${r.reply}`)
  }

  // Role gate: members must NOT get meeting answers; other intents still work
  const memberCtx = { ...ctx, user: { id: "u-rahim", name: "Rahim Uddin", role: "MEMBER", organizationId: "org1", teamId: "t1", subteamIds: ["st-sw"] } }
  for (const q of ["When can Software meet today?", "When can Software and Mechanical meet today?", "Who has Python skill?"]) {
    const r = await handleChat(q, memberCtx)
    console.log(`\nQ (member): ${q}\nA: [${r.intent} ${r.confidence.toFixed(2)}] ${r.reply}`)
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
