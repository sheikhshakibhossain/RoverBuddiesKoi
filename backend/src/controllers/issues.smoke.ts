// Quick verification of issues controller with in-memory fake Prisma rows.
// No DB connection needed. Run: npx tsx src/controllers/issues.smoke.ts (not bundled)
import { prisma } from "../db.js"

const REPORTS = [
  { id: "r1", title: "Dashboard slow", category: "Bug", description: "Takes 5s to load", severity: "High", status: "Open", page: "Dashboard", organizationId: "org1", reporterId: "u-rahim", reporterName: "Rahim Uddin", createdAt: new Date(), updatedAt: new Date() },
  { id: "r2", title: "Dark mode", category: "Feature Request", description: "Please add dark mode", severity: "Low", status: "Open", page: null, organizationId: "org1", reporterId: "u-karim", reporterName: "Karim Sheikh", createdAt: new Date(), updatedAt: new Date() },
]
;(prisma.issueReport as any).findMany = async ({ where }: any) =>
  REPORTS.filter((r) => r.organizationId === where.organizationId && (!where.reporterId || where.reporterId.in.includes(r.reporterId)))
;(prisma.issueReport as any).findUnique = async ({ where }: any) => REPORTS.find((r) => r.id === where.id) ?? null
;(prisma.issueReport as any).create = async ({ data }: any) => {
  const row = { id: "r-new", createdAt: new Date(), updatedAt: new Date(), status: "Open", page: null, ...data }
  REPORTS.push(row)
  return row
}
;(prisma.issueReport as any).update = async ({ where, data }: any) => {
  const row = REPORTS.find((r) => r.id === where.id)!
  Object.assign(row, data)
  return row
}
;(prisma.user as any).findMany = async () => [{ id: "u-rahim" }, { id: "u-karim" }, { id: "u-tanvir" }]

const { createIssue, listIssues, updateIssueStatus } = await import("./issues.js")

function mockRes() {
  const res: any = { statusCode: 200, body: undefined }
  res.status = (c: number) => { res.statusCode = c; return res }
  res.json = (b: any) => { res.body = b; return res }
  return res
}
const next = (e: any) => { throw e }

async function main() {
  // 1. Member creates a report
  const owner = { id: "u-rahim", name: "Rahim Uddin", role: "MEMBER", organizationId: "org1", teamId: "t1", subteamIds: [] } as any
  let res = mockRes()
  await createIssue({ user: owner, body: { title: "Heatmap wrong", category: "Bug", description: "Heatmap shows wrong hours", severity: "Medium" } } as any, res, next)
  console.log("create (member):", res.statusCode, res.body.title, "|", res.body.status, "| reporter:", res.body.reporterName)

  // 2. Member lists -> only own reports
  res = mockRes()
  await listIssues({ user: owner } as any, res, next)
  console.log("list (member):", res.body.length, "reports, titles:", res.body.map((r: any) => r.title).join(" | "))

  // 3. Member cannot change status
  res = mockRes()
  try {
    await updateIssueStatus({ user: owner, params: { id: "r1" }, body: { status: "Resolved" } } as any, res, next)
    console.log("status (member): UNEXPECTED OK")
  } catch (e: any) {
    console.log("status (member): correctly rejected ->", e.message)
  }

  // 4. Team manager lists -> all reports in scope
  const mgr = { id: "u-tanvir", name: "Tanvir Hasan", role: "TEAM_MANAGER", organizationId: "org1", teamId: "t1", subteamIds: [] } as any
  res = mockRes()
  await listIssues({ user: mgr } as any, res, next)
  console.log("list (team-manager):", res.body.length, "reports")

  // 5. Team manager updates status
  res = mockRes()
  await updateIssueStatus({ user: mgr, params: { id: "r1" }, body: { status: "In Progress" } } as any, res, next)
  console.log("status (manager):", res.body.status)

  // 6. Validation: short title rejected
  res = mockRes()
  try {
    await createIssue({ user: owner, body: { title: "x", description: "short" } } as any, res, next)
    console.log("validation: UNEXPECTED OK")
  } catch (e: any) {
    console.log("validation: correctly rejected ->", e.message)
  }

  // 7. Invalid status rejected
  res = mockRes()
  try {
    await updateIssueStatus({ user: mgr, params: { id: "r1" }, body: { status: "Bogus" } } as any, res, next)
    console.log("invalid status: UNEXPECTED OK")
  } catch (e: any) {
    console.log("invalid status: correctly rejected ->", e.message)
  }
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1) })
