import { Button } from "@/components/ui/button"
import { AlertTriangle, Upload } from "lucide-react"

export function RoutineRestrictionBanner({ onUpload }: { onUpload: () => void }) {
  return (
    <div className="rounded-xl border border-warning/30 bg-warning/5 p-5 flex items-start gap-4">
      <div className="w-10 h-10 rounded-lg bg-warning/15 flex items-center justify-center shrink-0">
        <AlertTriangle size={20} className="text-warning" />
      </div>
      <div className="flex-1">
        <p className="text-sm font-semibold text-foreground">Routine Upload Required</p>
        <p className="text-xs text-muted-foreground mt-1">
          The semester upload deadline has passed. You must upload your current class routine to use the platform.
          Your availability is currently shown as <span className="font-medium text-muted-foreground">No Routine</span> to all team members.
        </p>
        <Button size="sm" className="gap-1.5 mt-3" onClick={onUpload}>
          <Upload size={13} /> Upload Routine Now
        </Button>
      </div>
    </div>
  )
}
