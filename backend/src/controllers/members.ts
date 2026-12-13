import { Request, Response, NextFunction } from "express"
import { prisma } from "../db.js"
import { calculateAvailability, getDhakaTimeParts } from "../services/availability.js"
import { DayOfWeek, Role } from "@prisma/client"
import { ForbiddenError, NotFoundError, ValidationError } from "../utils/errors.js"
import { canManageUser, canViewRoutine, canViewUser, isOwnerLike, visibleUsersWhere } from "../services/scope.js"
import { createNotification } from "./notifications.js"

export async function getMembers(req: Request, res: Response, next: NextFunction) {
  try {
    const currentUser = req.user!
    const { team, subteamId, status, day, time, skill, batch, search } = req.query

    // Target day & time calculation in Dhaka Timezone (ignore "all")
    const dhakaNow = getDhakaTimeParts()
    const targetDayStr = (day && typeof day === "string" && day !== "all") ? day : dhakaNow.day
    const targetTimeStr = (time && typeof time === "string" && time !== "all") ? time : dhakaNow.timeStr24

    // Team isolation: non-owners only ever see their own team
    const whereClause: any = { ...visibleUsersWhere(currentUser) }

    // Explicit Filter Overrides (only narrow the visible set)
    if (team && typeof team === "string" && team !== "all" && isOwnerLike(currentUser.role)) {
      const teamObj = await prisma.team.findFirst({ where: { name: team, organizationId: currentUser.organizationId } })
      if (teamObj) whereClause.teamId = teamObj.id
    }

    // Subteam filter by id (names repeat across teams); the team boundary above still applies
    if (subteamId && typeof subteamId === "string" && subteamId !== "all") {
      whereClause.subteams = { some: { subteamId } }
    }

    if (batch && typeof batch === "string" && batch !== "all") {
      whereClause.batch = batch
    }

    if (search && typeof search === "string" && search.trim() !== "") {
      whereClause.OR = [
        { name: { contains: search, mode: "insensitive" } },
      ]
    }

    // Load active semester for filtering routines and exams
    const activeSemester = await prisma.semester.findFirst({
      where: { organizationId: currentUser.organizationId, isActive: true },
    })

    const users = await prisma.user.findMany({
      where: whereClause,
      include: {
        team: true,
        subteams: { include: { subteam: true } },
        routines: activeSemester ? { where: { semesterId: activeSemester.id } } : true,
        examRoutines: activeSemester ? { where: { semesterId: activeSemester.id } } : true,
        skills: {
          where: { status: "APPROVED" },
          include: { skill: true },
        },
      },
      orderBy: { name: "asc" },
    })

    let mappedMembers = users.map((u) => {
      const classSlots = u.routines.map((r) => ({
        day: r.day,
        startTime: r.startTime,
        endTime: r.endTime,
        course: r.course,
        room: r.room,
        isExam: false,
      }))
      const examSlots = (u.examRoutines || []).map((e) => ({
        day: e.day,
        startTime: e.startTime,
        endTime: e.endTime,
        course: `[${e.examType || "Exam"}] ${e.course}`,
        room: e.room,
        date: e.date || undefined,
        isExam: true,
      }))
      const schedule = [...classSlots, ...examSlots]

      const avail = calculateAvailability(
        schedule,
        targetDayStr as DayOfWeek,
        targetTimeStr
      )

      const approvedSkillNames = u.skills.map((s) => s.skill.name)
      const subteamNames = u.subteams.map((st) => st.subteam.name)

      return {
        id: u.id,
        name: u.name,
        email: u.email,
        initials: u.initials,
        org: "CAIR Lab",
        team: u.team?.name || "UMRT",
        subteams: subteamNames.length > 0 ? subteamNames : ["Software"],
        status: avail.status,
        nextChange: avail.nextChange,
        currentClass: avail.currentClass,
        remainingMin: avail.remainingMin,
        skills: approvedSkillNames,
        skillDetails: u.skills.map((s) => ({ name: s.skill.name, category: s.skill.category })),
        batch: u.batch,
        whatsapp: u.whatsapp,
        universityEmail: u.universityEmail || "",
        dateOfBirth: u.dateOfBirth ? u.dateOfBirth.toISOString().slice(0, 10) : "",
        avatarUrl: u.avatarUrl || "",
        createdAt: u.createdAt.toISOString(),
        role: roleLabel(u.role),
        roleCode: u.role,
        teamId: u.teamId ?? "",
        subteamIds: u.subteams.map((st) => st.subteamId),
        isBlocked: u.isBlocked,
        canManage: canManageUser(currentUser, { id: u.id, role: u.role, teamId: u.teamId, subteamIds: u.subteams.map((st) => st.subteamId) }),
        schedule,
      }
    })

    // Filter by calculated status if requested
    if (status && typeof status === "string" && status !== "all") {
      mappedMembers = mappedMembers.filter((m) => m.status === status)
    }

    // Filter by skill if requested
    if (skill && typeof skill === "string" && skill !== "all") {
      mappedMembers = mappedMembers.filter((m) => m.skills.includes(skill))
    }

    res.json(mappedMembers)
  } catch (error) {
    next(error)
  }
}

