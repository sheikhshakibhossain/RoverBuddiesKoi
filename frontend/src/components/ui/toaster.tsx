import { CheckCircle2, XCircle } from "lucide-react"
import { dismissToast, useToasts } from "@/lib/toast"
import { cn } from "@/lib/utils"

export function Toaster() {
  const items = useToasts()
  if (items.length === 0) return null
  return (
    <div className="fixed bottom-4 right-4 z-[200] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none">
      {items.map(t => (
        <button
          key={t.id}
          onClick={() => dismissToast(t.id)}
          className={cn(
            "pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-left text-sm shadow-lg bg-card",
            t.kind === "success" ? "border-success/30" : "border-destructive/30"
          )}
        >
          {t.kind === "success"
            ? <CheckCircle2 size={16} className="text-success shrink-0 mt-0.5" />
            : <XCircle size={16} className="text-destructive shrink-0 mt-0.5" />}
          <span className="text-foreground">{t.message}</span>
        </button>
      ))}
    </div>
  )
}
