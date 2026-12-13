import { Lock } from "lucide-react"

export function AccessDenied({ requiredRole }: { requiredRole?: string }) {
  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] text-center">
      <div className="w-16 h-16 rounded-2xl bg-secondary flex items-center justify-center mb-5">
        <Lock size={28} className="text-muted-foreground" />
      </div>
      <h2 className="text-lg font-semibold text-foreground">Access Restricted</h2>
      <p className="text-sm text-muted-foreground mt-2 max-w-sm">
        You don't have permission to view this page.
        {requiredRole && <> Requires <span className="font-medium text-foreground">{requiredRole}</span> or higher.</>}
      </p>
    </div>
  )
}
