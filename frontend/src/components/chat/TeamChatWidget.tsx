import { useEffect, useRef, useState } from "react"
import { chatApi } from "@/lib/api"
import { MessageCircle, Send, X } from "lucide-react"
import { cn } from "@/lib/utils"

// Minimal floating chat widget for Buddy AI, the read-only, rule-based assistant.
// Calls POST /api/chat (server-side node-nlp). No AI APIs, no streaming.
interface Msg { role: "user" | "bot"; text: string }

const EXAMPLES = [
  "Who is free after 3 PM today?",
  "What are Rahim's skills?",
  "Who is working on Sensor Calibration?",
]

export function TeamChatWidget() {
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<Msg[]>([
    { role: "bot", text: "Hi! I can check who is free, answer team-info questions, and tell you about members' skills. Try one of the examples below." },
  ])
  const [input, setInput] = useState("")
  const [loading, setLoading] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [messages, loading, open])

  const send = async (text: string) => {
    const clean = text.trim()
    if (!clean || loading) return
    setMessages((prev) => [...prev, { role: "user", text: clean }])
    setInput("")
    setLoading(true)
    try {
      const res = await chatApi.send(clean)
      setMessages((prev) => [...prev, { role: "bot", text: res.reply || "Sorry, I didn't understand that." }])
    } catch {
      setMessages((prev) => [...prev, { role: "bot", text: "Could not reach Buddy AI. Please try again." }])
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      {open && (
        <div className="fixed z-50 bottom-24 right-6 w-[449px] max-w-[calc(100vw-2rem)] rounded-2xl border border-border bg-card shadow-2xl flex flex-col overflow-hidden" style={{ height: 607, maxHeight: "85vh" }}>
          <div className="flex items-center gap-2 px-4 py-3 border-b bg-card">
            <span className="w-2 h-2 rounded-full bg-success animate-pulse" />
            <p className="text-sm font-semibold flex-1">Buddy AI</p>
            <button onClick={() => setOpen(false)} aria-label="Close chat" className="text-muted-foreground hover:text-foreground">
              <X size={15} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
            {messages.map((m, i) => (
              <div key={i} className={cn("max-w-[85%] rounded-2xl px-3 py-2 text-sm whitespace-pre-line", m.role === "user" ? "ml-auto bg-primary text-primary-foreground rounded-br-sm" : "bg-muted text-foreground rounded-bl-sm")}>
                {m.text}
              </div>
            ))}
            {loading && <div className="text-xs text-muted-foreground animate-pulse">Thinking…</div>}
            <div ref={bottomRef} />
          </div>

          <div className="px-3 pb-1 flex flex-wrap gap-1.5">
            {EXAMPLES.map((ex) => (
              <button key={ex} onClick={() => send(ex)} className="text-[11px] px-2 py-1 rounded-full border border-border text-muted-foreground hover:text-foreground hover:border-primary/50 transition-colors">
                {ex}
              </button>
            ))}
          </div>

          <form
            className="p-3 flex items-center gap-2"
            onSubmit={(e) => { e.preventDefault(); send(input) }}
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about availability…"
              className="flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary/60"
              disabled={loading}
            />
            <button type="submit" disabled={!input.trim() || loading} aria-label="Send" className="w-8 h-8 rounded-lg bg-primary text-primary-foreground flex items-center justify-center disabled:opacity-40 shrink-0">
              <Send size={14} />
            </button>
          </form>
        </div>
      )}

      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="Buddy AI"
        className={cn(
          "fixed z-50 bottom-6 right-6 flex items-center gap-2 h-11 px-4 rounded-full font-semibold text-sm shadow-xl transition-all hover:scale-105 active:scale-95",
          open ? "bg-secondary text-secondary-foreground border border-border" : "bg-primary text-primary-foreground"
        )}
      >
        {open ? <X size={16} /> : <MessageCircle size={16} />}
        {open ? "Close" : "Buddy AI"}
      </button>
    </>
  )
}
