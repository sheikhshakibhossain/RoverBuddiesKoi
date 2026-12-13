import { Request, Response, NextFunction } from "express"
import { prisma } from "../db.js"
import { createNotification } from "./notifications.js"
import { notifyManagersAboutUser } from "../services/notifications.js"
import { ForbiddenError, NotFoundError, ValidationError } from "../utils/errors.js"
import { canManageUser } from "../services/scope.js"

async function notifyManagersAboutSkill(userId: string, skillName: string) {
  const requester = await prisma.user.findUnique({
    where: { id: userId },
    include: { team: true, subteams: true },
  })
  if (!requester) return
  await notifyManagersAboutUser(requester, {
    type: "skill_request",
    title: "New skill request",
    message: `${requester.name} requested the skill "${skillName}".`,
  })
}

export async function getSkillsCatalog(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = req.user!.id
    const skills = await prisma.skill.findMany({ orderBy: { name: "asc" } })

    const userSkills = await prisma.userSkill.findMany({
      where: { userId },
      include: { skill: true },
    })

    const allApproved = await prisma.userSkill.groupBy({
      by: ['skillId'],
      where: { status: "APPROVED" },
      _count: { userId: true }
    })
    
    const countMap = Object.fromEntries(allApproved.map(a => [a.skillId, a._count.userId]))

    const catalog = skills.map(s => ({
      ...s,
      count: countMap[s.id] || 0
    }))

    res.json({
      catalog,
      mySkills: userSkills.map((us) => ({
        id: us.id,
        skillId: us.skillId,
        name: us.skill.name,
        status: us.status,
      })),
    })
  } catch (error) {
    next(error)
  }
}

export async function requestSkill(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = req.user!.id
    const { skillName, category } = req.body

    if (!skillName || typeof skillName !== "string" || skillName.trim() === "") {
      throw new ValidationError("skillName is required")
    }

    const cleanName = skillName.trim()

    // Find existing skill case-insensitively
    let skill = await prisma.skill.findFirst({
      where: { name: { equals: cleanName, mode: "insensitive" } },
    })

    if (!skill) {
      skill = await prisma.skill.create({
        data: {
          name: cleanName,
          category: category && typeof category === "string" ? category.trim() : "General",
        },
      })
    }

    const existing = await prisma.userSkill.findUnique({
      where: { userId_skillId: { userId, skillId: skill.id } },
    })

    if (existing) {
      if (existing.status === "APPROVED") {
        throw new ValidationError("Skill is already approved on your profile")
      }
      if (existing.status === "PENDING") {
        throw new ValidationError("Skill request is already pending manager approval")
      }
      // If REJECTED, update to PENDING
      const updated = await prisma.userSkill.update({
        where: { id: existing.id },
        data: { status: "PENDING" },
      })
      await notifyManagersAboutSkill(userId, skill.name)
      return res.json({ message: "Skill request resubmitted", userSkill: updated, skill })
    }

    const userSkill = await prisma.userSkill.create({
      data: {
        userId,
        skillId: skill.id,
        status: "PENDING",
      },
    })

    await notifyManagersAboutSkill(userId, skill.name)
    res.status(201).json({ message: "Skill request submitted for manager approval", userSkill, skill })
  } catch (error) {
    next(error)
  }
}

export async function createSkill(req: Request, res: Response, next: NextFunction) {
  try {
    const { name, category } = req.body
    if (!name || typeof name !== "string" || name.trim() === "") {
      throw new ValidationError("Skill name is required")
    }

    const cleanName = name.trim()
    const existing = await prisma.skill.findFirst({
      where: { name: { equals: cleanName, mode: "insensitive" } },
    })

    if (existing) {
      return res.json({ message: "Skill already exists in catalog", skill: existing })
    }

    const created = await prisma.skill.create({
      data: {
        name: cleanName,
        category: category && typeof category === "string" ? category.trim() : "General",
      },
    })

    res.status(201).json({ message: "Skill added to catalog successfully", skill: created })
  } catch (error) {
    next(error)
  }
}

export async function getPendingSkills(req: Request, res: Response, next: NextFunction) {
  try {
    const currentUser = req.user!

    const pending = await prisma.userSkill.findMany({
      where: {
        status: "PENDING",
        user: { organizationId: currentUser.organizationId },
      },
      include: {
        user: {
          include: {
            team: true,
            subteams: { include: { subteam: true } },
          },
        },
        skill: true,
      },
      orderBy: { createdAt: "desc" },
    })

    // Filter by manager RBAC scope
    const scopedPending = pending.filter((p) => canManageUser(currentUser, {
      id: p.user.id,
      role: p.user.role,
      teamId: p.user.teamId,
      subteamIds: p.user.subteams.map((st) => st.subteamId),
    }))

    const result = scopedPending.map((p) => ({
      id: p.id,
      memberId: p.user.id,
      memberName: p.user.name,
      member: p.user.name,
      initials: p.user.name.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2) || "U",
      memberRole: p.user.role,
      team: p.user.team?.name || "UMRT",
      subteam: p.user.subteams[0]?.subteam?.name || "Software",
      skillName: p.skill.name,
      skill: p.skill.name,
      requestedAt: p.createdAt,
      requested: new Date(p.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "Asia/Dhaka" }),
    }))

    res.json(result)
  } catch (error) {
    next(error)
  }
}

async function loadManagedSkillRequest(req: Request, id: string) {
  const currentUser = req.user!
  const userSkill = await prisma.userSkill.findUnique({
    where: { id },
    include: { user: { include: { subteams: true } } },
  })
  if (!userSkill || userSkill.user.organizationId !== currentUser.organizationId) throw new NotFoundError("Skill request not found")
  const allowed = canManageUser(currentUser, {
    id: userSkill.user.id,
    role: userSkill.user.role,
    teamId: userSkill.user.teamId,
    subteamIds: userSkill.user.subteams.map((st) => st.subteamId),
  })
  if (!allowed) throw new ForbiddenError("You cannot approve skills for this member")
  return userSkill
}

export async function approveSkill(req: Request, res: Response, next: NextFunction) {
  try {
    const id = String(req.params.id)
    const managerId = req.user!.id

    const req0 = await prisma.userSkill.findUnique({ where: { id }, include: { skill: true } })
    await loadManagedSkillRequest(req, id)

    const updated = await prisma.userSkill.update({
      where: { id },
      data: {
        status: "APPROVED",
        approvedByUserId: managerId,
      },
    })

    if (req0 && req0.userId !== managerId) await createNotification(req0.userId, "skill_approved", "Skill approved", `Your skill "${req0.skill?.name || "skill"}" was approved.`)
    res.json({ message: "Skill request approved", userSkill: updated })
  } catch (error) {
    next(error)
  }
}

export async function rejectSkill(req: Request, res: Response, next: NextFunction) {
  try {
    const id = String(req.params.id)
    const managerId = req.user!.id

    const req0 = await prisma.userSkill.findUnique({ where: { id }, include: { skill: true } })
    await loadManagedSkillRequest(req, id)

    const updated = await prisma.userSkill.update({
      where: { id },
      data: {
        status: "REJECTED",
        approvedByUserId: managerId,
      },
    })

    if (req0 && req0.userId !== managerId) await createNotification(req0.userId, "skill_rejected", "Skill rejected", `Your skill "${req0.skill?.name || "skill"}" was rejected.`)
    res.json({ message: "Skill request rejected", userSkill: updated })
  } catch (error) {
    next(error)
  }
}
