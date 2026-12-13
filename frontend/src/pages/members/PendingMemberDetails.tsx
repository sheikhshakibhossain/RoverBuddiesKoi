import type { ReactNode } from "react"
import { Badge } from "@/components/ui/badge"
import { MemberAvatar } from "@/components/common/StatusBadge"
import { CalendarDays, GraduationCap, Layers, Mail, MessageCircle, UserRound } from "lucide-react"
import { Member } from "@/types/app"
import { whatsappLink } from "@/lib/whatsapp"

type Detail = { label: string; value: ReactNode }

function DetailGrid({ title, icon, items }: { title: string; icon: ReactNode; items: Detail[] }) {
  return (
    <div className="space-y-2">
      <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
        {icon} {title}
      </p>
      <div className="rounded-lg border border-border bg-card divide-y divide-border/60">
        {items.map((item, i) => (
          <div key={`${title}-${i}`} className="flex items-start justify-between gap-3 px-3 py-2 text-xs">
            <span className="shrink-0 text-muted-foreground">{item.label}</span>
            <span className="text-right text-foreground break-all font-medium">{item.value || "—"}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function formatDate(value?: string) {
  if (!value) return "—"
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? value
    : `${date.toLocaleDateString("en-GB")} ${date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`
}

export default function PendingMemberDetails({ member }: { member: any }) {
  const name = member.name || "Member"
  const whatsapp = String(member.whatsapp || "").replace(/\D/g, "")
  const skills: any[] = Array.isArray(member.skills) ? member.skills : []
  const routines: any[] = Array.isArray(member.routines) ? member.routines : []
  const subteams: string[] = Array.isArray(member.subteams) ? member.subteams : []

  return (
    <div className="space-y-4 py-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5">
          <MemberAvatar member={{ id: member.id, name, initials: (member.initials || name.slice(0, 2)).toUpperCase() } as Member} />
          <div>
            <p className="text-sm font-semibold text-foreground">{name}</p>
            <p className="text-[11px] text-muted-foreground">{member.email}</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          <Badge variant="outline" className="text-[11px]">{member.roleLabel || member.role}</Badge>
          {member.requestedRole && member.requestedRole !== (member.roleLabel || member.role) && (
            <Badge variant="secondary" className="text-[11px]">Requested: {member.requestedRole}</Badge>
          )}
          {member.emailVerified ? <Badge variant="success" className="text-[11px]">Email verified</Badge> : <Badge variant="warning" className="text-[11px]">Email unverified</Badge>}
          {member.onboardingCompleted === false && <Badge variant="warning" className="text-[11px]">Onboarding incomplete</Badge>}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <DetailGrid
          title="Identity"
          icon={<UserRound size={12} />}
          items={[
            { label: "Login email", value: member.email },
            { label: "University email", value: member.universityEmail },
            { label: "University ID", value: member.universityId },
            { label: "Date of birth", value: member.dateOfBirth },
            { label: "Batch", value: member.batch },
            { label: "WhatsApp", value: whatsapp ? <a className="text-primary hover:underline" href={`${whatsappLink(whatsapp)}`} target="_blank" rel="noreferrer">{member.whatsapp}</a> : "" },
          ]}
        />
        <DetailGrid
          title="Assignment"
          icon={<Layers size={12} />}
          items={[
            { label: "Team", value: member.team },
            { label: "Subteam(s)", value: subteams.join(", ") || member.subteam },
            { label: "Role", value: member.roleLabel || member.role },
            { label: "Account status", value: `${member.approvalStatus || "PENDING"}${member.isBlocked ? " (blocked)" : ""}` },
          ]}
        />
        <DetailGrid
          title="Activity"
          icon={<CalendarDays size={12} />}
          items={[
            { label: "Requested", value: formatDate(member.createdAt) },
            { label: "Last updated", value: formatDate(member.updatedAt) },
            { label: "Routine classes", value: `${routines.length} uploaded` },
            { label: "Skills requested", value: `${skills.length} requested` },
          ]}
        />
        <div className="space-y-2">
          <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            <GraduationCap size={12} /> Requested skills
          </p>
          <div className="rounded-lg border border-border bg-card px-3 py-2 min-h-[42px] flex flex-wrap items-center gap-1.5">
            {skills.length === 0 && <span className="text-xs text-muted-foreground">No skills requested.</span>}
            {skills.map(skill => (
              <Badge key={skill.id} variant={
                skill.status === "APPROVED" ? "success" : skill.status === "REJECTED" ? "muted" : "warning"
              } className="text-[11px]">
                {skill.name} <span className="opacity-70">· {skill.category}</span>
              </Badge>
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
          <Mail size={12} /> Uploaded class routine
        </p>
        <div className="rounded-lg border border-border bg-card divide-y divide-border/60">
          {routines.length === 0 && <p className="px-3 py-2 text-xs text-muted-foreground">No routine uploaded.</p>}
          {routines.map(r => (
            <div key={r.id} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
              <span className="font-medium text-foreground">{r.day}</span>
              <span className="text-muted-foreground font-mono">{r.startTime} – {r.endTime}</span>
              <span className="text-foreground">{r.course}</span>
              <span className="text-muted-foreground">{r.room || "—"}</span>
            </div>
          ))}
        </div>
      </div>

      {whatsapp && (
        <a
          href={`${whatsappLink(whatsapp)}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline"
        >
          <MessageCircle size={13} /> Message on WhatsApp
        </a>
      )}
    </div>
  )
}
