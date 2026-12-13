import React, { useState, useEffect, useRef } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  Building2, Loader2, UploadCloud, CheckCircle2, ArrowLeft,
  Shield, Users, Layers, User, Eye, EyeOff, Clock,
  Mail, Lock, ArrowRight, Check, GraduationCap, Hash,
  CalendarDays, FileSpreadsheet, ChevronLeft, ChevronRight,
  Upload, Sparkles, ShieldCheck, X, FileCheck, Info,
} from "lucide-react"
import type { AppUser, UserRole } from "@/lib/user-context"
import { roleLabel, normalizeRole } from "@/lib/user-context"
import { authApi, routinesApi, teamsApi } from "@/lib/api"
import { AUTH_CALLBACK_PATH } from "@/pages/auth/AuthCallbackPage"
import { cn } from "@/lib/utils"
import { WhatsAppField } from "@/components/common/WhatsAppField"
import { isValidWhatsapp } from "@/lib/whatsapp"
import {
  neonSendVerificationOtp,
  neonSignIn,
  neonSignInWithGoogle,
  neonSignOut,
  neonSignOutOnUnload,
  neonRequestPasswordReset,
  neonSignUp,
  neonVerifyEmailOtp,
  getNeonAccessToken,
  exchangeSessionVerifier,
  getNeonSessionUser,
  getSessionVerifier,
  isSignedOut,
} from "@/lib/neon-auth"

// ─── Time Formatters (Dhaka BST) ──────────────────────────────────────────────

function formatDhakaTime24(date: Date = new Date()): string {
  try {
    return date.toLocaleTimeString("en-US", {
      timeZone: "Asia/Dhaka",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
  } catch {
    return date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit" })
  }
}

function formatDhakaTime12(date: Date = new Date()): string {
  try {
    return date.toLocaleTimeString("en-US", {
      timeZone: "Asia/Dhaka",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    })
  } catch {
    return date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true })
  }
}

function formatDhakaTime(date: Date = new Date()): string {
  return `${formatDhakaTime24(date)} (${formatDhakaTime12(date)})`
}

// ─── Trimester Batch Generator (Current Year to Last 6 Years) ────────────────

export interface BatchOption {
  value: string      // e.g. "261", "262", "263", "241", "242", "243"
  label: string      // e.g. "263 · Fall 2026 (Trimester 3)"
  year: number
  trimester: number
  termName: string
}

export function generateTrimesterBatches(): BatchOption[] {
  const currentYear = new Date().getFullYear() // e.g. 2026
  const minYear = currentYear - 6              // e.g. 2020 (7 years total, current to last 6 years)
  const batches: BatchOption[] = []

  for (let year = currentYear; year >= minYear; year -= 1) {
    const yy = String(year).slice(-2)
    // 3 batches per year (Trimester 3 = Fall, Trimester 2 = Summer, Trimester 1 = Spring)
    for (let trimester = 3; trimester >= 1; trimester -= 1) {
      const code = `${yy}${trimester}`
      const termName = trimester === 1 ? "Spring" : trimester === 2 ? "Summer" : "Fall"
      batches.push({
        value: code,
        label: `${code} · ${termName} ${year}`,
        year,
        trimester,
        termName,
      })
    }
  }

  return batches
}

// ─── Theme Colors ─────────────────────────────────────────────────────────────

const BG_PAGE   = "oklch(0.07 0.003 285)"
const BG_CARD   = "oklch(0.115 0.004 285)"
const BG_INPUT  = "oklch(0.09 0.003 285)"
const BORDER    = "oklch(0.22 0.005 285)"
const BORDER_HI = "oklch(0.30 0.005 285)"
const BG_FOOT   = "oklch(0.09 0.003 285)"
const CARD_SHADOW = "0 28px 70px oklch(0 0 0 / 0.6), 0 0 0 1px oklch(0.28 0.005 285 / 0.35)"

// ─── User Mapper ──────────────────────────────────────────────────────────────

function toAppUser(user: any): AppUser {
  return {
    id: user.id,
    name: user.name || "",
    email: user.email || "",
    initials: user.initials || "",
    role: normalizeRole(user.role || "MEMBER"),
    team: user.team || "",
    subteam: user.subteam || "",
    batch: user.batch || "",
    whatsapp: user.whatsapp || "",
    approvalStatus: user.approvalStatus || "APPROVED",
    universityEmail: user.universityEmail || "",
    universityId: user.universityId || "",
    dateOfBirth: user.dateOfBirth ? String(user.dateOfBirth).slice(0, 10) : "",
    emailVerified: Boolean(user.emailVerified),
    onboardingCompleted: Boolean(user.onboardingCompleted),
  }
}

// ─── Elevated SaaS Form Components ────────────────────────────────────────────

function InputField({
  id,
  label,
  type = "text",
  placeholder,
  value,
  onChange,
  required = false,
  icon: Icon,
  helperText,
}: {
  id: string
  label: string
  type?: string
  placeholder?: string
  value: string
  onChange: (v: string) => void
  required?: boolean
  icon?: React.ComponentType<{ size?: number; className?: string }>
  helperText?: string
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <label className="text-xs font-semibold text-foreground flex items-center gap-1.5" htmlFor={id}>
          {Icon && <Icon size={13} className="text-muted-foreground shrink-0" />}
          <span className="truncate">{label}</span>
          {required && <span className="text-destructive">*</span>}
        </label>
      </div>
      <div className="relative">
        <Input
          id={id}
          type={type}
          placeholder={placeholder}
          value={value}
          onChange={e => onChange(e.target.value)}
          className="h-10 text-xs sm:text-sm bg-muted/40 border-border focus:border-primary transition-colors"
          style={{ background: BG_INPUT, borderColor: BORDER }}
        />
      </div>
      {helperText && <p className="text-[10px] text-muted-foreground truncate leading-none mt-0.5">{helperText}</p>}
    </div>
  )
}

function PasswordInput({
  id,
  label = "Password",
  value,
  onChange,
  placeholder = "Enter your password",
  rightAction,
}: {
  id: string
  label?: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  rightAction?: React.ReactNode
}) {
  const [show, setShow] = useState(false)
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <label className="text-xs font-semibold text-foreground flex items-center gap-1.5" htmlFor={id}>
          <Lock size={13} className="text-muted-foreground shrink-0" />
          <span>{label}</span>
        </label>
        {rightAction}
      </div>
      <div className="relative">
        <Input
          id={id}
          type={show ? "text" : "password"}
          value={value}
          onChange={e => onChange(e.target.value)}
          placeholder={placeholder}
          className="h-10 text-xs sm:text-sm pr-9"
          style={{ background: BG_INPUT, borderColor: BORDER }}
        />
        <button
          type="button"
          tabIndex={-1}
          onClick={() => setShow(s => !s)}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground/70 hover:text-foreground transition-colors"
          aria-label={show ? "Hide password" : "Show password"}
        >
          {show ? <EyeOff size={14} /> : <Eye size={14} />}
        </button>
      </div>
    </div>
  )
}

// ─── Date of Birth Field (typed dd/mm/yyyy + calendar picker) ────────────────

function isoToDisplayDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  return match ? `${match[3]}/${match[2]}/${match[1]}` : ""
}

function displayDateToIso(display: string): string {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(display)
  if (!match) return ""
  const [, dd, mm, yyyy] = match
  const day = Number(dd), month = Number(mm), year = Number(yyyy)
  const date = new Date(Date.UTC(year, month - 1, day))
  const valid = date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  const today = new Date()
  if (!valid || year < 1900 || date > new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()))) return ""
  return `${yyyy}-${mm}-${dd}`
}

export function DateOfBirthField({
  id,
  label,
  value,
  onChange,
  required = false,
}: {
  id: string
  label: string
  value: string
  onChange: (iso: string) => void
  required?: boolean
}) {
  const [text, setText] = useState(isoToDisplayDate(value))
  const pickerRef = useRef<HTMLInputElement>(null)

  // Keep the typed text in sync when the value changes from outside (e.g. the picker)
  useEffect(() => {
    if (displayDateToIso(text) !== value) setText(isoToDisplayDate(value))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])

  const handleTyped = (raw: string) => {
    const digits = raw.replace(/\D/g, "").slice(0, 8)
    const formatted = digits.length > 4
      ? `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`
      : digits.length > 2
        ? `${digits.slice(0, 2)}/${digits.slice(2)}`
        : digits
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
    <div className="space-y-1.5">
      <label className="text-xs font-semibold text-foreground flex items-center gap-1.5" htmlFor={id}>
        <CalendarDays size={13} className="text-muted-foreground shrink-0" />
        <span className="truncate">{label}</span>
        {required && <span className="text-destructive">*</span>}
      </label>
      <div className="relative">
        <Input
          id={id}
          inputMode="numeric"
          placeholder="dd/mm/yyyy"
          maxLength={10}
          value={text}
          onChange={e => handleTyped(e.target.value)}
          className="h-10 pr-10 text-xs sm:text-sm bg-muted/40 border-border focus:border-primary transition-colors font-mono"
        />
        <button
          type="button"
          onClick={openPicker}
          aria-label="Open calendar"
          className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
        >
          <CalendarDays size={15} />
        </button>
        <input
          ref={pickerRef}
          type="date"
          tabIndex={-1}
          aria-hidden="true"
          value={value}
          min="1900-01-01"
          max={new Date().toISOString().slice(0, 10)}
          onChange={e => onChange(e.target.value)}
          className="absolute right-0 bottom-0 w-0 h-0 opacity-0 pointer-events-none"
        />
      </div>
    </div>
  )
}