export async function getMemberById(req: Request, res: Response, next: NextFunction) {
  try {
    const currentUser = req.user!
    const id = String(req.params.id)
    const activeSemester = await prisma.semester.findFirst({
      where: { organizationId: currentUser.organizationId, isActive: true },
    })

    const u = await prisma.user.findUnique({
      where: { id },
      include: {
        team: true,
        subteams: { include: { subteam: true } },
        routines: activeSemester ? { where: { semesterId: activeSemester.id } } : true,
        examRoutines: activeSemester ? { where: { semesterId: activeSemester.id } } : true,
        skills: {
          where: { status: "APPROVED" },
          include: { skill: true },
        },
      },
    })

    if (!u || u.organizationId !== currentUser.organizationId || u.onboardingCompleted === false || !canViewUser(currentUser, {
      id: u.id, role: u.role, teamId: u.teamId, subteamIds: u.subteams.map((st) => st.subteamId),
    })) {
      throw new NotFoundError("Member not found")
    }

    const classSlots = u.routines.map((r) => ({
      day: r.day,
      startTime: r.startTime,
      endTime: r.endTime,
      course: r.course,
      room: r.room,
      isExam: false,
    }))
    const examSlots = (u.examRoutines || []).map((e) => ({
      day: e.day,
      startTime: e.startTime,
      endTime: e.endTime,
      course: `[${e.examType || "Exam"}] ${e.course}`,
      room: e.room,
      date: e.date || undefined,
      isExam: true,
    }))
    const schedule = [...classSlots, ...examSlots]

    const dhakaNow = getDhakaTimeParts()
    const avail = calculateAvailability(schedule, dhakaNow.day, dhakaNow.timeStr24)
    const todayRoutine = schedule
      .filter((s) => s.day === dhakaNow.day)
      .sort((a, b) => a.startTime.localeCompare(b.startTime))

    // The full weekly routine is manager-only. Members never receive it here —
    // they only get today's work list through the members list endpoint or todayRoutine.
    const canView = canViewRoutine(currentUser, {
      id: u.id,
      role: u.role,
      teamId: u.teamId,
      subteamIds: u.subteams.map((st) => st.subteamId),
    }) || currentUser.id === u.id

    // Public profile only: no account email, no student ID
    res.json({
      id: u.id,
      name: u.name,
      initials: u.initials,
      team: u.team?.name || "",
      subteams: u.subteams.map((st) => st.subteam.name),
      status: avail.status,
      nextChange: avail.nextChange,
      currentClass: avail.currentClass,
      remainingMin: avail.remainingMin,
      skills: u.skills.map((s) => s.skill.name),
      skillDetails: u.skills.map((s) => ({ name: s.skill.name, category: s.skill.category })),
      batch: u.batch,
      whatsapp: u.whatsapp,
      universityEmail: u.universityEmail || "",
      dateOfBirth: u.dateOfBirth ? u.dateOfBirth.toISOString().slice(0, 10) : "",
      avatarUrl: u.avatarUrl || "",
      role: roleLabel(u.role),
      todayRoutine,
      examRoutine: examSlots,
      canViewRoutine: canView,
      routine: canView
        ? [...schedule].sort((a, b) => a.startTime.localeCompare(b.startTime))
        : [],
    })
  } catch (error) {
    next(error)
  }
}

