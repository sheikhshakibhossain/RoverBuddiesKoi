import { useSyncExternalStore } from "react"

export type ToastKind = "success" | "error"
export interface ToastItem {
  id: number
  kind: ToastKind
  message: string
}

let items: ToastItem[] = []
let nextId = 1
const listeners = new Set<() => void>()

function emit() {
  listeners.forEach(fn => fn())
}

export function dismissToast(id: number) {
  items = items.filter(t => t.id !== id)
  emit()
}

function push(kind: ToastKind, message: string) {
  const id = nextId++
  items = [...items, { id, kind, message }]
  emit()
  setTimeout(() => dismissToast(id), 3000)
}

export const toast = {
  success: (message: string) => push("success", message),
  error: (message: string) => push("error", message),
}

export function useToasts(): ToastItem[] {
  return useSyncExternalStore(
    fn => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    () => items
  )
}