function SelectField({
  id,
  label,
  value,
  onChange,
  options,
  placeholder = "Select an option",
  icon: Icon,
  required = false,
}: {
  id: string
  label: string
  required?: boolean
  value: string
  onChange: (v: string) => void
  options: { value: string; label: string }[]
  placeholder?: string
  icon?: React.ComponentType<{ size?: number; className?: string }>
}) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs font-semibold text-foreground flex items-center gap-1.5" htmlFor={id}>
        {Icon && <Icon size={13} className="text-muted-foreground shrink-0" />}
        <span className="truncate">{label}</span>
      </label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger
          id={id}
          className="h-10 text-xs sm:text-sm"
          style={{ background: BG_INPUT, borderColor: BORDER }}
        >
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent className="max-h-56">
          {options.map(o => (
            <SelectItem key={o.value} value={o.value} className="text-xs sm:text-sm">
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

// ─── Google SVG Icon ─────────────────────────────────────────────────────────

function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1Z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z" />
      <path fill="#FBBC05" d="M5.84 14.1A6.6 6.6 0 0 1 5.5 12c0-.73.12-1.44.34-2.1V7.06H2.18A11 11 0 0 0 1 12c0 1.77.42 3.45 1.18 4.94l3.66-2.84Z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.06l3.66 2.84C6.71 7.3 9.14 5.38 12 5.38Z" />
    </svg>
  )
}

// ─── PC Left Side Showcase (Vector Design of CHAIR) ──────────────────────────

/**
 * High-fidelity Vector Illustration of an Ergonomic Lab / Office Chair.
 * NOTE: You can replace the SVG below with an <img src="/chair.png" /> at any time.
 */
function ChairVectorIllustration() {
  return (
    <div className="relative w-full max-w-[280px] xl:max-w-[340px] mx-auto select-none my-auto">
      {/* Ambient halo glow */}
      <div className="absolute inset-0 -m-8 rounded-full bg-primary/15 blur-2xl pointer-events-none" />
      
      {/* =========================================================================
          CHAIR VECTOR DESIGN & IMAGE CONTAINER
          Place custom <img src="..." /> here or keep this sleek vector chair.
          ========================================================================= */}
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 820" width="100%" role="img"
    aria-label="Wheeled rover, tracked rover and aerial drone">
    <defs>
        <radialGradient id="bg">
            <stop stop-color="#25313c" />
            <stop offset="1" stop-color="#101116" />
        </radialGradient>
        <linearGradient id="glass" x2="80%" y2="100%">
            <stop stop-color="#8396b4" stop-opacity=".65" />
            <stop offset=".38" stop-color="#34445e" />
            <stop offset="1" stop-color="#0a1020" />
        </linearGradient>
        <linearGradient id="blue" x2="65%" y2="100%">
            <stop stop-color="#18a4e8" />
            <stop offset=".55" stop-color="#075389" />
            <stop offset="1" stop-color="#101428" />
        </linearGradient>
        <linearGradient id="metal" x2="20%" y2="100%">
            <stop stop-color="#aebed2" />
            <stop offset=".35" stop-color="#52647c" />
            <stop offset="1" stop-color="#151b2d" />
        </linearGradient>
        <linearGradient id="rubber" x2="0%" y2="100%">
            <stop stop-color="#49536a" />
            <stop offset=".5" stop-color="#1d2536" />
            <stop offset="1" stop-color="#090d16" />
        </linearGradient>
        <pattern id="grid" width="12" height="12" patternUnits="userSpaceOnUse">
            <path d="M12 0H0V12" fill="none" stroke="#53b6ef" stroke-opacity=".12" stroke-width=".6" />
        </pattern>
        <filter id="glow" x="-100%" y="-100%" width="300%" height="300%">
            <feGaussianBlur stdDeviation="5" result="b" />
            <feMerge>
                <feMergeNode in="b" />
                <feMergeNode in="SourceGraphic" />
            </feMerge>
        </filter>
        <filter id="shadow" x="-50%" y="-100%" width="200%" height="300%">
            <feGaussianBlur stdDeviation="15" />
        </filter>
        <g id="joint">
            <circle r="23" fill="url(#glass)" stroke="#6d91b1" />
            <circle r="14" fill="#111b2b" stroke="#299ad2" />
            <circle r="6" fill="#2da9e7" />
            <circle cx="-2" cy="-2" r="2" fill="#d9f5ff" />
        </g>
        <g id="wheel">
            <rect x="-53" y="-65" width="106" height="130" rx="48" fill="url(#rubber)" stroke="#52617a" />
            <ellipse cx="-18" rx="43" ry="63" fill="#111827" stroke="#50728d" stroke-width="2" />
            <ellipse cx="-18" rx="34" ry="51" fill="#1b2b41" stroke="#24618a" />
            <path d="M-18 0L16.0 0.0" stroke="#657d98" stroke-width="5" />
            <path d="M-18 0L9.5 30.0" stroke="#657d98" stroke-width="5" />
            <path d="M-18 0L-7.5 48.5" stroke="#657d98" stroke-width="5" />
            <path d="M-18 0L-28.5 48.5" stroke="#657d98" stroke-width="5" />
            <path d="M-18 0L-45.5 30.0" stroke="#657d98" stroke-width="5" />
            <path d="M-18 0L-52.0 0.0" stroke="#657d98" stroke-width="5" />
            <path d="M-18 0L-45.5 -30.0" stroke="#657d98" stroke-width="5" />
            <path d="M-18 0L-28.5 -48.5" stroke="#657d98" stroke-width="5" />
            <path d="M-18 0L-7.5 -48.5" stroke="#657d98" stroke-width="5" />
            <path d="M-18 0L9.5 -30.0" stroke="#657d98" stroke-width="5" />
            <ellipse cx="-18" rx="12" ry="17" fill="url(#metal)" stroke="#8bb3d5" />
            <ellipse cx="-18" rx="5" ry="8" fill="#29b6ef" />
        </g>
        <g id="track">
            <rect width="315" height="105" rx="52" fill="url(#rubber)" stroke="#667d96" stroke-width="2" />
            <rect x="15" y="20" width="285" height="65" rx="32" fill="#111927" stroke="#344d67" />
            <circle cx="48" cy="52" r="28" fill="url(#metal)" stroke="#617c9a" />
            <circle cx="48" cy="52" r="15.400000000000002" fill="#162239" stroke="#2998c6" />
            <circle cx="48" cy="52" r="5" fill="#54c9f8" />
            <circle cx="105" cy="52" r="21" fill="url(#metal)" stroke="#617c9a" />
            <circle cx="105" cy="52" r="11.55" fill="#162239" stroke="#2998c6" />
            <circle cx="105" cy="52" r="5" fill="#54c9f8" />
            <circle cx="157" cy="52" r="21" fill="url(#metal)" stroke="#617c9a" />
            <circle cx="157" cy="52" r="11.55" fill="#162239" stroke="#2998c6" />
            <circle cx="157" cy="52" r="5" fill="#54c9f8" />
            <circle cx="209" cy="52" r="21" fill="url(#metal)" stroke="#617c9a" />
            <circle cx="209" cy="52" r="11.55" fill="#162239" stroke="#2998c6" />
            <circle cx="209" cy="52" r="5" fill="#54c9f8" />
            <circle cx="267" cy="52" r="28" fill="url(#metal)" stroke="#617c9a" />
            <circle cx="267" cy="52" r="15.400000000000002" fill="#162239" stroke="#2998c6" />
            <circle cx="267" cy="52" r="5" fill="#54c9f8" />
        </g>
    </defs>
    <rect x="2" y="2" width="1196" height="816" rx="28" fill="none" stroke="#7fbef2" stroke-opacity=".18"
        stroke-width="2" />

    <circle cx="350" cy="270" r="240" fill="#277cbe" opacity=".022" />
    <circle cx="850" cy="490" r="245" fill="#277cbe" opacity=".028" />
    <path d="M40 150V65Q40 40 65 40H160 M1040 780h95q25 0 25-25v-85" fill="none" stroke="#4f7996"
        opacity=".68" />
    <g transform="translate(60 112) scale(.94)">
        <ellipse cx="300" cy="365" rx="285" ry="35" fill="#000" opacity=".8" filter="url(#shadow)" />
        <ellipse cx="300" cy="362" rx="280" ry="32" fill="#167ab6" fill-opacity=".06" stroke="#247eae"
            stroke-opacity=".65" />
        
        <use href="#wheel" transform="translate(218 291) scale(.83)" />
        <use href="#wheel" transform="translate(524 281) scale(.83)" />
        <path d="M90 244L202 205 508 213 435 270Z" fill="url(#metal)" stroke="#7897b5" />
        <path d="M90 244L435 270 435 307 90 281Z" fill="url(#glass)" stroke="#50799b" />
        <path d="M435 270L508 213V250L435 307Z" fill="#17253a" stroke="#547c99" />
        <path d="M133 196L201 166 427 183 470 216 399 249 133 230Z" fill="url(#metal)" stroke="#8da4bb" />
        <path d="M133 196L399 215V249L133 230Z" fill="url(#blue)" stroke="#399bd2" />
        <path d="M133 196L399 215V249L133 230Z" fill="url(#grid)" />
        <path d="M399 215L470 183V216L399 249Z" fill="url(#glass)" stroke="#6185a5" />
        <text x="276" y="231" fill="#b8d8ee" font-size="15" font-family="Arial" letter-spacing="3">AURION</text>
        <path d="M151 211l27 2v15l-27-2z" fill="#176766" />
        <ellipse cx="164" cy="219" rx="5" ry="6" fill="#e05c65" />
        <path d="M116 256L75 278M408 275L425 302" stroke="#71849d" stroke-width="17" stroke-linecap="round" />
        <use href="#wheel" transform="translate(91 310)" />
        <use href="#wheel" transform="translate(408 333)" />
        <path d="M186 172V20M366 182V5" stroke="#7994ae" stroke-width="6" stroke-linecap="round" />
        <path d="M186 172V20M366 182V5" stroke="#b4dbef" stroke-width="1.5" />
        <g fill="#38bff7" filter="url(#glow)">
            <circle cx="186" cy="20" r="4" />
            <circle cx="366" cy="5" r="4" />
        </g>
        <ellipse cx="293" cy="183" rx="31" ry="12" fill="url(#metal)" />
        <rect x="262" y="157" width="62" height="26" rx="9" fill="url(#glass)" />
        <path d="M293 161L224 103 360 75" fill="none" stroke="#0b1220" stroke-width="36" stroke-linejoin="round"
            stroke-linecap="round" />
        <path d="M293 161L224 103 360 75" fill="none" stroke="url(#metal)" stroke-width="26"
            stroke-linejoin="round" stroke-linecap="round" />
        <use href="#joint" x="224" y="103" />
        <use href="#joint" x="360" y="75" />
        <path d="M371 87l18 30" stroke="url(#metal)" stroke-width="18" stroke-linecap="round" />
        <path d="M350 129l64-17 10 26-13 5-6-14-43 11 4 14-13 4z" fill="url(#metal)" stroke="#a0b8d0" />
        <path d="M209 105Q186 148 250 151" fill="none" stroke="#2c97c0" stroke-width="2" />
    </g>
    <g transform="translate(610 421) scale(.99)">
        <ellipse cx="265" cy="330" rx="250" ry="32" fill="#000" opacity=".8" filter="url(#shadow)" />
        <ellipse cx="265" cy="328" rx="250" ry="30" fill="#167ab6" fill-opacity=".06" stroke="#247eae"
            stroke-opacity=".65" />
        <use href="#track" transform="translate(155 179) scale(.94)" />
        <path d="M52 205L163 148 453 164 352 223Z" fill="url(#metal)" stroke="#9ab0c5" />
        <path d="M52 205L352 223V278L52 260Z" fill="url(#blue)" stroke="#3597c8" />
        <path d="M52 205L352 223V278L52 260Z" fill="url(#grid)" />
        <path d="M352 223L453 164V218L352 278Z" fill="url(#glass)" stroke="#668da7" />
        <rect x="69" y="218" width="65" height="21" rx="7" fill="#101d31" stroke="#5aa7d0" />
        <rect x="78" y="224" width="47" height="9" rx="4" fill="#2cbaf1" filter="url(#glow)" />
        <use href="#track" transform="translate(38 240) rotate(3)" />
        <path d="M151 177v-26h61v26" fill="url(#glass)" stroke="#617c9a" />
        <ellipse cx="181" cy="151" rx="31" ry="12" fill="url(#metal)" />
        <path d="M181 151L291 120 219 35" fill="none" stroke="#0c1220" stroke-width="40" stroke-linecap="round"
            stroke-linejoin="round" />
        <path d="M181 151L291 120 219 35" fill="none" stroke="url(#metal)" stroke-width="29"
            stroke-linecap="round" stroke-linejoin="round" />
        <use href="#joint" x="181" y="151" />
        <use href="#joint" x="291" y="120" />
        <use href="#joint" x="219" y="35" />
        <path d="M201 43l-22 29 10 24 13-6-6-15 17-19" fill="url(#metal)" stroke="#9fb2c9" />
        <path d="M227 55Q257 103 282 104" fill="none" stroke="#258cb7" stroke-width="2" />
        <path d="M345 169V65" stroke="#88a8c0" stroke-width="4" stroke-linecap="round" />
        <circle cx="345" cy="65" r="3.5" fill="#38bff7" filter="url(#glow)" />
        <path d="M360 169V67" stroke="#88a8c0" stroke-width="4" stroke-linecap="round" />
        <circle cx="360" cy="67" r="3.5" fill="#38bff7" filter="url(#glow)" />
        <path d="M375 169V69" stroke="#88a8c0" stroke-width="4" stroke-linecap="round" />
        <circle cx="375" cy="69" r="3.5" fill="#38bff7" filter="url(#glow)" />
        <path d="M390 169V71" stroke="#88a8c0" stroke-width="4" stroke-linecap="round" />
        <circle cx="390" cy="71" r="3.5" fill="#38bff7" filter="url(#glow)" />
    </g>
    <g transform="translate(690 87)">
        <ellipse cx="220" cy="180" rx="210" ry="145" fill="#1689c6" opacity=".022" />
        <path d="M22 170V62Q22 35 49 35H110 M410 240v25h-65" fill="none" stroke="#36627f"
            stroke-opacity=".72" />
        
        <g stroke-linecap="round" stroke-linejoin="round">
            <path d="M205 123L113 83M236 123L328 83" stroke="#080e18" stroke-width="19" />
            <path d="M205 119L113 79M236 119L328 79" stroke="url(#metal)" stroke-width="12" />
            <path d="M198 135L37 115M242 135L403 115" stroke="#080e18" stroke-width="19" />
            <path d="M198 131L37 111M242 131L403 111" stroke="url(#metal)" stroke-width="12" />
        </g>
        <g transform="translate(113 79)">
            <ellipse cy="-16" rx="51" ry="6" fill="#45baff" opacity=".10" stroke="#75caff"
                stroke-opacity=".45" />
            <path d="M-47 -16Q-21 -22 0 -16Q25 -10 47 -16" fill="none" stroke="#a1b9d0" stroke-width="2"
                stroke-linecap="round" />
            <rect x="-12" y="-12" width="24" height="25" rx="5" fill="url(#rubber)" stroke="#66849f" />
            <ellipse cy="-12" rx="12" ry="5" fill="url(#metal)" stroke="#91adc5" />
            <path d="M-9 6H9" stroke="#29b7ee" stroke-width="2" />
            <circle cy="-16" r="3" fill="#b6eaff" />
        </g>
        <g transform="translate(328 79)">
            <ellipse cy="-16" rx="51" ry="6" fill="#45baff" opacity=".10" stroke="#75caff"
                stroke-opacity=".45" />
            <path d="M-47 -16Q-21 -22 0 -16Q25 -10 47 -16" fill="none" stroke="#a1b9d0" stroke-width="2"
                stroke-linecap="round" />
            <rect x="-12" y="-12" width="24" height="25" rx="5" fill="url(#rubber)" stroke="#66849f" />
            <ellipse cy="-12" rx="12" ry="5" fill="url(#metal)" stroke="#91adc5" />
            <path d="M-9 6H9" stroke="#29b7ee" stroke-width="2" />
            <circle cy="-16" r="3" fill="#b6eaff" />
        </g>
        <g transform="translate(37 111)">
            <ellipse cy="-16" rx="51" ry="6" fill="#45baff" opacity=".10" stroke="#75caff"
                stroke-opacity=".45" />
            <path d="M-47 -16Q-21 -22 0 -16Q25 -10 47 -16" fill="none" stroke="#a1b9d0" stroke-width="2"
                stroke-linecap="round" />
            <rect x="-12" y="-12" width="24" height="25" rx="5" fill="url(#rubber)" stroke="#66849f" />
            <ellipse cy="-12" rx="12" ry="5" fill="url(#metal)" stroke="#91adc5" />
            <path d="M-9 6H9" stroke="#29b7ee" stroke-width="2" />
            <circle cy="-16" r="3" fill="#b6eaff" />
        </g>
        <g transform="translate(403 111)">
            <ellipse cy="-16" rx="51" ry="6" fill="#45baff" opacity=".10" stroke="#75caff"
                stroke-opacity=".45" />
            <path d="M-47 -16Q-21 -22 0 -16Q25 -10 47 -16" fill="none" stroke="#a1b9d0" stroke-width="2"
                stroke-linecap="round" />
            <rect x="-12" y="-12" width="24" height="25" rx="5" fill="url(#rubber)" stroke="#66849f" />
            <ellipse cy="-12" rx="12" ry="5" fill="url(#metal)" stroke="#91adc5" />
            <path d="M-9 6H9" stroke="#29b7ee" stroke-width="2" />
            <circle cy="-16" r="3" fill="#b6eaff" />
        </g>
        <path d="M166 119L189 103 254 103 278 119 258 151 185 151Z" fill="url(#metal)" stroke="#86a1bc" />
        <path d="M166 119L185 151 258 151 278 119 278 145 257 168 185 168 166 145Z" fill="url(#glass)"
            stroke="#5e809e" />
        <path d="M184 151H258V168H185Z" fill="url(#blue)" />
        <path d="M184 151H258V168H185Z" fill="url(#grid)" />
        <rect x="188" y="89" width="76" height="27" rx="3" fill="url(#metal)" stroke="#9ab4cd" />
        <path d="M188 89l11-7h65v7" fill="#8196b0" />
        <path d="M264 89l11-7v27l-11 7z" fill="#25394f" stroke="#6788a3" />
        <text x="200" y="107" fill="#c8e5f7" font-size="10" font-family="Arial" letter-spacing="2">UAV</text>
        <path d="M201 83V67M251 83l-7-34" stroke="#92b6d0" stroke-width="3" />
        <ellipse cx="201" cy="65" rx="9" ry="3" fill="url(#metal)" />
        <circle cx="244" cy="48" r="4" fill="#39c5ff" filter="url(#glow)" />
        
        <path d="M173 147l-25 5v19l25 5 15-12z" fill="url(#glass)" stroke="#668ba8" />
        <ellipse cx="152" cy="162" rx="9" ry="11" fill="#111c30" stroke="#3b9dcf" />
        <ellipse cx="152" cy="162" rx="4" ry="5" fill="#3bbcf1" />
        
        <g fill="none" stroke-linecap="round" stroke-linejoin="round">
            <path d="M190 166L159 244M248 166L279 244M211 168L196 260M232 168L254 260" stroke="#0b111c"
                stroke-width="9" />
            <path d="M190 166L159 244M248 166L279 244M211 168L196 260M232 168L254 260" stroke="url(#metal)"
                stroke-width="5" />
            <path d="M125 244H309M158 260H291" stroke="#0b111c" stroke-width="10" />
            <path d="M125 244H309M158 260H291" stroke="url(#metal)" stroke-width="6" />
            <path d="M130 242H304M163 258H286" stroke="#81a7c2" stroke-width="1.4" />
        </g>
        <rect x="206" y="155" width="29" height="5" rx="2.5" fill="#38c5ff" filter="url(#glow)" />
    </g>
    <g font-family="Inter, Arial, sans-serif">
        <text x="65" y="66" font-size="23" font-weight="700" fill="#e6effa" letter-spacing="1.5">ROBOTIC
            SYSTEMS</text><text x="65" y="87" font-size="11" fill="#83a4bd" letter-spacing="3">GROUND &amp;
            AERIAL PLATFORMS</text>
        <g transform="translate(65 515)">
            <rect width="245" height="55" rx="13" fill="#111824" fill-opacity=".92" stroke="#405d78" />
            <rect x="1" y="1" width="243" height="53" rx="12" fill="url(#glass)" opacity=".17" />
            <circle cx="23" cy="19" r="4" fill="#29b7ee" /><text x="39" y="23" fill="#e6effa" font-size="15"
                font-weight="bold">Wheeled rover</text><text x="39" y="40" fill="#95a5b9"
                font-size="12">Four-wheel platform</text>
        </g>
        <g transform="translate(880 365)">
            <rect width="245" height="55" rx="13" fill="#111824" fill-opacity=".92" stroke="#405d78" />
            <rect x="1" y="1" width="243" height="53" rx="12" fill="url(#glass)" opacity=".17" />
            <circle cx="23" cy="19" r="4" fill="#29b7ee" /><text x="39" y="23" fill="#e6effa" font-size="15"
                font-weight="bold">Aerial drone</text><text x="39" y="40" fill="#95a5b9"
                font-size="12">Quadrotor platform</text>
        </g>
        <g transform="translate(340 710)">
            <rect width="245" height="55" rx="13" fill="#111824" fill-opacity=".92" stroke="#405d78" />
            <rect x="1" y="1" width="243" height="53" rx="12" fill="url(#glass)" opacity=".17" />
            <circle cx="23" cy="19" r="4" fill="#29b7ee" /><text x="39" y="23" fill="#e6effa" font-size="15"
                font-weight="bold">Tracked rover</text><text x="39" y="40" fill="#95a5b9"
                font-size="12">Articulated manipulator</text>
        </g>
    </g>
</svg>

      {/* Floating SaaS Card 1: Routine Status */}
      <div className="absolute -right-2 top-10 z-20 rounded-lg border border-border/80 bg-card/90 backdrop-blur-md px-3 py-2 shadow-lg">
        <div className="flex items-center gap-2">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
          </span>
          <div>
            <p className="text-[11px] font-bold text-foreground">Routine Synced</p>
            <p className="text-[9px] text-muted-foreground font-mono">UCAM Timetable</p>
          </div>
        </div>
      </div>

      {/* Floating SaaS Card 2: AI Availability */}
      <div className="absolute -left-3 bottom-14 z-20 rounded-lg border border-border/80 bg-card/90 backdrop-blur-md px-3 py-2 shadow-lg">
        <div className="flex items-center gap-2">
          <Sparkles size={13} className="text-primary" />
          <div>
            <p className="text-[11px] font-bold text-foreground">98.4% Match</p>
            <p className="text-[9px] text-muted-foreground">Optimal meeting slot</p>
          </div>
        </div>
      </div>

      {/* Floating SaaS Card 3: Teams Online */}
      <div className="absolute right-2 bottom-3 z-20 rounded-lg border border-border/80 bg-card/90 backdrop-blur-md px-3 py-1.5 shadow-lg">
        <div className="flex items-center gap-2">
          <Users size={12} className="text-primary" />
          <span className="text-[10px] font-semibold text-foreground font-mono">UMRT · URRT · Lab</span>
        </div>
      </div>
    </div>
  )
}

function AuthShowcaseSide() {
  return (
    <aside
      className="relative hidden lg:flex w-[42%] xl:w-[46%] h-full flex-col justify-between overflow-visible border-r p-6 xl:p-8 select-none"
      style={{
        borderColor: BORDER,
        background: "radial-gradient(ellipse at 30% 20%, oklch(0.14 0.02 250 / 0.4) 0%, oklch(0.08 0.005 285) 60%, oklch(0.06 0.002 285) 100%)",
      }}
    >
      {/* Background ambient lighting */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute -top-20 -left-20 w-80 h-80 rounded-full blur-3xl opacity-20" style={{ background: "oklch(0.55 0.12 240)" }} />
        <div className="absolute bottom-6 right-0 w-72 h-72 rounded-full blur-3xl opacity-15" style={{ background: "oklch(0.60 0.15 285)" }} />
      </div>

      {/* Brand header */}
      <div className="relative z-10 flex items-center gap-3">
        <div
          className="w-10 h-10 rounded-[11px] flex items-center justify-center shrink-0 shadow-md"
          style={{ background: "oklch(0.98 0 0)" }}
        >
          <Building2 size={20} style={{ color: "oklch(0.12 0.005 285)" }} />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <span className="text-base font-bold tracking-tight text-foreground">RoverBuddies</span>
            <Badge variant="outline" className="text-[9px] uppercase tracking-wider py-0 px-1.5 border-primary/40 text-primary bg-primary/10">
              SaaS Lab OS
            </Badge>
          </div>
          <p className="text-[10px] text-muted-foreground font-mono tracking-wider">CAIR LAB · ROBOTICS DIVISION</p>
        </div>
      </div>

      {/* Center: detailed rover illustration */}
      <div className="relative z-10 flex flex-1 items-center justify-center py-4">
        <img
          src="/detailed-rover.svg"
          alt="Detailed Mars exploration rover illustration"
          className="max-h-full w-full max-w-[720px] object-contain"
        />
      </div>

      {/* Bottom SaaS narrative */}
      <div className="relative z-10 space-y-3">
        <div>
          <h2 className="text-xl xl:text-2xl font-extrabold tracking-tight text-foreground leading-snug">
            Reserve your seat.<br />
            Synchronize your routine.
          </h2>
          <p className="text-xs text-muted-foreground leading-relaxed mt-1">
            UCAM timetable parsing, trimester-based availability heatmaps, and smart lab coordination.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-lg border border-border/70 bg-white/[0.025] p-2.5">
            <FileSpreadsheet size={15} className="text-primary mb-1" />
            <p className="text-[11px] font-semibold text-foreground">UCAM Sync</p>
            <p className="text-[9px] text-muted-foreground">XLSX Routine</p>
          </div>
          <div className="rounded-lg border border-border/70 bg-white/[0.025] p-2.5">
            <CalendarDays size={15} className="text-primary mb-1" />
            <p className="text-[11px] font-semibold text-foreground">Trimesters</p>
            <p className="text-[9px] text-muted-foreground">2020 – 2026</p>
          </div>
          <div className="rounded-lg border border-border/70 bg-white/[0.025] p-2.5">
            <ShieldCheck size={15} className="text-primary mb-1" />
            <p className="text-[11px] font-semibold text-foreground">Lab Access</p>
            <p className="text-[9px] text-muted-foreground">Team Scoped</p>
          </div>
        </div>
      </div>
    </aside>
  )
}

// ─── Main AuthForms Component ─────────────────────────────────────────────────

export function AuthForms({
  initialTab = "login",
  onLogin,
  resumeUser = null,
}: {
  initialTab?: "login" | "register"
  onLogin: (user: AppUser) => void
  resumeUser?: any | null
}) {
  const [tab, setTab] = useState<"login" | "register">(initialTab)
  const [stage, setStage] = useState<"credentials" | "verify" | "onboarding">(resumeUser ? "onboarding" : "credentials")
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [infoMsg, setInfoMsg] = useState<string | null>(null)
  const [checkingSession, setCheckingSession] = useState(true)

  // Login form states
  const [lEmail, setLEmail] = useState("")
  const [lPassword, setLPassword] = useState("")

  // Registration form states (Important data only!)
  const [rName, setRName] = useState("")
  const [rEmail, setREmail] = useState("")
  const [rPassword, setRPassword] = useState("")

  // Verification flow states
  const [pendingEmail, setPendingEmail] = useState("")
  const [verifyCode, setVerifyCode] = useState("")
  const [pendingPassword, setPendingPassword] = useState("")
  const [resending, setResending] = useState(false)
  const [resendCooldown, setResendCooldown] = useState(0)

  // Onboarding user state
  const [onboardingUser, setOnboardingUser] = useState<any | null>(resumeUser)
  const [now, setNow] = useState<Date>(new Date())

  // Dhaka BST clock ticker
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])


  // Resend cooldown timer
  useEffect(() => {
    if (resendCooldown > 0) {
      const timer = setTimeout(() => setResendCooldown(c => c - 1), 1000)
      return () => clearTimeout(timer)
    }
  }, [resendCooldown])

  // Handle post-login redirection (checks if user needs onboarding)
  const handleAuthSuccess = (user: any) => {
    if (user.onboardingCompleted === false) {
      setOnboardingUser(user)
      setStage("onboarding")
      setErrorMsg(null)
      setInfoMsg(null)
      return
    }
    onLogin(toAppUser(user))
  }

  // Leaving the team-profile page before finishing setup signs the user out.
  // On the next visit there is no lingering Neon session to drop them straight
  // back into onboarding, so the normal "is the profile done?" check can route
  // them to the right place (login -> profile if missing, dashboard if done).
  const onboardingFinishedRef = useRef(false)
  useEffect(() => {
    if (stage !== "onboarding") return
    onboardingFinishedRef.current = false
    const onLeave = () => {
      if (onboardingFinishedRef.current) return
      neonSignOutOnUnload()
    }
    window.addEventListener("pagehide", onLeave)
    window.addEventListener("beforeunload", onLeave)
    return () => {
      window.removeEventListener("pagehide", onLeave)
      window.removeEventListener("beforeunload", onLeave)
    }
  }, [stage])

  // Explicit exit from onboarding — same result as closing the tab, but the
  // user can see it (there is no browser back button on this screen).
  const handleOnboardingCancel = async () => {
    onboardingFinishedRef.current = true
    try {
      await neonSignOut()
    } catch {
      // Local state is cleared either way.
    }
    localStorage.removeItem("userSession")
    window.location.reload()
  }

  // Auto-enter when a Neon session already exists (e.g. right after Google
  // OAuth redirected back). Shows a loading state — never a blank form —
  // and routes to the dashboard (or onboarding for new users) on success.
  useEffect(() => {
    if (resumeUser) {
      setCheckingSession(false)
      return
    }
    // A signed-out flag (including the one set when onboarding was abandoned)
    // must not be undone by a lingering Neon cookie auto-entering this form.
    if (isSignedOut()) {
      setCheckingSession(false)
      return
    }
    let alive = true
    const probe = async () => {
      try {
        if (getSessionVerifier()) {
          await exchangeSessionVerifier()
        }
        const sessionUser = await getNeonSessionUser()
        if (alive && sessionUser) {
          try {
            await enterAppWithSession()
            return
          } catch {
            // Profile not available (expired/link pending) — show the form
          }
        }
      } finally {
        if (alive) setCheckingSession(false)
      }
    }
    probe()
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ─── Sign In with Google (Neon OAuth, returns to this page with a session) ──

  const handleGoogleClick = async () => {
    setErrorMsg(null)
    setInfoMsg(null)
    setGoogleLoading(true)
    const { error } = await neonSignInWithGoogle(`${window.location.origin}${AUTH_CALLBACK_PATH}`)
    if (error) {
      setErrorMsg(error.message)
      setGoogleLoading(false)
    }
  }

  // ─── Shared session helpers ─────────────────────────────────────────────────

  const startVerification = (email: string, password: string, info: string) => {
    setPendingEmail(email)
    setPendingPassword(password)
    setVerifyCode("")
    setStage("verify")
    setResendCooldown(30)
    setErrorMsg(null)
    setInfoMsg(info)
  }

  const enterAppWithSession = async () => {
    const user = await authApi.getMe()
    handleAuthSuccess(user)
  }

  // ─── Email Sign In ──────────────────────────────────────────────────────────

  // Works for password accounts and for Google-only accounts: Neon's reset
  // flow creates the credential login under the same email when missing.
  const handleForgotPassword = async () => {
    const email = lEmail.trim().toLowerCase()
    if (!email) {
      setErrorMsg("Enter your email above first, then click Forgot.")
      return
    }
    setErrorMsg(null)
    setInfoMsg(null)
    setLoading(true)
    try {
      const { error } = await neonRequestPasswordReset(email)
      if (error) throw new Error(error.message || "Could not send the setup link.")
      setInfoMsg(`If an account exists for ${email}, we sent a password setup link.`)
    } catch (err: any) {
      setErrorMsg(err?.message || "Could not send the setup link. Please try again.")
    } finally {
      setLoading(false)
    }
  }

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    setInfoMsg(null)

    const cleanEmail = lEmail.trim().toLowerCase()
    if (!cleanEmail || !lPassword) {
      setErrorMsg("Please enter both your email address and password.")
      return
    }

    setLoading(true)
    try {
      const { error } = await neonSignIn({ email: cleanEmail, password: lPassword })
      if (error) {
        if (/verif/i.test(error.message) || error.code === "EMAIL_NOT_VERIFIED") {
          await neonSendVerificationOtp(cleanEmail)
          startVerification(cleanEmail, lPassword, "Your email is not verified yet. We sent a 6-digit code to your inbox.")
          return
        }
        setErrorMsg(error.message || "Invalid email or password.")
        return
      }

      try {
        await enterAppWithSession()
      } catch (err: any) {
        if (err.status === 403) {
          await neonSendVerificationOtp(cleanEmail)
          startVerification(cleanEmail, lPassword, "Your email is not verified yet. We sent a 6-digit code to your inbox.")
          return
        }
        throw err
      }
    } catch (err: any) {
      setErrorMsg(err.message || "Could not sign in. Please try again.")
    } finally {
      setLoading(false)
    }
  }

  // ─── Email Registration ─────────────────────────────────────────────────────

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    setInfoMsg(null)

    const cleanName = rName.trim()
    const cleanEmail = rEmail.trim().toLowerCase()

    if (!cleanName || !cleanEmail || !rPassword) {
      setErrorMsg("Please provide your name, email, and password.")
      return
    }
    if (cleanName.length < 2) {
      setErrorMsg("Name must be at least 2 characters.")
      return
    }
    if (rPassword.length < 6) {
      setErrorMsg("Password must be at least 6 characters.")
      return
    }

    setLoading(true)
    try {
      const { data, error } = await neonSignUp({ name: cleanName, email: cleanEmail, password: rPassword })
      if (error) {
        // If email already exists in Neon Auth, try signing in instead
        if (/exist|already/i.test(error.message || "")) {
          const signInRes = await neonSignIn({ email: cleanEmail, password: rPassword })
          if (signInRes.error) {
            setErrorMsg(signInRes.error.message || "An account with this email already exists. Try signing in.")
            return
          }
          await enterAppWithSession()
          return
        }
        setErrorMsg(error.message || "Registration failed. Please try again.")
        return
      }

      if (data?.user?.emailVerified) {
        await enterAppWithSession()
        return
      }

      // Neon does not send a code at sign-up, so request it explicitly
      const otp = await neonSendVerificationOtp(cleanEmail)
      startVerification(cleanEmail, rPassword, `Verification code sent to ${cleanEmail}. Enter it below to activate your account.`)
      if (otp.error) {
        setInfoMsg(null)
        setErrorMsg(otp.error.message || "Account created, but the verification code could not be sent. Use Resend code.")
      }
    } catch (err: any) {
      setErrorMsg(err.message || "Registration failed. Please try again.")
    } finally {
      setLoading(false)
    }
  }

  // ─── Email Verification (OTP) ───────────────────────────────────────────────

  const handleVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    setInfoMsg(null)

    const cleanCode = verifyCode.replace(/\D/g, "").slice(0, 6)
    if (cleanCode.length !== 6) {
      setErrorMsg("Please enter the complete 6-digit verification code.")
      return
    }

    setLoading(true)
    try {
      const { error } = await neonVerifyEmailOtp(pendingEmail, cleanCode)
      if (error) {
        setErrorMsg(error.message || "Invalid or expired verification code. Please request a new one.")
        return
      }

      // Refresh the token so it carries the verified email claim
      let token = await getNeonAccessToken(true)
      if (!token && pendingPassword) {
        const signed = await neonSignIn({ email: pendingEmail, password: pendingPassword })
        if (signed.error) {
          setErrorMsg(signed.error.message || "Email verified. Please sign in.")
          return
        }
        token = await getNeonAccessToken(true)
      }
      if (!token) {
        handleBackToCredentials()
        setInfoMsg("Email verified. Please sign in to continue.")
        return
      }

      await enterAppWithSession()
    } catch (err: any) {
      setErrorMsg(err.message || "Verification failed. Please try again.")
    } finally {
      setLoading(false)
    }
  }

  const handleResendCode = async () => {
    if (!pendingEmail || resendCooldown > 0) return
    setResending(true)
    setErrorMsg(null)
    setInfoMsg(null)
    try {
      const { error } = await neonSendVerificationOtp(pendingEmail)
      if (error) {
        setErrorMsg(error.message || "Could not resend verification code. Please try again.")
        return
      }
      setResendCooldown(30)
      setInfoMsg("A new 6-digit code has been sent.")
    } finally {
      setResending(false)
    }
  }

  const handleBackToCredentials = () => {
    setStage("credentials")
    setErrorMsg(null)
    setInfoMsg(null)
    setVerifyCode("")
    setPendingPassword("")
  }

  // While checking for an existing session, show a loading state —
  // the user goes straight to the dashboard, never a blank form.
  if (checkingSession) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center" style={{ background: BG_PAGE }}>
        <div className="flex flex-col items-center gap-3 px-6 text-center">
          <Loader2 size={26} className="animate-spin text-primary" />
          <p className="text-sm text-muted-foreground animate-pulse">Signing you in…</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen lg:h-screen lg:max-h-screen w-full flex overflow-y-auto lg:overflow-hidden" style={{ background: BG_PAGE }}>
      {/* PC Left Side: Vector Design of CHAIR */}
      <AuthShowcaseSide />

      {/* Right Side: Sign In / Registration / Verification / Onboarding */}
      <main className="relative flex h-full w-full flex-1 items-center justify-center p-4 sm:p-6 lg:p-8 overflow-y-auto lg:overflow-hidden">
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            background: "radial-gradient(ellipse 700px 450px at 70% 45%, oklch(0.20 0.005 285 / 0.28) 0%, transparent 70%)",
          }}
        />

        {/* Dynamic Card Container — Elevated height on PC while keeping 16:9 harmony */}
        <div
          className={cn(
            "relative w-full rounded-2xl border transition-all duration-200 overflow-hidden my-auto flex flex-col justify-between",
            stage === "onboarding"
              ? "max-w-4xl lg:min-h-[560px] xl:min-h-[600px]"
              : "max-w-[460px] lg:min-h-[530px]"
          )}
          style={{
            background: BG_CARD,
            borderColor: BORDER,
            boxShadow: CARD_SHADOW,
          }}
        >
          {/* Card Top Header */}
          <div className="px-6 py-4 border-b" style={{ borderColor: "oklch(0.18 0.005 285)" }}>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center shadow-md shrink-0"
                  style={{ background: "oklch(0.98 0 0)" }}
                >
                  <Building2 size={19} style={{ color: "oklch(0.12 0.005 285)" }} />
                </div>
                <div>
                  <h1 className="text-base sm:text-lg font-bold tracking-tight text-foreground leading-tight">RoverBuddies</h1>
                  <p className="text-[11px] text-muted-foreground">CAIR Lab Robotics · Availability</p>
                </div>
              </div>

              {/* Dhaka BST Live Clock Pill */}
              <div className="hidden md:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-muted/60 border border-border text-[11px] font-mono text-foreground shrink-0">
                <Clock size={11} className="text-primary animate-pulse shrink-0" />
                <span className="font-semibold">{formatDhakaTime(now)}</span>
                <span className="text-muted-foreground text-[10px]">BST</span>
              </div>
            </div>
          </div>

          <div className="p-6 sm:p-7 flex-1 flex flex-col justify-center">
            {/* ─────────────────────────────────────────────────────────────
                STAGE 1: CREDENTIALS (Sign In & Sign Up)
                ───────────────────────────────────────────────────────────── */}
            {stage === "credentials" && (
              <div className="space-y-4 my-auto">
                {/* Segmented Tab Switcher */}
                <div
                  className="grid grid-cols-2 gap-1 rounded-xl border p-1"
                  style={{ borderColor: BORDER, background: BG_INPUT }}
                >
                  <button
                    type="button"
                    onClick={() => { setTab("login"); setErrorMsg(null); setInfoMsg(null) }}
                    className={cn(
                      "h-9 rounded-lg text-xs font-semibold transition-all",
                      tab === "login"
                        ? "text-foreground bg-primary/15 border border-primary/30 shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => { setTab("register"); setErrorMsg(null); setInfoMsg(null) }}
                    className={cn(
                      "h-9 rounded-lg text-xs font-semibold transition-all",
                      tab === "register"
                        ? "text-foreground bg-primary/15 border border-primary/30 shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    Create Account
                  </button>
                </div>

                {/* Prominent Google Sign Up / Sign In Button */}
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleGoogleClick}
                  disabled={loading || googleLoading}
                  className="w-full h-10.5 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2.5 border-border hover:bg-white/[0.04] transition-all"
                  style={{ background: BG_INPUT }}
                >
                  <GoogleIcon />
                  <span>{tab === "login" ? "Sign In with Google" : "Sign Up with Google"}</span>
                </Button>

                {/* Divider */}
                <div className="flex items-center gap-3 my-1">
                  <div className="h-px flex-1 bg-border/80" />
                  <span className="text-[10px] uppercase font-mono tracking-widest text-muted-foreground">
                    or continue with email
                  </span>
                  <div className="h-px flex-1 bg-border/80" />
                </div>

                {/* Messages */}
                {errorMsg && (
                  <div className="p-3 rounded-xl border border-destructive/30 bg-destructive/10 text-destructive text-xs font-medium text-center">
                    {errorMsg}
                  </div>
                )}
                {infoMsg && (
                  <div className="p-3 rounded-xl border border-primary/30 bg-primary/10 text-foreground text-xs font-medium text-center">
                    {infoMsg}
                  </div>
                )}

                {/* SIGN IN TAB */}
                {tab === "login" && (
                  <form onSubmit={handleLoginSubmit} className="space-y-3.5">
                    <InputField
                      id="l-email"
                      label="Email Address"
                      type="email"
                      placeholder="name@cairlab.org or university email"
                      value={lEmail}
                      onChange={setLEmail}
                      required
                      icon={Mail}
                    />

                    <PasswordInput
                      id="l-password"
                      label="Password"
                      value={lPassword}
                      onChange={setLPassword}
                      rightAction={
                        <button
                          type="button"
                          tabIndex={-1}
                          onClick={handleForgotPassword}
                          className="text-xs text-muted-foreground hover:text-foreground transition-colors"
                        >
                          Forgot?
                        </button>
                      }
                    />

                    <Button type="submit" className="w-full h-10.5 rounded-xl font-semibold text-xs sm:text-sm mt-1" disabled={loading}>
                      {loading ? (
                        <><Loader2 size={14} className="animate-spin mr-1.5" /> Signing in...</>
                      ) : (
                        <>Sign In <ArrowRight size={14} className="ml-1" /></>
                      )}
                    </Button>

                    <p className="text-center text-xs text-muted-foreground pt-1">
                      New to RoverBuddies?{" "}
                      <button
                        type="button"
                        onClick={() => { setTab("register"); setErrorMsg(null); setInfoMsg(null) }}
                        className="text-primary font-semibold hover:underline"
                      >
                        Create an account
                      </button>
                    </p>
                  </form>
                )}

                {/* CREATE ACCOUNT TAB (Takes only important data!) */}
                {tab === "register" && (
                  <form onSubmit={handleRegisterSubmit} className="space-y-3">
                    <InputField
                      id="r-name"
                      label="Full Name"
                      placeholder="e.g. Tanvir Hossain"
                      value={rName}
                      onChange={setRName}
                      required
                      icon={User}
                    />

                    <InputField
                      id="r-email"
                      label="Email Address"
                      type="email"
                      placeholder="you@cairlab.org or university email"
                      value={rEmail}
                      onChange={setREmail}
                      required
                      icon={Mail}
                    />

                    <PasswordInput
                      id="r-pass"
                      label="Create Password"
                      placeholder="At least 6 characters"
                      value={rPassword}
                      onChange={setRPassword}
                    />

                    <div className="flex items-center gap-2 p-2.5 rounded-xl border border-border/70 bg-muted/30 text-[11px] text-muted-foreground">
                      <Sparkles size={13} className="text-primary shrink-0" />
                      <span>
                        You'll receive a 6-digit email code. Profile & routine setup are next.
                      </span>
                    </div>

                    <Button type="submit" className="w-full h-10.5 rounded-xl font-semibold text-xs sm:text-sm mt-1" disabled={loading}>
                      {loading ? (
                        <><Loader2 size={14} className="animate-spin mr-1.5" /> Sending code...</>
                      ) : (
                        <>Create Account with Email <ArrowRight size={14} className="ml-1" /></>
                      )}
                    </Button>

                    <p className="text-center text-xs text-muted-foreground pt-1">
                      Already have an account?{" "}
                      <button
                        type="button"
                        onClick={() => { setTab("login"); setErrorMsg(null); setInfoMsg(null) }}
                        className="text-primary font-semibold hover:underline"
                      >
                        Sign in instead
                      </button>
                    </p>
                  </form>
                )}
              </div>
            )}

            {/* ─────────────────────────────────────────────────────────────
                STAGE 2: EMAIL VERIFICATION FLOW
                ───────────────────────────────────────────────────────────── */}
            {stage === "verify" && (
              <div className="space-y-4 my-auto">
                <button
                  type="button"
                  onClick={handleBackToCredentials}
                  className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
                >
                  <ArrowLeft size={13} /> Back to sign in
                </button>

                <div className="flex flex-col items-center text-center gap-2 py-1">
                  <div
                    className="w-13 h-13 rounded-2xl flex items-center justify-center border shadow-inner"
                    style={{ background: BG_INPUT, borderColor: BORDER }}
                  >
                    <Mail size={22} className="text-primary" />
                  </div>
                  <h2 className="text-xl font-bold text-foreground">Verify your email</h2>
                  <p className="text-xs text-muted-foreground max-w-xs">
                    Enter the 6-digit code sent to{" "}
                    <span className="text-foreground font-semibold underline">{pendingEmail}</span>.
                  </p>
                </div>

                <form onSubmit={handleVerifySubmit} className="space-y-3.5">
                  <div>
                    <Input
                      value={verifyCode}
                      onChange={e => setVerifyCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      placeholder="000000"
                      className="h-13 text-center text-2xl font-mono tracking-[0.45em] pr-0 font-bold"
                      style={{ background: BG_INPUT, borderColor: BORDER }}
                      autoFocus
                    />
                  </div>

                  {errorMsg && (
                    <div className="p-3 rounded-xl border border-destructive/30 bg-destructive/10 text-destructive text-xs font-medium text-center">
                      {errorMsg}
                    </div>
                  )}
                  {infoMsg && (
                    <div className="p-3 rounded-xl border border-primary/30 bg-primary/10 text-foreground text-xs font-medium text-center">
                      {infoMsg}
                    </div>
                  )}

                  <Button
                    type="submit"
                    className="w-full h-10.5 rounded-xl text-xs sm:text-sm font-semibold"
                    disabled={loading || verifyCode.length !== 6}
                  >
                    {loading ? (
                      <><Loader2 size={14} className="animate-spin mr-1.5" /> Verifying...</>
                    ) : (
                      <>Verify & Continue <Check size={14} className="ml-1" /></>
                    )}
                  </Button>
                </form>

                <div className="flex items-center justify-between text-xs pt-1.5 border-t border-border/60">
                  <button
                    type="button"
                    onClick={handleResendCode}
                    disabled={resending || resendCooldown > 0}
                    className="text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50"
                  >
                    {resending ? "Sending..." : resendCooldown > 0 ? `Resend in ${resendCooldown}s` : "Resend code"}
                  </button>
                  <button
                    type="button"
                    onClick={() => { handleBackToCredentials(); setTab("register") }}
                    className="text-primary hover:underline font-medium"
                  >
                    Use different email
                  </button>
                </div>
              </div>
            )}

            {/* ─────────────────────────────────────────────────────────────
                STAGE 3: ONBOARDING & PROFILE UPDATE FLOW
                ───────────────────────────────────────────────────────────── */}
            {stage === "onboarding" && onboardingUser && (
              <OnboardingFlow
                user={onboardingUser}
                onComplete={user => {
                  onboardingFinishedRef.current = true
                  onLogin(toAppUser(user))
                }}
                onCancel={handleOnboardingCancel}
              />
            )}
          </div>

          {/* Footer note */}
          <div
            className="px-6 py-2.5 flex items-center justify-center border-t text-center"
            style={{ background: BG_FOOT, borderColor: "oklch(0.18 0.005 285)" }}
          >
            <span className="text-[11px] text-muted-foreground/60 font-mono tracking-wide">
              CAIR Lab · Robotics Division · RoverBuddies 2026
            </span>
          </div>
        </div>
      </main>

    </div>
  )
}

// ─── Onboarding Flow (Personal Profile + Routine Upload) ──────────────────────

function OnboardingFlow({
  user,
  onComplete,
  onCancel,
}: {
  user: any
  onComplete: (user: any) => void
  onCancel: () => void
}) {
  const [step, setStep] = useState<"profile" | "routine">("profile")

  // Personal Information fields
  const [name, setName] = useState(user.name || "")
  const [universityEmail, setUniversityEmail] = useState(user.universityEmail || "")
  const [universityId, setUniversityId] = useState(user.universityId || "")
  const [batch, setBatch] = useState(user.batch || "")
  const [customBatch, setCustomBatch] = useState("")
  const [isCustomBatch, setIsCustomBatch] = useState(false)
  const [dateOfBirth, setDateOfBirth] = useState(
    user.dateOfBirth ? String(user.dateOfBirth).slice(0, 10) : ""
  )
  const [whatsapp, setWhatsapp] = useState(user.whatsapp || "")

  // Team & Role fields
  const [role, setRole] = useState(() => {
    const current = user.requestedRole || user.role
    return current === "TEAM_MANAGER" ? "TEAM_MANAGER" : current === "SUBTEAM_MANAGER" ? "SUBTEAM_MANAGER" : "MEMBER"
  })
  const [team, setTeam] = useState(user.team || "")
  const [subteam, setSubteam] = useState(user.subteam || "")
  const [teamsData, setTeamsData] = useState<any[]>([])
  const [teamsLoaded, setTeamsLoaded] = useState(false)

  // Routine upload fields
  const [routineFile, setRoutineFile] = useState<File | null>(null)
  const [uploadingRoutine, setUploadingRoutine] = useState(false)
  const [routineUploaded, setRoutineUploaded] = useState(false)
  const [dragging, setDragging] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Saving states
  const [savedUser, setSavedUser] = useState<any | null>(null)
  const [saving, setSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  // Dynamic trimester batches (current year to last 6 years: 2026 down to 2020)
  const trimesterBatches = generateTrimesterBatches()

  // Load public teams from backend
  useEffect(() => {
    let active = true
    teamsApi.getPublicTeams()
      .then(list => {
        if (!active) return
        const safe = Array.isArray(list) ? list : []
        setTeamsData(safe)
        setTeam((current: string) => current || safe[0]?.name || "")
        setTeamsLoaded(true)
      })
      .catch(() => { if (active) setTeamsLoaded(true) })
    return () => { active = false }
  }, [])

  // Sync subteams when team selection changes
  useEffect(() => {
    const selected = teamsData.find(t => t.name === team)
    const names = (selected?.subteams || []).map((s: any) => s.name)
    setSubteam((current: string) => names.includes(current) ? current : (names[0] || ""))
  }, [team, teamsData])

  // Batch options formatting
  const effectiveBatch = isCustomBatch ? customBatch : batch
  const batchOptions = trimesterBatches.map(b => ({ value: b.value, label: b.label }))
  batchOptions.push({ value: "OTHER_CUSTOM", label: "Other / Custom Trimester..." })

  const teamOptions = teamsData.map((t: any) => ({ value: t.name, label: t.name }))
  if (team && !teamOptions.some((o: { value: string; label: string }) => o.value === team)) {
    teamOptions.unshift({ value: team, label: team })
  }

  const selectedTeam = teamsData.find(t => t.name === team)
  const subteamOptions = (selectedTeam?.subteams || []).map((s: any) => ({ value: s.name, label: s.name }))
  if (subteam && !subteamOptions.some((o: { value: string; label: string }) => o.value === subteam)) {
    subteamOptions.unshift({ value: subteam, label: subteam })
  }

  // Required profile fields. Subteam is not needed for a Team Manager (they cover the whole team).
  const whatsappValid = isValidWhatsapp(whatsapp)
  const isTeamManagerRole = role === "TEAM_MANAGER"
  const missingProfileFields: string[] = []
  if (name.trim().length < 2) missingProfileFields.push("Full name")
  if (!universityEmail.trim()) missingProfileFields.push("University email")
  if (universityId.replace(/\s/g, "").length !== 10) missingProfileFields.push("University ID (10 digits)")
  if (!effectiveBatch.trim()) missingProfileFields.push("Trimester batch")
  if (!dateOfBirth) missingProfileFields.push("Date of birth")
  if (!whatsappValid) missingProfileFields.push("WhatsApp number")
  if (!team) missingProfileFields.push("Lab team")
  if (!isTeamManagerRole && !subteam) missingProfileFields.push("Subteam")

  const buildProfilePayload = () => ({
    name: name.trim() || undefined,
    universityEmail: universityEmail.trim() || undefined,
    universityId: universityId.replace(/\s/g, "") || undefined,
    batch: effectiveBatch.trim() || undefined,
    dateOfBirth: dateOfBirth || undefined,
    whatsapp: whatsapp.trim() || undefined,
    role,
    teamName: team || undefined,
    subteamNames: role === "TEAM_MANAGER" || !subteam ? [] : [subteam],
  })

  // ─── Step 1 Actions: Save or Skip Personal Profile ──────────────────────────

  const handleProfileContinue = async () => {
    setErrorMsg(null)
    if (missingProfileFields.length > 0) {
      setErrorMsg(`Please complete: ${missingProfileFields.join(", ")}.`)
      return
    }
    setSaving(true)
    try {
      const updated = await authApi.completeOnboarding(buildProfilePayload())
      setSavedUser(updated)
      setStep("routine")
    } catch (err: any) {
      setErrorMsg(err.message || "Could not save your profile details. You may skip for now.")
    } finally {
      setSaving(false)
    }
  }

  // ─── Step 2 Actions: Routine File Selection & Upload / Skip ──────────────────

  const handleRoutineSelect = (selected: File | null) => {
    if (!selected) return
    setRoutineFile(selected)
    setRoutineUploaded(false)
    setErrorMsg(null)
  }

  const handleRoutineDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setDragging(false)
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleRoutineSelect(e.dataTransfer.files[0])
    }
  }

  const finishSetupAndRedirect = async () => {
    let finalUser = savedUser
    if (!finalUser) {
      finalUser = await authApi.completeOnboarding(buildProfilePayload())
      setSavedUser(finalUser)
    }
    onComplete(finalUser)
  }

  const handleSkipRoutine = async () => {
    setErrorMsg(null)
    setSaving(true)
    try {
      await finishSetupAndRedirect()
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to complete registration.")
      setSaving(false)
    }
  }

  const handleRoutineUploadAndFinish = async () => {
    setErrorMsg(null)
    setSuccessMsg(null)

    if (routineFile && !routineUploaded) {
      setUploadingRoutine(true)
      try {
        await routinesApi.uploadRoutine(routineFile)
        setRoutineUploaded(true)
        setSuccessMsg("Class routine uploaded and parsed successfully!")
      } catch (err: any) {
        setErrorMsg(err.message || "Could not parse routine. You can skip and upload it later in Dashboard.")
        setUploadingRoutine(false)
        return
      } finally {
        setUploadingRoutine(false)
      }
    }

    setSaving(true)
    try {
      await finishSetupAndRedirect()
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to complete setup.")
      setSaving(false)
    }
  }

  // ─── STEP 2: UPLOAD ROUTINE (Just like Dashboard Feature) ────────────────────

  if (step === "routine") {
    return (
      <div className="space-y-5 my-auto">
        {/* Step Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-primary text-primary-foreground font-bold text-xs">
                2
              </span>
              <h2 className="text-lg sm:text-xl font-bold tracking-tight text-foreground">Upload Class Routine</h2>
              <Badge variant="outline" className="text-[10px] font-mono py-0 px-1.5 text-muted-foreground uppercase">
                Skippable
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Upload your official UCAM class routine (.xlsx). Timetable & availability heatmap are generated automatically.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onCancel}
              className="text-[11px] font-medium text-muted-foreground hover:text-foreground underline-offset-4 hover:underline transition-colors"
            >
              Cancel &amp; sign out
            </button>
            <span className="text-[11px] font-mono text-muted-foreground bg-muted/40 px-2.5 py-1 rounded-lg border border-border">
              Step 2 / 2
            </span>
          </div>
        </div>

        {/* Progress bar */}
        <Progress value={100} className="h-1.5" />

        {/* Routine Drag & Drop Area (Dashboard parity - Spacious for PC) */}
        <input
          type="file"
          ref={fileInputRef}
          onChange={e => handleRoutineSelect(e.target.files?.[0] || null)}
          accept=".xlsx, .xls, .csv"
          className="hidden"
        />

        <div
          onDragOver={e => { e.preventDefault(); setDragging(true) }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleRoutineDrop}
          onClick={() => fileInputRef.current?.click()}
          className={cn(
            "rounded-2xl border-2 border-dashed p-8 sm:p-9 text-center cursor-pointer transition-all duration-150 flex flex-col items-center justify-center gap-2.5",
            dragging
              ? "border-primary bg-primary/10 ring-2 ring-primary/20"
              : routineFile
                ? "border-primary/50 bg-primary/5"
                : "border-border hover:border-primary/40 hover:bg-muted/30"
          )}
          style={{ background: dragging ? undefined : BG_INPUT }}
        >
          <div
            className="w-13 h-13 rounded-2xl flex items-center justify-center border shadow-sm"
            style={{ background: BG_CARD, borderColor: BORDER }}
          >
            {routineUploaded ? (
              <CheckCircle2 size={24} className="text-emerald-400" />
            ) : routineFile ? (
              <FileSpreadsheet size={24} className="text-primary" />
            ) : (
              <UploadCloud size={24} className="text-primary" />
            )}
          </div>

          {routineFile ? (
            <div className="space-y-1">
              <p className="text-sm font-bold text-foreground flex items-center justify-center gap-1.5">
                <FileCheck size={14} className="text-emerald-400" />
                {routineFile.name}
              </p>
              <p className="text-xs text-muted-foreground font-mono">
                {(routineFile.size / 1024).toFixed(1)} KB · {routineUploaded ? "Parsed & ready" : "Ready to upload"}
              </p>
              <Button
                variant="outline"
                size="sm"
                className="mt-1 text-xs h-7 px-3"
                onClick={e => {
                  e.stopPropagation()
                  fileInputRef.current?.click()
                }}
              >
                Change File
              </Button>
            </div>
          ) : (
            <div className="space-y-1 max-w-sm">
              <p className="text-sm font-bold text-foreground">
                Click or drag your UCAM XLSX routine here
              </p>
              <p className="text-xs text-muted-foreground">
                Accepts .xlsx, .xls, and .csv routine reports downloaded from UCAM or student portal.
              </p>
              <div className="pt-1.5">
                <Button variant="outline" size="sm" className="text-xs h-8">
                  Browse Routine File
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Feature Highlights note */}
        <div className="flex items-center gap-2 p-2.5 rounded-xl border border-border/80 bg-muted/30 text-xs text-muted-foreground">
          <Info size={14} className="text-primary shrink-0" />
          <span className="truncate">
            <strong className="text-foreground">UCAM Routine:</strong> Class hours & room numbers populate your lab availability calendar.
          </span>
        </div>

        {/* Messages */}
        {errorMsg && (
          <div className="p-2.5 rounded-xl border border-destructive/30 bg-destructive/10 text-destructive text-xs font-medium text-center">
            {errorMsg}
          </div>
        )}
        {successMsg && (
          <div className="p-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 text-xs font-medium text-center flex items-center justify-center gap-1.5">
            <CheckCircle2 size={14} /> {successMsg}
          </div>
        )}

        {/* Actions (Skippable) */}
        <div className="flex items-center justify-between gap-3 pt-3 border-t border-border/60">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setStep("profile")}
              disabled={saving || uploadingRoutine}
              className="text-xs h-9"
            >
              <ChevronLeft size={14} className="mr-0.5" /> Back to Profile
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleSkipRoutine}
              disabled={saving || uploadingRoutine}
              className="text-xs h-9 text-muted-foreground hover:text-foreground"
            >
              Skip for now
            </Button>
          </div>

          <Button
            type="button"
            size="sm"
            onClick={handleRoutineUploadAndFinish}
            disabled={saving || uploadingRoutine}
            className="min-w-[160px] text-xs sm:text-sm h-9 font-semibold"
          >
            {uploadingRoutine ? (
              <><Loader2 size={14} className="animate-spin mr-1" /> Parsing routine...</>
            ) : saving ? (
              <><Loader2 size={14} className="animate-spin mr-1" /> Entering...</>
            ) : routineFile ? (
              <>Upload & Finish <ArrowRight size={14} className="ml-1" /></>
            ) : (
              <>Finish Setup <ArrowRight size={14} className="ml-1" /></>
            )}
          </Button>
        </div>
      </div>
    )
  }

  // ─── STEP 1: PERSONAL & TEAM INFORMATION (3-Column Layout with Elevated Height on PC) ───

  return (
    <div className="space-y-4 my-auto">
      {/* Step Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-primary text-primary-foreground font-bold text-xs">
              1
            </span>
            <h2 className="text-lg sm:text-xl font-bold tracking-tight text-foreground">Personal & Team Profile</h2>
          </div>
          <p className="text-xs text-muted-foreground">
            Configure your student identity, trimester batch, and lab team assignment. All fields are required. You can edit this anytime in Settings.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onCancel}
            className="text-[11px] font-medium text-muted-foreground hover:text-foreground underline-offset-4 hover:underline transition-colors"
          >
            Cancel &amp; sign out
          </button>
          <span className="text-[11px] font-mono text-muted-foreground bg-muted/40 px-2.5 py-1 rounded-lg border border-border">
            Step 1 / 2
          </span>
        </div>
      </div>

      {/* Progress bar */}
      <Progress value={50} className="h-1.5" />

      {/* Profile Form Grid: Exactly 3 rows of 3 columns, taller and more spacious on PC */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-3.5">
        {/* ROW 1: Identity */}
        <InputField
          id="p-name"
          label="Full Name"
          placeholder="Your full name"
          value={name}
          onChange={setName}
          required
          icon={User}
        />

        <InputField
          id="p-uni-email"
          label="University Email"
          type="email"
          placeholder="student@bscse.uiu.ac.bd"
          value={universityEmail}
          onChange={setUniversityEmail}
          required
          icon={GraduationCap}
        />

        <InputField
          id="p-uni-id"
          label="University ID (Student ID)"
          placeholder="10-digit ID, e.g. 0112110001"
          value={universityId}
          onChange={setUniversityId}
          required
          icon={Hash}
        />

        {/* ROW 2: Batch, DOB, WhatsApp */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
            <CalendarDays size={13} className="text-muted-foreground shrink-0" />
            <span>Trimester Batch</span>
            <span className="text-destructive">*</span>
          </label>
          {!isCustomBatch ? (
            <Select
              value={batch}
              onValueChange={v => {
                if (v === "OTHER_CUSTOM") {
                  setIsCustomBatch(true)
                } else {
                  setBatch(v)
                }
              }}
            >
              <SelectTrigger className="h-10 text-xs sm:text-sm" style={{ background: BG_INPUT, borderColor: BORDER }}>
                <SelectValue placeholder="Batch (e.g. 241, 242, 243)" />
              </SelectTrigger>
              <SelectContent className="max-h-56">
                {batchOptions.map(b => (
                  <SelectItem key={b.value} value={b.value} className="text-xs sm:text-sm">
                    {b.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <div className="flex gap-2">
              <Input
                placeholder="Code (e.g. 193)"
                value={customBatch}
                onChange={e => setCustomBatch(e.target.value)}
                className="h-10 text-xs sm:text-sm"
                style={{ background: BG_INPUT, borderColor: BORDER }}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-10 text-xs px-2.5 shrink-0"
                onClick={() => setIsCustomBatch(false)}
              >
                Presets
              </Button>
            </div>
          )}
        </div>

        <DateOfBirthField
          id="p-dob"
          label="Date of Birth (dd/mm/yyyy)"
          value={dateOfBirth}
          onChange={setDateOfBirth}
          required
        />

        <WhatsAppField
          id="p-whatsapp"
          label="WhatsApp Number"
          value={whatsapp}
          onChange={setWhatsapp}
          required
        />

        {/* ROW 3: Team, Subteam, Role */}
        {teamsLoaded && teamOptions.length > 0 ? (
          <SelectField
            id="p-team"
            label="Lab Team"
            value={team}
            onChange={setTeam}
            options={teamOptions}
            placeholder="Select team (e.g. UMRT, URRT)"
            icon={Users}
            required
          />
        ) : (
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
              <Users size={13} className="text-muted-foreground shrink-0" />
              <span>Lab Team</span>
            </label>
            <div
              className="h-10 rounded-md border px-3 flex items-center text-xs text-muted-foreground"
              style={{ background: BG_INPUT, borderColor: BORDER }}
            >
              {teamsLoaded ? "No teams found" : "Loading teams..."}
            </div>
          </div>
        )}

        {role !== "TEAM_MANAGER" ? (
          subteamOptions.length > 0 ? (
            <SelectField
              id="p-subteam"
              label="Subteam"
              value={subteam}
              onChange={setSubteam}
              options={subteamOptions}
              placeholder="Select subteam"
              icon={Layers}
              required
            />
          ) : (
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <Layers size={13} className="text-muted-foreground shrink-0" />
                <span>Subteam</span>
              </label>
              <div
                className="h-10 rounded-md border px-3 flex items-center text-xs text-muted-foreground"
                style={{ background: BG_INPUT, borderColor: BORDER }}
              >
                {teamsLoaded ? "No subteams" : "Loading..."}
              </div>
            </div>
          )
        ) : (
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
              <Layers size={13} className="text-muted-foreground shrink-0" />
              <span>Subteam Scope</span>
            </label>
            <div
              className="h-10 rounded-md border px-3 flex items-center text-xs text-muted-foreground/80 italic"
              style={{ background: BG_INPUT, borderColor: BORDER }}
            >
              All Subteams (Team Manager)
            </div>
          </div>
        )}

        <SelectField
          id="p-role"
          label="Role"
          value={role}
          onChange={setRole}
          options={[
            { value: "MEMBER", label: "Member" },
            { value: "SUBTEAM_MANAGER", label: "Subteam Manager" },
            { value: "TEAM_MANAGER", label: "Team Manager" },
          ]}
          icon={Shield}
        />
      </div>

      {/* Pending elevated role notice */}
      {role !== "MEMBER" && role !== (user.role || "MEMBER") && (
        <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-primary/30 bg-primary/10 text-xs text-foreground">
          <Info size={14} className="text-primary shrink-0" />
          <span>
            Your {role === "TEAM_MANAGER" ? "Team Manager" : "Subteam Manager"} request will be active after an Organization Owner approves it.
          </span>
        </div>
      )}

      {/* Account Info Strip */}
      <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-border/80 bg-muted/30 text-xs text-muted-foreground">
        <ShieldCheck size={14} className="text-primary shrink-0" />
        <span className="truncate">
          Signed in as <strong className="text-foreground">{user.email}</strong>. Teams and roles can be re-assigned by Owners anytime.
        </span>
      </div>

      {/* Messages */}
      {errorMsg && (
        <div className="p-2.5 rounded-xl border border-destructive/30 bg-destructive/10 text-destructive text-xs font-medium text-center">
          {errorMsg}
        </div>
      )}

      {/* Action Buttons (Skippable) */}
      <div className="flex items-center justify-between gap-3 pt-3 border-t border-border/60">
        <p className="text-[11px] text-muted-foreground">
          {missingProfileFields.length > 0 ? `Required: ${missingProfileFields.join(", ")}` : "All required fields are complete."}
        </p>

        <Button
          type="button"
          size="sm"
          onClick={handleProfileContinue}
          disabled={saving || missingProfileFields.length > 0}
          className="min-w-[160px] text-xs sm:text-sm h-9 font-semibold"
        >
          {saving ? (
            <><Loader2 size={14} className="animate-spin mr-1" /> Saving profile...</>
          ) : (
            <>Continue to Routine <ChevronRight size={14} className="ml-1" /></>
          )}
        </Button>
      </div>
    </div>
  )
}

// ─── Root AuthPage Export (Backwards-Compatible Drop-In) ───────────────────────

export function AuthPage({
  onLogin,
  initialTab = "login",
  resumeUser = null,
}: {
  onLogin: (user: AppUser) => void
  initialTab?: "login" | "register"
  resumeUser?: any | null
}) {
  return (
    <AuthForms
      initialTab={initialTab}
      onLogin={onLogin}
      resumeUser={resumeUser}
    />
  )
}
