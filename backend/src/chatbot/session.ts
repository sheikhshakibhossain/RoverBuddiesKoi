// In-memory conversational slot filling, keyed by user.id (sessionId = user.id).
// When a required slot is missing, the router stores the pending intent here
// and asks one short clarifying question; the next message fills the slot.
// In-memory by design: restarts simply drop pending questions, which is safe
// because the assistant is read-only.

import { SESSION_TTL_MS } from "./config.js"

export interface PendingSlots {
  intent: string
  // Partially filled slots from the previous message
  slots: Record<string, unknown>
  expiresAt: number
}

const store = new Map<string, PendingSlots>()

export function getPending(sessionId: string): PendingSlots | null {
  const p = store.get(sessionId)
  if (!p) return null
  if (Date.now() > p.expiresAt) {
    store.delete(sessionId)
    return null
  }
  return p
}

export function setPending(sessionId: string, intent: string, slots: Record<string, unknown>): void {
  store.set(sessionId, { intent, slots, expiresAt: Date.now() + SESSION_TTL_MS })
}

export function clearPending(sessionId: string): void {
  store.delete(sessionId)
}
