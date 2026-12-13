import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { MessageCircle } from "lucide-react"

export function WhatsAppMissingBanner({ onOpenModal }: { onOpenModal: () => void }) {
  return (
    <div className="rounded-2xl border border-emerald-500/30 bg-gradient-to-r from-emerald-500/15 via-emerald-500/5 to-card p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm animate-in fade-in slide-in-from-top-2 duration-300">
      <div className="flex items-start sm:items-center gap-3.5">
        <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-500 flex items-center justify-center shrink-0">
          <MessageCircle size={22} className="animate-bounce" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <p className="text-sm font-bold text-foreground">Action Required: Add Your WhatsApp Number</p>
            <Badge variant="outline" className="text-[10px] border-emerald-500/40 text-emerald-500 font-mono">Missing</Badge>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5 max-w-xl">
            Teammates in CAIR Lab need your WhatsApp contact for one-click quick messaging, task coordination, and meeting alerts.
          </p>
        </div>
      </div>
      <Button size="sm" className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white shrink-0 font-semibold shadow-sm" onClick={onOpenModal}>
        <MessageCircle size={14} /> Add WhatsApp Number
      </Button>
    </div>
  )
}
