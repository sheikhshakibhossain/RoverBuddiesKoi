import { AvailStatus, BadgeVariant, Member } from "@/types/app"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import { AlertCircle, CheckCircle2, Minus, XCircle } from "lucide-react"

export function statusMeta(s: AvailStatus): { dotClass: string; label: string; variant: BadgeVariant; icon: React.ReactNode } {
  const map: Record<string, { dotClass: string; label: string; variant: BadgeVariant; icon: React.ReactNode }> = {
    free: { dotClass: "bg-success", label: "Free", variant: "success" as BadgeVariant, icon: <CheckCircle2 size={11} /> },
    "in-class": { dotClass: "bg-destructive", label: "In Class", variant: "destructive" as BadgeVariant, icon: <XCircle size={11} /> },
    soon: { dotClass: "bg-warning", label: "Class Soon", variant: "warning" as BadgeVariant, icon: <AlertCircle size={11} /> },
    missing: { dotClass: "bg-muted-foreground", label: "No Routine", variant: "muted" as BadgeVariant, icon: <Minus size={11} /> },
  }
  return map[s] ?? map.missing
}

export function StatusBadge({ status }: { status: AvailStatus }) {
  const { label, variant, icon } = statusMeta(status)
  return <Badge variant={variant}>{icon}{label}</Badge>
}

export function MemberAvatar({ member, size = "md" }: { member: Member; size?: "sm" | "md" | "lg" }) {
  const { dotClass } = statusMeta(member.status)
  const dim = size === "sm" ? "w-7 h-7" : size === "lg" ? "w-10 h-10" : "w-8 h-8"
  const dot = size === "sm" ? "w-2 h-2" : "w-2.5 h-2.5"
  return (
    <div className="relative shrink-0">
      <Avatar className={dim}>
        <AvatarFallback className="text-xs bg-accent text-accent-foreground font-medium">{member.initials}</AvatarFallback>
      </Avatar>
      <span className={cn("absolute -bottom-0.5 -right-0.5 rounded-full border-2 border-card", dot, dotClass)} />
    </div>
  )
}
