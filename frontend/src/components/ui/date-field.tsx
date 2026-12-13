import { useEffect, useRef, useState } from "react"
import { CalendarDays } from "lucide-react"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { displayDateToIso, isoToDisplayDate, maskDisplayDate } from "@/lib/date"

/**
 * Date input that shows and accepts `dd/mm/yyyy` while working with ISO
 * (`YYYY-MM-DD`) values. The calendar button opens the hidden native date
 * picker, which keeps the browser's calendar UI.
 */
export function DateField({
  id,
  value,
  onChange,
  placeholder = "dd/mm/yyyy",
  min,
  max,
  disabled = false,
  className,
  inputClassName,
  ariaLabel = "Open calendar",
}: {
  id?: string
  /** ISO value (`YYYY-MM-DD`). */
  value: string
  /** Receives the ISO value, or an empty string while incomplete/invalid. */
  onChange: (iso: string) => void
  placeholder?: string
  min?: string
  max?: string
  disabled?: boolean
  className?: string
  inputClassName?: string
  ariaLabel?: string
}) {
  const [text, setText] = useState(isoToDisplayDate(value))
  const pickerRef = useRef<HTMLInputElement>(null)

  // Keep the typed text in sync when the value changes from outside (picker).
  useEffect(() => {
    if (displayDateToIso(text) !== value) setText(isoToDisplayDate(value))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])

  const handleTyped = (raw: string) => {
    const formatted = maskDisplayDate(raw)
    setText(formatted)
    onChange(displayDateToIso(formatted))
  }

  const openPicker = () => {
    const input = pickerRef.current
    if (!input) return
    if (typeof input.showPicker === "function") input.showPicker()
    else input.click()
  }

  return (
    <div className={cn("relative", className)}>
      <Input
        id={id}
        inputMode="numeric"
        placeholder={placeholder}
        maxLength={10}
        value={text}
        onChange={e => handleTyped(e.target.value)}
        disabled={disabled}
        className={cn("pr-9 font-mono", inputClassName)}
      />
      {!disabled && (
        <button
          type="button"
          onClick={openPicker}
          aria-label={ariaLabel}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-foreground transition-colors hover:bg-muted hover:text-primary"
        >
          <CalendarDays size={15} />
        </button>
      )}
      <input
        ref={pickerRef}
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        value={value}
        min={min}
        max={max}
        onChange={e => onChange(e.target.value)}
        className="pointer-events-none absolute bottom-0 right-0 h-0 w-0 opacity-0"
      />
    </div>
  )
}
