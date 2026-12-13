import { Request, Response, NextFunction } from "express"
import { Role } from "@prisma/client"
import { prisma } from "../db.js"
import { ForbiddenError, NotFoundError, ValidationError } from "../utils/errors.js"

// Public list used by the registration form
export async function getPublicTeams(_req: Request, res: Response, next: NextFunction) {
  try {
    const org = await prisma.organization.findFirst({ orderBy: { createdAt: "asc" } })
    if (!org) return res.json([])

    const teams = await prisma.team.findMany({
      where: { organizationId: org.id },
      include: { subteams: { orderBy: { name: "asc" } } },
      orderBy: { name: "asc" },
    })

    res.json(
      teams.map((team) => ({
        id: team.id,
        name: team.name,
        description: team.description,
        subteams: team.subteams.map((subteam) => ({
          id: subteam.id,
          name: subteam.name,
          description: subteam.description,
        })),
      }))
    )
  } catch (error) {
    next(error)
  }
}

// Get all teams with subteams for this org
export async function getTeams(req: Request, res: Response, next: NextFunction) {
  try {
    const currentUser = req.user!
    const whereClause: any = { organizationId: currentUser.organizationId }

    // Team isolation: only organization owners see every team
    if (currentUser.role !== "ORG_OWNER") {
      whereClause.id = currentUser.teamId || "__none__"
    }

    const teams = await prisma.team.findMany({
      where: whereClause,
      include: { subteams: { orderBy: { name: "asc" } } },
      orderBy: { name: "asc" },
    })
    res.json(teams)
  } catch (error) {
    next(error)
  }
}

// Get org metadata: unique batches, skills for filter dropdowns
export async function getOrgMeta(req: Request, res: Response, next: NextFunction) {
  try {
    const currentUser = req.user!

    // Batches: distinct batch values for this org
    const users = await prisma.user.findMany({
      where: { organizationId: currentUser.organizationId },
      select: { batch: true },
    })
    const batches = [...new Set(users.map((u) => u.batch).filter(Boolean))].sort()

    // Skills catalog
    const skills = await prisma.skill.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, category: true },
    })

    res.json({ batches, skills })
  } catch (error) {
    next(error)
  }
}

export async function createTeam(req: Request, res: Response, next: NextFunction) {
  try {
    const currentUser = req.user!
    const name = String(req.body.name || "").trim()
    if (!name) throw new ValidationError("Team name is required")

    const existing = await prisma.team.findFirst({
      where: {
        organizationId: currentUser.organizationId,
        name: { equals: name, mode: "insensitive" },
      },
    })
    if (existing) throw new ValidationError("A team with this name already exists")

    const team = await prisma.team.create({
      data: {
        organizationId: currentUser.organizationId,
        name,
        description: req.body.description ? String(req.body.description) : undefined,
      },
      include: { subteams: true },
    })

    res.status(201).json(team)
  } catch (error) {
    next(error)
  }
}

export async function updateTeam(req: Request, res: Response, next: NextFunction) {
  try {
    const currentUser = req.user!
    const id = String(req.params.id)
    const name = String(req.body.name || "").trim()
    if (!name) throw new ValidationError("Team name is required")

    const team = await prisma.team.findFirst({
      where: { id, organizationId: currentUser.organizationId },
    })
    if (!team) throw new NotFoundError("Team not found")

    const duplicate = await prisma.team.findFirst({
      where: {
        organizationId: currentUser.organizationId,
        id: { not: id },
        name: { equals: name, mode: "insensitive" },
      },
    })
    if (duplicate) throw new ValidationError("A team with this name already exists")

    const updated = await prisma.team.update({
      where: { id },
      data: {
        name,
        description: req.body.description !== undefined ? String(req.body.description) : undefined,
      },
      include: { subteams: { orderBy: { name: "asc" } } },
    })

    res.json(updated)
  } catch (error) {
    next(error)
  }
}

export async function deleteTeam(req: Request, res: Response, next: NextFunction) {
  try {
    const currentUser = req.user!
    const id = String(req.params.id)

    const team = await prisma.team.findFirst({
      where: { id, organizationId: currentUser.organizationId },
    })
    if (!team) throw new NotFoundError("Team not found")

    await prisma.team.delete({ where: { id } })
    res.json({ message: "Team deleted successfully" })
  } catch (error) {
    next(error)
  }
}

export async function createSubteam(req: Request, res: Response, next: NextFunction) {
  try {
    const currentUser = req.user!
    const teamId = String(req.params.teamId || req.body.teamId || "")
    const name = String(req.body.name || "").trim()
    if (!name) throw new ValidationError("Subteam name is required")

    const team = await prisma.team.findFirst({
      where: { id: teamId, organizationId: currentUser.organizationId },
    })
    if (!team) throw new NotFoundError("Team not found")

    if (currentUser.role === Role.TEAM_MANAGER && currentUser.teamId !== team.id) {
      throw new ForbiddenError("You can only manage subteams for your own team")
    }

    const duplicate = await prisma.subteam.findFirst({
      where: {
        teamId: team.id,
        name: { equals: name, mode: "insensitive" },
      },
    })
    if (duplicate) throw new ValidationError("A subteam with this name already exists in this team")

    const subteam = await prisma.subteam.create({
      data: {
        teamId: team.id,
        name,
        description: req.body.description ? String(req.body.description) : undefined,
      },
    })

    res.status(201).json(subteam)
  } catch (error) {
    next(error)
  }
}

export async function updateSubteam(req: Request, res: Response, next: NextFunction) {
  try {
    const currentUser = req.user!
    const teamId = String(req.params.teamId)
    const id = String(req.params.id)
    const name = String(req.body.name || "").trim()
    if (!name) throw new ValidationError("Subteam name is required")

    const subteam = await prisma.subteam.findFirst({
      where: { id, teamId, team: { organizationId: currentUser.organizationId } },
      include: { team: true },
    })
    if (!subteam) throw new NotFoundError("Subteam not found")

    if (currentUser.role === Role.TEAM_MANAGER && currentUser.teamId !== subteam.teamId) {
      throw new ForbiddenError("You can only manage subteams for your own team")
    }

    const duplicate = await prisma.subteam.findFirst({
      where: {
        teamId: subteam.teamId,
        id: { not: id },
        name: { equals: name, mode: "insensitive" },
      },
    })
    if (duplicate) throw new ValidationError("A subteam with this name already exists in this team")

    const updated = await prisma.subteam.update({
      where: { id },
      data: {
        name,
        description: req.body.description !== undefined ? String(req.body.description) : undefined,
      },
    })

    res.json(updated)
  } catch (error) {
    next(error)
  }
}

export async function deleteSubteam(req: Request, res: Response, next: NextFunction) {
  try {
    const currentUser = req.user!
    const teamId = String(req.params.teamId)
    const id = String(req.params.id)

    const subteam = await prisma.subteam.findFirst({
      where: { id, teamId, team: { organizationId: currentUser.organizationId } },
    })
    if (!subteam) throw new NotFoundError("Subteam not found")

    if (currentUser.role === Role.TEAM_MANAGER && currentUser.teamId !== subteam.teamId) {
      throw new ForbiddenError("You can only manage subteams for your own team")
    }

    await prisma.subteam.delete({ where: { id } })
    res.json({ message: "Subteam deleted successfully" })
  } catch (error) {
    next(error)
  }
}
