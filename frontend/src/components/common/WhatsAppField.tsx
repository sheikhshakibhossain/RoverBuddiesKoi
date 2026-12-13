import { Input } from "@/components/ui/input"
import { Phone } from "lucide-react"
import { isValidWhatsapp, normalizeWhatsappDigits, WHATSAPP_PREFIX, WHATSAPP_PLACEHOLDER } from "@/lib/whatsapp"
import { cn } from "@/lib/utils"

// WhatsApp input with a FIXED +88 prefix. The user only types the 11-digit
// local number (starting with 01); anything else is rejected before submit.
export function WhatsAppField({
  id,
  label = "WhatsApp Number",
  value,
  onChange,
  required = false,
  helperText,
  className,
}: {
  id: string
  label?: string
  value: string
  onChange: (v: string) => void
  required?: boolean
  helperText?: string
  className?: string
}) {
  const digits = normalizeWhatsappDigits(value)
  const valid = isValidWhatsapp(digits)

  return (
    <div className={cn("space-y-1.5", className)}>
      <label className="text-xs font-semibold text-foreground flex items-center gap-1.5" htmlFor={id}>
        <Phone size={13} className="text-muted-foreground shrink-0" />
        <span className="truncate">{label}</span>
        {required && <span className="text-destructive">*</span>}
      </label>
      <div className="flex items-stretch">
        <span className="inline-flex items-center gap-1 rounded-l-md border border-r-0 border-border bg-muted/70 px-3 text-xs font-mono font-semibold text-foreground select-none">
          {WHATSAPP_PREFIX}
          <span className="text-muted-foreground font-normal">BD</span>
        </span>
        <Input
          id={id}
          inputMode="numeric"
          autoComplete="tel-national"
          placeholder={WHATSAPP_PLACEHOLDER}
          maxLength={11}
          value={digits}
          onChange={(e) => onChange(normalizeWhatsappDigits(e.target.value))}
          className="rounded-l-none h-10 font-mono tracking-wide"
        />
      </div>
      <p className={cn("text-[10px] leading-none mt-0.5", digits && !valid ? "text-destructive" : "text-muted-foreground")}>
        {digits && !valid
          ? "Enter the full 11-digit number starting with 01."
          : helperText || "Fixed +88 country code. Type the remaining 11 digits (e.g. 01712345678)."}
      </p>
    </div>
  )
}
