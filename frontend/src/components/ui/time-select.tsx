import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { timeToMinutes } from "@/lib/time"
import { cn } from "@/lib/utils"
import { Clock, X } from "lucide-react"

const HOURS = Array.from({ length: 12 }, (_, i) => i + 1)
const MINUTES = Array.from({ length: 60 }, (_, i) => i)
const MERIDIEMS = ["AM", "PM"] as const

function pad(n: number): string {
  return String(n).padStart(2, "0")
}

/**
 * Single time field with a selection panel (same idea as the date field):
 * the field shows the chosen time and the panel picks hour, minute and AM/PM.
 * Works with the app's 24-hour "HH:mm" values and emits the same format.
 */
export function TimeSelect({
  value,
  onChange,
  disabled = false,
  className,
  ariaLabel,
  placeholder = "Select time",
}: {
  /** 24-hour "HH:mm" (empty string = no time chosen yet). */
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  className?: string
  ariaLabel?: string
  placeholder?: string
}) {
  const hasValue = /^\d{1,2}:\d{2}/.test(String(value || "").trim())
  const totalMins = hasValue ? timeToMinutes(value) : 9 * 60
  const h24 = Math.floor(totalMins / 60) % 24
  const minute = totalMins % 60
  const meridiem = h24 >= 12 ? "PM" : "AM"
  const hour12 = h24 % 12 === 0 ? 12 : h24 % 12
  const display = hasValue ? `${pad(hour12)}:${pad(minute)} ${meridiem}` : ""

  const emit = (nextHour12: number, nextMinute: number, nextMeridiem: string) => {
    let h = nextHour12 % 12
    if (nextMeridiem === "PM") h += 12
    onChange(`${pad(h)}:${pad(nextMinute)}`)
  }

  const chip = (active: boolean) =>
    cn(
      "h-7 rounded-md text-[11px] font-mono font-medium transition-colors",
      active
        ? "bg-primary text-primary-foreground shadow-sm"
        : "text-foreground hover:bg-muted"
    )

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild disabled={disabled}>
        <button
          type="button"
          aria-label={ariaLabel || "Select time"}
          disabled={disabled}
          className={cn(
            "flex h-9 w-full items-center justify-between gap-2 rounded-md border border-border bg-card px-3 text-left text-xs shadow-sm transition-colors",
            "hover:border-primary/40 focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-60",
            className
          )}
        >
          <span className={cn("font-mono truncate", hasValue ? "text-foreground" : "text-muted-foreground")}>
            {display || placeholder}
          </span>
          <Clock size={13} className="shrink-0 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="start" className="w-[272px] p-0">
        {/* Header: live preview + AM/PM */}
        <div className="flex items-center justify-between gap-2 border-b border-border p-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Selected time</p>
            <p className="text-lg font-black font-mono text-foreground leading-tight">
              {hasValue ? `${pad(hour12)}:${pad(minute)}` : "--:--"}
              <span className="ml-1 text-xs font-bold text-muted-foreground">{hasValue ? meridiem : ""}</span>
            </p>
          </div>
          <div className="flex rounded-lg border border-border overflow-hidden">
            {MERIDIEMS.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => emit(hour12, minute, m)}
                className={cn(
                  "px-2.5 py-1 text-[11px] font-bold transition-colors",
                  hasValue && meridiem === m
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted"
                )}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        {/* Hour + minute columns */}
        <div className="grid grid-cols-2 gap-2 p-3">
          <div>
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Hour</p>
            <div className="grid grid-cols-3 gap-1 max-h-40 overflow-y-auto pr-0.5">
              {HOURS.map((h) => (
                <button key={h} type="button" onClick={() => emit(h, minute, meridiem)} className={chip(hasValue && hour12 === h)}>
                  {pad(h)}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Minute</p>
            <div className="grid grid-cols-3 gap-1 max-h-40 overflow-y-auto pr-0.5">
              {MINUTES.map((m) => (
                <button key={m} type="button" onClick={() => emit(hour12, m, meridiem)} className={chip(hasValue && minute === m)}>
                  {pad(m)}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-border px-2 py-1.5">
          <button
            type="button"
            onClick={() => onChange("")}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X size={11} /> Clear
          </button>
          <button
            type="button"
            onClick={() => {
              const now = new Date()
              emit(now.getHours() % 12 || 12, now.getMinutes(), now.getHours() >= 12 ? "PM" : "AM")
            }}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-primary hover:bg-primary/10"
          >
            <Clock size={11} /> Now
          </button>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
