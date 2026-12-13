// Bangladeshi WhatsApp numbers: the country code +88 is fixed in the UI and the
// rest is an 11-digit local number starting with 01 (e.g. 01712345678).

export const WHATSAPP_PREFIX = "+88"
export const WHATSAPP_PLACEHOLDER = "01712345678"

// Keeps only the local 11-digit part. Accepts inputs like "+8801712345678",
// "8801712345678", "01712345678" or "1712345678".
export function normalizeWhatsappDigits(input: string): string {
  let digits = String(input || "").replace(/\D/g, "")
  if (digits.startsWith("880")) digits = "0" + digits.slice(3)
  else if (digits.length === 10 && digits.startsWith("1")) digits = "0" + digits
  return digits.slice(0, 11)
}

export function isValidWhatsapp(input: string): boolean {
  const digits = normalizeWhatsappDigits(input)
  return digits.length === 11 && digits.startsWith("01")
}

// Full international number stored in the database / used by wa.me links.
export function toInternationalWhatsapp(input: string): string {
  const digits = normalizeWhatsappDigits(input)
  if (!digits) return ""
  return digits.startsWith("0") ? `880${digits.slice(1)}` : digits
}

// wa.me link target (no "+", no spaces).
export function whatsappLink(input: string): string {
  return `https://wa.me/${toInternationalWhatsapp(input)}`
}

export function formatWhatsapp(input: string): string {
  const digits = normalizeWhatsappDigits(input)
  return digits ? `${WHATSAPP_PREFIX} ${digits}` : ""
}