// Block or unblock a member. Managers can only change people inside their own scope.
export async function setMemberAccess(req: Request, res: Response, next: NextFunction) {
  try {
    const currentUser = req.user!
    const id = String(req.params.id)
    const blocked = req.body?.blocked
    if (typeof blocked !== "boolean") throw new ValidationError("blocked must be true or false")

    const target = await prisma.user.findUnique({ where: { id }, include: { subteams: true } })
    if (!target || target.organizationId !== currentUser.organizationId || target.role === Role.DEV) throw new NotFoundError("Member not found")

    const allowed = canManageUser(currentUser, {
      id: target.id, role: target.role, teamId: target.teamId, subteamIds: target.subteams.map((st) => st.subteamId),
    })
    if (!allowed) throw new ForbiddenError("You cannot change this member's access")

    const updated = await prisma.user.update({ where: { id }, data: { isBlocked: blocked } })
    res.json({ id: updated.id, isBlocked: updated.isBlocked })
  } catch (error) {
    next(error)
  }
}

export async function getPendingRoles(req: Request, res: Response, next: NextFunction) {
  try {
    const currentUser = req.user!

    let whereClause: any = {
      organizationId: currentUser.organizationId,
      requestedRole: { not: null },
      role: { not: Role.DEV },
    }

    if (currentUser.role !== "ORG_OWNER") {
      whereClause.teamId = currentUser.teamId ?? "__none__"
    }

    const pendingUsers = await prisma.user.findMany({
      where: whereClause,
      include: {
        team: true,
        subteams: { include: { subteam: true } },
      },
      orderBy: { createdAt: "desc" },
    })

    const result = pendingUsers.map((u) => ({
      id: u.id,
      name: u.name,
      team: u.team?.name || "UMRT",
      subteam: u.subteams[0]?.subteam?.name || "Software",
      currentRole: u.role,
      requestedRole: u.requestedRole,
      requestedAt: u.createdAt, // Just using createdAt since we don't have a specific requestedAt timestamp
    }))

    res.json(result)
  } catch (error) {
    next(error)
  }
}

export async function updateRole(req: Request, res: Response, next: NextFunction) {
  try {
    const id = String(req.params.id)
    const { action } = req.body // "approve" or "reject"
    const currentUser = req.user!

    const userToUpdate = await prisma.user.findUnique({ where: { id } })
    if (!userToUpdate) throw new NotFoundError("Member not found")
    if (userToUpdate.organizationId !== currentUser.organizationId) {
      throw new NotFoundError("Member not found")
    }

    if (currentUser.role !== "ORG_OWNER" && userToUpdate.teamId !== currentUser.teamId) {
      throw new NotFoundError("Member not found in your team")
    }

    if (!userToUpdate.requestedRole) {
      return res.status(400).json({ error: "User has no pending role request" })
    }

    if (action === "approve" && currentUser.role === "TEAM_MANAGER" && userToUpdate.requestedRole === Role.TEAM_MANAGER) {
      throw new ForbiddenError("Only the Organization Owner can approve a Team Manager.")
    }

    if (action === "approve") {
      const updated = await prisma.user.update({
        where: { id },
        data: {
          role: userToUpdate.requestedRole,
          requestedRole: null,
        },
      })
      res.json({ message: "Role approved", user: updated })
    } else {
      const updated = await prisma.user.update({
        where: { id },
        data: {
          requestedRole: null,
        },
      })
      res.json({ message: "Role rejected", user: updated })
    }
  } catch (error) {
    next(error)
  }
}

