import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { WhatsAppField } from "@/components/common/WhatsAppField"
import { authApi } from "@/lib/api"
import { useUserCtx } from "@/lib/user-context"
import { isValidWhatsapp } from "@/lib/whatsapp"
import { CheckCircle2, MessageCircle } from "lucide-react"

export function WhatsAppPromptDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { user, updateUser } = useUserCtx()
  const [number, setNumber] = useState(user.whatsapp === "880123456789" ? "" : user.whatsapp || "")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setNumber(user.whatsapp === "880123456789" ? "" : user.whatsapp || "")
      setError(null)
      setSuccess(null)
    }
  }, [open, user.whatsapp])

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    // The +88 prefix is fixed; only a complete 11-digit number may be submitted.
    if (!isValidWhatsapp(number)) {
      setError("Enter all 11 digits after +88 (e.g. 01712345678).")
      return
    }

    setSaving(true)
    setError(null)
    try {
      const updated = await authApi.updateProfile({ whatsapp: number })
      updateUser({ whatsapp: updated.whatsapp || number })
      setSuccess("WhatsApp number saved successfully!")
      setTimeout(() => {
        onOpenChange(false)
      }, 1000)
    } catch (err: any) {
      setError(err?.message || "Failed to update WhatsApp number. Please try again.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center mb-1">
            <MessageCircle size={26} />
          </div>
          <DialogTitle className="text-lg font-bold">Add Your WhatsApp Number</DialogTitle>
          <DialogDescription className="text-xs">
            Connect your active WhatsApp number so teammates in CAIR Lab can contact you directly for project tasks, updates, and schedule sync.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSave} className="space-y-4 pt-2">
          {error && (
            <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs font-medium">
              {error}
            </div>
          )}
          {success && (
            <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-medium flex items-center gap-1.5">
              <CheckCircle2 size={14} /> {success}
            </div>
          )}

          <WhatsAppField
            id="prompt-whatsapp"
            value={number}
            onChange={setNumber}
            required
            helperText="Used strictly within CAIR Lab member cards for direct 1-click WhatsApp messaging."
          />

          <DialogFooter className="gap-2 sm:gap-0 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                sessionStorage.setItem("dismissed_whatsapp_prompt", "true")
                onOpenChange(false)
              }}
            >
              Remind Me Later
            </Button>
            <Button type="submit" disabled={saving || !isValidWhatsapp(number)} className="bg-emerald-600 hover:bg-emerald-700 text-white gap-2 font-medium">
              {saving ? "Saving..." : "Save WhatsApp"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
