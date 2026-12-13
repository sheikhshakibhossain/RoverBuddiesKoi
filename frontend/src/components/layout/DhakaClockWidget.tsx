import { useState, useEffect } from "react"
import { formatDhakaDate, formatDhakaTime } from "@/lib/time"
import { Badge } from "@/components/ui/badge"
import { Clock } from "lucide-react"

export function DhakaClockWidget() {
  const [now, setNow] = useState<Date>(new Date())

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date())
    }, 1000)
    return () => clearInterval(timer)
  }, [])

  return (
    <div className="md:flex hidden  items-center gap-1.5 sm:gap-2 px-2 sm:px-2.5 py-1 rounded-lg bg-muted/60 border border-border text-xs font-mono select-none">
      <div className="flex items-center gap-1 sm:gap-1.5 text-primary">
        <Clock size={12} className="text-primary animate-pulse shrink-0" />
        <span className="font-semibold text-foreground tracking-tight text-[11px] sm:text-xs">{formatDhakaTime(now)}</span>
      </div>
      <span className="text-muted-foreground/40 hidden md:inline">|</span>
      <span className="text-muted-foreground text-[11px] hidden md:inline">{formatDhakaDate(now)}</span>
      <Badge variant="outline" className="text-[9px] px-1 py-0 h-4 border-primary/30 text-primary font-semibold hidden lg:inline-flex">
        BST (UTC+6)
      </Badge>
    </div>
  )
}
