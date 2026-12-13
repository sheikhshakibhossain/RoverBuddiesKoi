// Promotes an existing account to the hidden DEV role.
// Usage: DEV_EMAIL=you@example.com npx tsx scripts/makeDev.ts
// The account must already exist (sign up normally first, then promote it).
import { PrismaClient, Role } from "@prisma/client"

const prisma = new PrismaClient()

async function main() {
  const email = (process.env.DEV_EMAIL || process.argv[2] || "").trim().toLowerCase()
  if (!email) {
    console.error("Pass the developer email: DEV_EMAIL=you@example.com npx tsx scripts/makeDev.ts")
    process.exit(1)
  }
  const user = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } })
  if (!user) {
    console.error(`No account found for ${email}. Sign up with that email first, then run this again.`)
    process.exit(1)
  }
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { role: Role.DEV, approvalStatus: "APPROVED", onboardingCompleted: true, isBlocked: false },
  })
  console.log(`✅ ${updated.name} <${updated.email}> is now a hidden DEV account.`)
}

main()
  .catch((e) => { console.error(e); process.exit(1) })
  .finally(() => prisma.$disconnect())
