// Chatbot configuration — working window, timezone and tunables.
// All times are minutes from midnight in the app timezone unless noted.

function parseHHmm(value: string | undefined, fallback: number): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec((value || "").trim())
  if (!m) return fallback
  const h = Number(m[1])
  const min = Number(m[2])
  if (h > 23 || min > 59) return fallback
  return h * 60 + min
}

export const CHATBOT_TZ = process.env.CHATBOT_TZ || "Asia/Dhaka"

export const WORK_START_MIN = parseHHmm(process.env.CHATBOT_WORK_START, 8 * 60)
export const WORK_END_MIN = parseHHmm(process.env.CHATBOT_WORK_END, 22 * 60)

export const ENTITY_REFRESH_MS = Number(process.env.CHATBOT_ENTITY_REFRESH_MS || 5 * 60 * 1000)
export const SESSION_TTL_MS = Number(process.env.CHATBOT_SESSION_TTL_MS || 5 * 60 * 1000)
export const CONFIDENCE_THRESHOLD = Number(process.env.CHATBOT_CONFIDENCE_THRESHOLD || 0.6)
export const DEFAULT_MIN_SLOT_MINUTES = Number(process.env.CHATBOT_MIN_SLOT_MINUTES || 60)
export const MAX_NAMES_IN_REPLY = 15
