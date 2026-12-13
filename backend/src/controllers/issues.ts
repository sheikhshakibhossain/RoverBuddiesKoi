// Report Issue: any member can submit a bug / feature report.
// Listing reuses the app's team scoping (visibleUsersWhere): owners see the
// whole org, managers their team, members only their own reports.
// Status changes are restricted to managers (owner, team + subteam managers).

import { Request, Response, NextFunction } from "express"
import { prisma } from "../db.js"
import { Role } from "@prisma/client"
import { ForbiddenError, NotFoundError, ValidationError } from "../utils/errors.js"
import { visibleUsersWhere } from "../services/scope.js"

const CATEGORIES = ["Bug", "Feature Request", "UI/UX", "Other"]
const SEVERITIES = ["Low", "Medium", "High"]
const STATUSES = ["Open", "In Progress", "Resolved"]

function serialize(r: any) {
  return {
    id: r.id,
    title: r.title,
    category: r.category,
    description: r.description,
    severity: r.severity,
    status: r.status,
    page: r.page ?? "",
    reporterId: r.reporterId,
    reporterName: r.reporterName,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  }
}

function isManager(role: Role): boolean {
  return role === Role.DEV || role === Role.ORG_OWNER || role === Role.TEAM_MANAGER || role === Role.SUBTEAM_MANAGER
}

// Ids of users the viewer may see reports from (team scope; owner = whole org)
async function visibleReporterIds(user: NonNullable<Request["user"]>): Promise<string[] | null> {
  if (user.role === Role.MEMBER) return [user.id] // members only see their own reports
  if (user.role === Role.ORG_OWNER || user.role === Role.DEV) return null // null = no restriction (whole org)
  const users = await prisma.user.findMany({
    where: visibleUsersWhere(user),
    select: { id: true },
  })
  return users.map((u) => u.id)
}

export async function createIssue(req: Request, res: Response, next: NextFunction) {
  try {
    const user = req.user!
    const { title, category, description, severity, page } = req.body ?? {}

    if (!title || typeof title !== "string" || title.trim().length < 3) {
      throw new ValidationError("title is required (min 3 characters)")
    }
    if (!description || typeof description !== "string" || description.trim().length < 10) {
      throw new ValidationError("description is required (min 10 characters)")
    }
    const cleanCategory = CATEGORIES.includes(category) ? category : "Bug"
    const cleanSeverity = SEVERITIES.includes(severity) ? severity : "Medium"

    const report = await prisma.issueReport.create({
      data: {
        title: title.trim(),
        category: cleanCategory,
        description: description.trim(),
        severity: cleanSeverity,
        page: typeof page === "string" && page.trim() ? page.trim() : null,
        organizationId: user.organizationId,
        reporterId: user.id,
        reporterName: user.name,
      },
    })
    res.status(201).json(serialize(report))
  } catch (err) {
    next(err)
  }
}

export async function listIssues(req: Request, res: Response, next: NextFunction) {
  try {
    const user = req.user!
    const ids = await visibleReporterIds(user)
    const reports = await prisma.issueReport.findMany({
      where: {
        organizationId: user.organizationId,
        ...(ids ? { reporterId: { in: ids } } : {}),
      },
      orderBy: { createdAt: "desc" },
    })
    res.json(reports.map(serialize))
  } catch (err) {
    next(err)
  }
}

export async function updateIssueStatus(req: Request, res: Response, next: NextFunction) {
  try {
    const user = req.user!
    if (!isManager(user.role)) throw new ForbiddenError("Only managers can update issue status")
    const id = String(req.params.id)
    const { status } = req.body ?? {}
    if (!STATUSES.includes(status)) {
      throw new ValidationError(`status must be one of: ${STATUSES.join(", ")}`)
    }

    const existing = await prisma.issueReport.findUnique({ where: { id } })
    if (!existing || existing.organizationId !== user.organizationId) {
      throw new NotFoundError("Issue report not found")
    }

    // Non-owners may only act on reports from members they can see
    if (user.role !== Role.ORG_OWNER && user.role !== Role.DEV) {
      const ids = await visibleReporterIds(user)
      if (ids && !ids.includes(existing.reporterId)) {
        throw new ForbiddenError("You cannot update this issue report")
      }
    }

    const updated = await prisma.issueReport.update({
      where: { id },
      data: { status },
    })
    res.json(serialize(updated))
  } catch (err) {
    next(err)
  }
}
