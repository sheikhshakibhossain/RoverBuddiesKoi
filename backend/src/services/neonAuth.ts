import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose"
import { Role, type User } from "@prisma/client"
import { prisma } from "../db.js"
import { config } from "../config/index.js"
import { AppError, ForbiddenError, UnauthorizedError } from "../utils/errors.js"

type JwksGetter = ReturnType<typeof createRemoteJWKSet>
let jwksGetter: JwksGetter | null = null

function authBaseUrl() {
  if (!config.NEON_AUTH_BASE_URL) {
    throw new AppError(
      "Neon Auth is not configured on the server: NEON_AUTH_BASE_URL is missing. " +
      "Set it to the full auth URL including the /{db}/auth path, e.g. " +
      "https://ep-xxx.neonauth.region.aws.neon.tech/yourdb/auth — without it, JWT verification always fails.",
      500
    )
  }
  const url = config.NEON_AUTH_BASE_URL.replace(/\/$/, "")
  if (!url.includes("/auth")) {
    console.warn(
      "[Neon Auth] NEON_AUTH_BASE_URL does not contain an /auth path. " +
      "JWKS lives under /{db}/auth, so token verification will fail. " +
      "Did you forget the /yourdb/auth suffix?"
    )
  }
  return url
}

// Neon Auth issuer and audience are the origin of the auth base URL (scheme + host, no path).
function authOrigin() {
  return new URL(authBaseUrl()).origin
}

function getJwks() {
  if (!jwksGetter) {
    jwksGetter = createRemoteJWKSet(new URL(`${authBaseUrl()}/.well-known/jwks.json`))
  }
  return jwksGetter
}

export async function verifyNeonAccessToken(token: string): Promise<JWTPayload & { sub: string }> {
  try {
    const { payload } = await jwtVerify(token, getJwks(), {
      issuer: authOrigin(),
      audience: authOrigin(),
    })
    if (!payload.sub) throw new UnauthorizedError("Invalid or expired authentication token")
    return payload as JWTPayload & { sub: string }
  } catch (error) {
    if (error instanceof AppError) throw error
    throw new UnauthorizedError("Invalid or expired authentication token")
  }
}

// Maps a verified Neon identity to the local profile. One Neon user => one local user.
// Existing profiles (created before Neon Auth) are linked by email, but only when Neon has verified that email.
export async function resolveLocalUser(claims: JWTPayload & { sub: string }): Promise<User> {
  const neonAuthUserId = claims.sub
  const email = String(claims.email || "").trim().toLowerCase()
  const emailVerified = claims.emailVerified === true
  const name = String(claims.name || "").trim()

  if (!email) throw new UnauthorizedError("Your account has no email address.")

  // Already linked under either identity (password or Google) — one profile,
  // one dashboard, regardless of which sign-in method the user picks.
  const linked = await prisma.user.findFirst({
    where: { OR: [{ neonAuthUserId }, { neonAuthUserIdSecondary: neonAuthUserId }] },
  })
  if (linked) {
    if (linked.emailVerified !== emailVerified) {
      return prisma.user.update({ where: { id: linked.id }, data: { emailVerified } })
    }
    return linked
  }

  const sameEmail = await prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" } },
  })

  if (sameEmail) {
    if (!emailVerified) {
      throw new ForbiddenError("Verify your email to link your existing RoverBuddies account.")
    }
    // Same email, different sign-in method (e.g. password then Google):
    // keep the existing identity as primary and link this one as secondary.
    if (sameEmail.neonAuthUserId && sameEmail.neonAuthUserId !== neonAuthUserId) {
      if (sameEmail.neonAuthUserIdSecondary && sameEmail.neonAuthUserIdSecondary !== neonAuthUserId) {
        throw new ForbiddenError("This email is already linked to a different sign-in.")
      }
      return prisma.user.update({
        where: { id: sameEmail.id },
        data: { neonAuthUserIdSecondary: neonAuthUserId, emailVerified: true },
      })
    }
    return prisma.user.update({
      where: { id: sameEmail.id },
      data: { neonAuthUserId, emailVerified: true },
    })
  }

  const org = await prisma.organization.findFirst()
  if (!org) throw new AppError("No organization is set up yet. Please contact an Organization Owner.", 503)

  const displayName = name || email.split("@")[0]
  const initials = displayName
    .split(" ")
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .toUpperCase()
    .slice(0, 2) || "U"

  return prisma.user.create({
    data: {
      neonAuthUserId,
      name: displayName,
      email,
      initials,
      role: Role.MEMBER,
      organizationId: org.id,
      batch: "",
      whatsapp: "",
      emailVerified,
      onboardingCompleted: false,
      avatarUrl: typeof claims.image === "string" ? claims.image : null,
    },
  })
}

// Creates a Neon Auth account on behalf of an Organization Owner. Returns the Neon user id.
export async function createNeonAccount(input: { name: string; email: string; password: string }) {
  const res = await fetch(`${authBaseUrl()}/sign-up/email`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: config.CLIENT_URL,
    },
    body: JSON.stringify(input),
  })
  const data = (await res.json().catch(() => ({}))) as {
    message?: string
    user?: { id: string; emailVerified?: boolean }
  }
  if (!res.ok || !data.user) {
    throw new AppError(data.message || "Could not create the sign-in account.", 400)
  }
  return data.user
}

// Sends Neon's password-reset (or first-password setup) email for an account.
// Used by the Developer CRM so support can unlock a user without seeing secrets.
export async function requestNeonPasswordReset(email: string, redirectTo?: string) {
  const res = await fetch(`${authBaseUrl()}/request-password-reset`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: config.CLIENT_URL,
    },
    body: JSON.stringify({ email, ...(redirectTo ? { redirectTo } : {}) }),
  })
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { message?: string }
    throw new AppError(data.message || "Could not send the password reset email.", 400)
  }
  return true
}
