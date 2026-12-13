import { useMemo, useState } from "react"
import { ChevronDown, Lock, Search, X } from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"

export interface MultiSelectOption {
  id: string
  name: string
  /** Small secondary line under the name (team, role, etc.) */
  meta?: string
}

/**
 * Dropdown multi-select used for task assignments.
 *
 * It portals like a normal Radix menu, so it is not clipped by the dialog's
 * scroll container, and it keeps the menu open while toggling options.
 */
export function MultiSelect({
  options,
  selectedIds,
  onToggle,
  onClear,
  disabled = false,
  lockedIds = [],
  placeholder = "Select…",
  searchPlaceholder = "Search…",
  emptyText = "Nothing available.",
  noResultsText = "No matches.",
}: {
  options: MultiSelectOption[]
  selectedIds: string[]
  onToggle: (id: string) => void
  onClear?: () => void
  disabled?: boolean
  /** Options that are shown as selected but cannot be removed. */
  lockedIds?: string[]
  placeholder?: string
  searchPlaceholder?: string
  emptyText?: string
  noResultsText?: string
}) {
  const [query, setQuery] = useState("")
  const locked = useMemo(() => new Set(lockedIds), [lockedIds])
  const selected = useMemo(
    () =>
      selectedIds
        .map((id) => options.find((o) => o.id === id))
        .filter((o): o is MultiSelectOption => !!o),
    [options, selectedIds],
  )
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return options
    return options.filter(
      (o) => o.name.toLowerCase().includes(q) || (o.meta ?? "").toLowerCase().includes(q),
    )
  }, [options, query])

  return (
    <DropdownMenu onOpenChange={(open) => { if (!open) setQuery("") }}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          className={cn(
            "flex min-h-9 w-full items-center justify-between gap-2 rounded-md border border-border bg-card px-2 py-1 text-left text-xs shadow-sm transition-colors",
            "hover:border-primary/40 focus:outline-none focus:ring-1 focus:ring-ring",
            disabled && "cursor-not-allowed opacity-60",
          )}
        >
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
            {selected.length === 0 ? (
              <span className="truncate text-muted-foreground">{placeholder}</span>
            ) : (
              <>
                {selected.slice(0, 2).map((o) => (
                  <span
                    key={o.id}
                    className="inline-flex max-w-[60%] items-center gap-1 rounded border border-primary/30 bg-primary/15 px-1.5 py-0.5 text-[10px] font-medium text-primary"
                  >
                    <span className="truncate">{o.name}</span>
                    {locked.has(o.id) && <Lock className="h-2.5 w-2.5 shrink-0" />}
                  </span>
                ))}
                {selected.length > 2 && (
                  <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                    +{selected.length - 2} more
                  </span>
                )}
              </>
            )}
          </span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="start"
        sideOffset={4}
        className="z-[60] w-[var(--radix-dropdown-menu-trigger-width)] min-w-[200px] p-0"
      >
        <div className="border-b border-border p-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-muted-foreground" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                // Keep the menu's typeahead from swallowing keystrokes while typing.
                if (e.key.length === 1 || e.key === " ") e.stopPropagation()
              }}
              placeholder={searchPlaceholder}
              className="h-7 w-full rounded border border-border bg-background pl-7 pr-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
            />
          </div>
        </div>

        <div className="max-h-56 overflow-y-auto p-1">
          {filtered.length === 0 ? (
            <p className="px-2 py-3 text-center text-[11px] text-muted-foreground">
              {options.length === 0 ? emptyText : noResultsText}
            </p>
          ) : (
            filtered.map((o) => {
              const isSelected = selectedIds.includes(o.id)
              const isLocked = disabled || locked.has(o.id)
              return (
                <DropdownMenuCheckboxItem
                  key={o.id}
                  checked={isSelected}
                  disabled={isLocked}
                  onSelect={(e) => {
                    e.preventDefault()
                    if (!isLocked) onToggle(o.id)
                  }}
                  className={cn("py-1.5 pl-7 pr-2 text-xs", isSelected && "text-primary")}
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate">{o.name}</span>
                    {o.meta && (
                      <span className="truncate text-[10px] font-normal text-muted-foreground">
                        {o.meta}
                      </span>
                    )}
                  </span>
                  {locked.has(o.id) && (
                    <Lock className="ml-auto h-3 w-3 shrink-0 text-muted-foreground" />
                  )}
                </DropdownMenuCheckboxItem>
              )
            })
          )}
        </div>

        {onClear && selected.length > 0 && !disabled && (
          <div className="border-t border-border p-1">
            <button
              type="button"
              onClick={onClear}
              className="flex w-full items-center gap-1.5 rounded-sm px-2 py-1.5 text-left text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <X className="h-3 w-3" /> Clear selection
            </button>
          </div>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
