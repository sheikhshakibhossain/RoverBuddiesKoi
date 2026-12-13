import { MEMBERS } from "@/lib/constants"
import { Card, CardContent } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { cn } from "@/lib/utils"

export function StatCard({ label, value, sub, icon, variant }: {
  label: string; value: number; sub: string; icon: React.ReactNode
  variant: "success" | "destructive" | "warning" | "muted"
}) {
  const colorMap = {
    success: { text: "text-success", indicator: "bg-success" },
    destructive: { text: "text-destructive", indicator: "bg-destructive" },
    warning: { text: "text-warning", indicator: "bg-warning" },
    muted: { text: "text-muted-foreground", indicator: "bg-muted-foreground" },
  }
  const { text, indicator } = colorMap[variant]
  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-start justify-between mb-3">
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{label}</p>
          <div className="w-8 h-8 rounded-lg bg-secondary flex items-center justify-center">
            <span className={text}>{icon}</span>
          </div>
        </div>
        <p className={cn("text-3xl font-bold font-mono", text)}>{value}</p>
        <p className="text-xs text-muted-foreground mt-1">{sub}</p>
        <Progress value={(value / Math.max(MEMBERS.length, 1)) * 100} className="h-1 mt-3 bg-secondary" indicatorClassName={indicator} />
      </CardContent>
    </Card>
  )
}