export async function assignMember(req: Request, res: Response, next: NextFunction) {
  try {
    const currentUser = req.user!
    const isOwner = currentUser.role === Role.ORG_OWNER
    const isTeamManager = currentUser.role === Role.TEAM_MANAGER
    if (!isOwner && !isTeamManager) {
      throw new ForbiddenError("Only the Organization Owner or a Team Manager can assign members.")
    }

    const id = String(req.params.id)
    const teamId = String(req.body.teamId || "")
    const subteamId = req.body.subteamId ? String(req.body.subteamId) : null
    const roleInput = String(req.body.role || "")

    const roleMap: Record<string, Role> = {
      MEMBER: Role.MEMBER,
      SUBTEAM_MANAGER: Role.SUBTEAM_MANAGER,
      TEAM_MANAGER: Role.TEAM_MANAGER,
    }
    const role = roleMap[roleInput]
    if (!role) throw new ValidationError("Select a valid role.")
    if (!teamId) throw new ValidationError("Select a team.")

    const team = await prisma.team.findFirst({
      where: { id: teamId, organizationId: currentUser.organizationId },
    })
    if (!team) throw new NotFoundError("Team not found")

    const member = await prisma.user.findFirst({
      where: { id, organizationId: currentUser.organizationId },
    })
    if (!member || member.role === Role.DEV) throw new NotFoundError("Member not found")
    if (member.role === Role.ORG_OWNER) {
      throw new ValidationError("Organization owners cannot be assigned to a team.")
    }

    if (isTeamManager) {
      if (!currentUser.teamId || teamId !== currentUser.teamId) {
        throw new ForbiddenError("Team Managers can only assign members within their own team.")
      }
      if (member.id === currentUser.id) {
        throw new ForbiddenError("You cannot change your own assignment.")
      }
      if (member.role === Role.TEAM_MANAGER) {
        throw new ForbiddenError("Only the Organization Owner can change a Team Manager.")
      }
      if (member.teamId && member.teamId !== currentUser.teamId) {
        throw new ForbiddenError("This member belongs to another team.")
      }
      if (role === Role.TEAM_MANAGER) {
        throw new ForbiddenError("Only the Organization Owner can promote a Team Manager.")
      }
    }

    let subteam = null
    if (subteamId) {
      subteam = await prisma.subteam.findFirst({
        where: { id: subteamId, teamId },
      })
      if (!subteam) throw new ValidationError("Selected subteam does not belong to this team.")
    }

    if (role !== Role.TEAM_MANAGER && !subteam) {
      throw new ValidationError("Select a subteam for this role.")
    }

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: { teamId, role, requestedRole: null },
      })
      await tx.userSubteam.deleteMany({ where: { userId: id } })
      if (subteam) {
        await tx.userSubteam.create({
          data: { userId: id, subteamId: subteam.id },
        })
      }
    })

    const updated = await prisma.user.findUnique({
      where: { id },
      include: { team: true, subteams: { include: { subteam: true } } },
    })

    res.json({
      message: "Member assigned successfully",
      user: updated
        ? {
            id: updated.id,
            name: updated.name,
            email: updated.email,
            role: updated.role,
            team: updated.team?.name || "",
            subteams: updated.subteams.map((st) => st.subteam.name),
          }
        : null,
    })
  } catch (error) {
    next(error)
  }
}

function roleLabel(role: string): string {
  switch (role) {
    case "DEV": return "Developer"
    case "ORG_OWNER": return "Organization Owner"
    case "TEAM_MANAGER": return "Team Manager"
    case "SUBTEAM_MANAGER": return "Subteam Manager"
    default: return "Member"
  }
}

export async function getPendingApprovals(req: Request, res: Response, next: NextFunction) {
  try {
    const currentUser = req.user!
    // Who can approve whom
    let where: any = { organizationId: currentUser.organizationId, approvalStatus: "PENDING", role: { not: Role.DEV } }
    if (currentUser.role === Role.SUBTEAM_MANAGER) {
      // subteam managers approve members in their subteams
      where.role = Role.MEMBER
      where.subteams = { some: { subteamId: { in: currentUser.subteamIds } } }
    } else if (currentUser.role === Role.TEAM_MANAGER) {
      // team managers approve members + subteam managers in their team
      where.teamId = currentUser.teamId
      where.role = { in: [Role.MEMBER, Role.SUBTEAM_MANAGER] }
    } else if (currentUser.role === Role.ORG_OWNER) {
      // owners approve team managers (and anyone else pending)
      // owners can approve anyone pending
    } else {
      throw new ForbiddenError("Not authorized")
    }
    const users = await prisma.user.findMany({
      where,
      include: {
        team: true,
        subteams: { include: { subteam: true } },
        skills: { include: { skill: true } },
        routines: { orderBy: [{ day: "asc" }, { startTime: "asc" }] },
      },
      orderBy: { createdAt: "asc" },
    })
    // A manager deciding on a request needs the whole profile, not just the
    // name/role shown in the queue — hence the full detail payload here.
    res.json(users.map(u => ({
      id: u.id,
      name: u.name,
      initials: u.initials,
      email: u.email,
      universityEmail: u.universityEmail || "",
      universityId: u.universityId || "",
      whatsapp: u.whatsapp,
      dateOfBirth: u.dateOfBirth ? u.dateOfBirth.toISOString().slice(0, 10) : "",
      batch: u.batch,
      role: u.role,
      roleLabel: roleLabel(u.role),
      requestedRole: u.requestedRole ? roleLabel(u.requestedRole) : "",
      team: u.team?.name || "",
      teamId: u.teamId || "",
      subteam: u.subteams?.[0]?.subteam?.name || "",
      subteams: u.subteams.map(st => st.subteam.name),
      avatarUrl: u.avatarUrl || "",
      emailVerified: u.emailVerified,
      onboardingCompleted: u.onboardingCompleted,
      approvalStatus: u.approvalStatus,
      isBlocked: u.isBlocked,
      createdAt: u.createdAt.toISOString(),
      updatedAt: u.updatedAt.toISOString(),
      skills: u.skills.map(s => ({
        id: s.id,
        name: s.skill.name,
        category: s.skill.category,
        status: s.status,
      })),
      routines: u.routines.map(r => ({
        id: r.id,
        day: r.day,
        startTime: r.startTime,
        endTime: r.endTime,
        course: r.course,
        room: r.room || "",
      })),
    })))
  } catch (e) { next(e) }
}

export async function approveMember(req: Request, res: Response, next: NextFunction) {
  try {
    const currentUser = req.user!
    const id = String(req.params.id)
    const target = await prisma.user.findUnique({ where: { id } })
    if (!target || target.organizationId !== currentUser.organizationId || target.role === Role.DEV) throw new NotFoundError("Member not found")
    // Hierarchy check
    if (target.role === Role.TEAM_MANAGER && currentUser.role !== Role.ORG_OWNER) throw new ForbiddenError("Only org owner can approve team managers")
    if (target.role === Role.SUBTEAM_MANAGER && currentUser.role !== Role.ORG_OWNER && currentUser.role !== Role.TEAM_MANAGER) throw new ForbiddenError("Not authorized")
    if (target.role === Role.MEMBER && currentUser.role !== Role.ORG_OWNER && currentUser.role !== Role.TEAM_MANAGER && currentUser.role !== Role.SUBTEAM_MANAGER) throw new ForbiddenError("Not authorized")
    // team manager can only approve within their team
    if (currentUser.role === Role.TEAM_MANAGER && target.teamId !== currentUser.teamId) throw new ForbiddenError("Not in your team")
    // subteam manager can only approve members in their subteam
    if (currentUser.role === Role.SUBTEAM_MANAGER) {
      const targetSubs = await prisma.userSubteam.findMany({ where: { userId: id } })
      if (!targetSubs.some(s => currentUser.subteamIds.includes(s.subteamId))) throw new ForbiddenError("Not in your subteam")
    }
    await prisma.user.update({ where: { id }, data: { approvalStatus: "APPROVED" } })
    await createNotification(id, "member_approved", "Account approved", "Your account has been approved. You can now access the dashboard.")
    res.json({ ok: true })
  } catch (e) { next(e) }
}

export async function rejectMember(req: Request, res: Response, next: NextFunction) {
  try {
    const currentUser = req.user!
    const id = String(req.params.id)
    const target = await prisma.user.findUnique({ where: { id } })
    if (!target || target.organizationId !== currentUser.organizationId || target.role === Role.DEV) throw new NotFoundError("Member not found")
    // Delete the rejected user and all related data
    await prisma.userSubteam.deleteMany({ where: { userId: id } })
    await prisma.userSkill.deleteMany({ where: { userId: id } })
    await prisma.classRoutine.deleteMany({ where: { userId: id } })
    await prisma.refreshToken.deleteMany({ where: { userId: id } })
    await prisma.notification.deleteMany({ where: { userId: id } })
    await prisma.user.delete({ where: { id } })
    res.json({ ok: true, deleted: true })
  } catch (e) { next(e) }
}

export async function deleteMember(req: Request, res: Response, next: NextFunction) {
  try {
    const currentUser = req.user!
    if (currentUser.role !== "ORG_OWNER" && currentUser.role !== "DEV") throw new ForbiddenError("Only organization owners can delete members.")
    const id = String(req.params.id)
    const target = await prisma.user.findUnique({ where: { id } })
    if (!target || target.organizationId !== currentUser.organizationId || target.role === Role.DEV) throw new NotFoundError("Member not found")
    if (target.id === currentUser.id) throw new ForbiddenError("You cannot delete yourself.")
    await prisma.userSubteam.deleteMany({ where: { userId: id } })
    await prisma.userSkill.deleteMany({ where: { userId: id } })
    await prisma.classRoutine.deleteMany({ where: { userId: id } })
    await prisma.refreshToken.deleteMany({ where: { userId: id } })
    await prisma.notification.deleteMany({ where: { userId: id } })
    await prisma.user.delete({ where: { id } })
    res.json({ ok: true, deleted: true })
  } catch (e) { next(e) }
}
