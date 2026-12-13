import { useState, useEffect, useRef } from "react"
import { Building2, LayoutDashboard, Search, Zap, CheckCircle2, ArrowRight, Clock, UploadCloud, CalendarCheck, ListTodo, Sparkles, Bug, MessageCircle, MousePointerClick, Signal } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"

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
    return date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit" })
  }
}

function formatDhakaTime(date: Date = new Date()): string {
  return `${formatDhakaTime24(date)} (${formatDhakaTime12(date)})`
}

function formatDhakaDate(date: Date = new Date()): string {
  try {
    return date.toLocaleDateString("en-US", {
      timeZone: "Asia/Dhaka",
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
    })
  } catch {
    return date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" })
  }
}

// Static sample preview of the real dashboard (illustrative only)
const SAMPLE_MEMBERS = [
  { name: "Arman Hossain", subteam: "Software", status: "Busy", dot: "bg-destructive", until: "Do not Disturb" },
  { name: "Mahin Hasan Upol", subteam: "Software", status: "In class", dot: "bg-success", until: "Free at 4:00 PM" },
  { name: "Mimtage Hemel", subteam: "Mechanical", status: "Always Free", dot: "bg-success", until: "Call anytime..." },
  { name: "Sayed Hasan Thuha", subteam: "Electronics", status: "Sleeping..", dot: "bg-warning", until: "Class Running." },
]

const SAMPLE_TASKS = [
  { title: "Sensor Calibration", status: "In Progress", assignee: "Rahim Uddin" },
  { title: "Navigation Module", status: "To Do", assignee: "Karim Sheikh" },
]

// Sample routines (minutes from midnight) for the demo chatbot
const SAMPLE_ROUTINES: Record<string, { start: number; end: number; course: string }[]> = {
  "Arman Hossain": [],
  "Rahim Uddin": [{ start: 14 * 60, end: 16 * 60, course: "CSE 220" }],
  "Tanvir Hasan": [{ start: 10 * 60, end: 12 * 60, course: "ME 301" }],
  "Karim Sheikh": [{ start: 17 * 60, end: 18 * 60, course: "EE 201" }],
}

const SAMPLE_SKILLS: Record<string, string[]> = {
  "Arman Hossain": ["Python", "ROS"],
  "Rahim Uddin": ["Python", "ROS"],
  "Tanvir Hasan": ["CAD"],
  "Karim Sheikh": ["PCB Design"],
}

function demoNowMinutes(): number {
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Dhaka", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date())
    return (Number(parts.find((p) => p.type === "hour")?.value ?? 12) % 24) * 60 + Number(parts.find((p) => p.type === "minute")?.value ?? 0)
  } catch {
    const d = new Date()
    return d.getHours() * 60 + d.getMinutes()
  }
}

function demoFormatTime(minutes: number): string {
  const h24 = Math.floor(minutes / 60) % 24
  const m = minutes % 60
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12
  return `${h12}:${String(m).padStart(2, "0")} ${h24 < 12 ? "AM" : "PM"}`
}

function demoFreeIntervals(name: string, now: number): { start: number; end: number }[] {
  const routines = [...(SAMPLE_ROUTINES[name] ?? [])].sort((a, b) => a.start - b.start)
  const free: { start: number; end: number }[] = []
  let cursor = 8 * 60
  for (const r of routines) {
    if (r.start > cursor) free.push({ start: cursor, end: r.start })
    cursor = Math.max(cursor, r.end)
  }
  if (cursor < 22 * 60) free.push({ start: cursor, end: 22 * 60 })
  return free.filter((i) => i.end > now || i.start >= now)
}

function demoAnswer(raw: string): string {
  const q = raw.toLowerCase()
  const names = Object.keys(SAMPLE_SKILLS)
  if (/\b(hi|hello|hey|good morning)\b/.test(q)) {
    return "Hi! This is a demo with sample data. Try: \"Who is free?\", \"What are Rahim's classes today?\" or \"Who is working on Sensor Calibration?\""
  }
  if (/\b(help|what can you do)\b/.test(q)) {
    return "I can answer availability, class-time, skill and task questions. Examples: \"Who is free?\", \"What are Rahim's free times today?\", \"Who has Python skill?\", \"Who is working on Sensor Calibration?\""
  }
  if (/\b(bye|goodbye|thanks)\b/.test(q)) {
    return "Goodbye! Sign in to chat with your real team."
  }
  // Task lookup
  if (/(working on|works on|assigned to|doing|responsible for)/.test(q)) {
    const task = SAMPLE_TASKS.find((t) => q.includes(t.title.toLowerCase()))
    if (task) return `"${task.title}": ${task.assignee} is working on it (${task.status}).`
    return `No task found matching that. Sample tasks: ${SAMPLE_TASKS.map((t) => `"${t.title}"`).join(", ")}.`
  }
  // Member skills
  const named = names.find((n) => q.includes(n.toLowerCase()) || q.includes(n.split(" ")[0].toLowerCase()))
  if (/(skill|know|good at)/.test(q) && named) {
    const skills = SAMPLE_SKILLS[named]
    if (/(does|have|know)/.test(q) && /python|ros|cad|pcb/.test(q)) {
      const skill = ["Python", "ROS", "CAD", "PCB Design"].find((s) => q.includes(s.toLowerCase()))
      return skills.some((s) => s.toLowerCase() === skill?.toLowerCase())
        ? `Yes, ${named} has ${skill} (approved).`
        : `No, ${named} does not have ${skill} approved.`
    }
    return skills.length > 0 ? `${named} has ${skills.length} approved skills: ${skills.join(", ")}.` : `${named} has no approved skills yet.`
  }
  // Skill members
  if (/(who has|who knows|members with|good at|find.*members)/.test(q)) {
    const skill = ["Python", "ROS", "CAD", "PCB Design"].find((s) => q.includes(s.toLowerCase()))
    if (skill) {
      const withSkill = names.filter((n) => SAMPLE_SKILLS[n].includes(skill))
      return withSkill.length > 0 ? `${withSkill.length} members have ${skill}: ${withSkill.join(", ")}.` : `No members have ${skill} approved yet.`
    }
    return "Which skill? Try Python, ROS, CAD or PCB Design."
  }
  // Meeting slots
  if (/meet/.test(q)) {
    return "Sample answer: Software and Mechanical can meet today from 4:00 PM - 6:00 PM (everyone free). Sign in to ask about your real team."
  }
  // Classes
  if (/class|routine|schedule|timetable/.test(q)) {
    if (!named) return "Whose classes? Try \"What are Rahim's classes today?\""
    const routines = [...(SAMPLE_ROUTINES[named] ?? [])].sort((a, b) => a.start - b.start)
    if (routines.length === 0) return `${named} has no classes today.`
    const lines = routines.map((r) => `- ${demoFormatTime(r.start)} - ${demoFormatTime(r.end)} (${r.course})`)
    return `${named}'s classes today:\n${lines.join("\n")}`
  }
  // Free times
  if (/free/.test(q)) {
    const now = demoNowMinutes()
    if (named) {
      const free = demoFreeIntervals(named, now)
      if (free.length === 0) return `${named} has no free time left today.`
      const lines = free.map((i) => `- ${demoFormatTime(i.start)} - ${demoFormatTime(i.end)}`)
      return `${named}'s free times today:\n${lines.join("\n")}`
    }
    const freeNow = names.filter((n) => demoFreeIntervals(n, now).some((i) => now >= i.start && now < i.end))
    if (freeNow.length === 0) return "No one is free right now (sample data)."
    return `${freeNow.length} people are free right now: ${freeNow.join(", ")}.`
  }
  return "Sorry, I didn't understand that. Try: \"Who is free?\", \"What are Rahim's classes today?\" or \"Who has Python skill?\""
}

function DemoChat({ onGetStarted }: { onGetStarted: () => void }) {
  const [messages, setMessages] = useState<{ role: "user" | "bot"; text: string }[]>([
    { role: "bot", text: "Hi! This is a demo of Buddy AI using sample data. Ask me something below." },
  ])
  const [input, setInput] = useState("")
  const scrollRef = useRef<HTMLDivElement>(null)

  // Scroll only the message box (never the page) when new messages arrive
  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages])

  const send = (text: string) => {
    const clean = text.trim()
    if (!clean) return
    setMessages((prev) => [...prev, { role: "user", text: clean }, { role: "bot", text: demoAnswer(clean) }])
    setInput("")
  }

  return (
    <div className="rounded-2xl border border-border bg-card/60 backdrop-blur-sm shadow-2xl overflow-hidden flex flex-col" style={{ height: 460 }}>
      <div className="flex items-center gap-2 px-4 py-3 border-b border-border">
        <MessageCircle size={15} className="text-primary" />
        <span className="text-xs font-semibold text-foreground">Buddy AI — demo</span>
        <Badge variant="secondary" className="text-[10px] font-mono ml-auto">Sample data</Badge>
      </div>
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-2.5">
        {messages.map((m, i) => (
          <div key={i} className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm whitespace-pre-line ${m.role === "user" ? "ml-auto bg-primary text-primary-foreground rounded-br-sm" : "bg-muted text-foreground rounded-bl-sm"}`}>
            {m.text}
          </div>
        ))}
      </div>
      <div className="px-3 pb-1 flex flex-wrap gap-1.5">
        {["Who is free?", "What are Rahim's classes today?", "Who has Python skill?", "Who is working on Sensor Calibration?"].map((ex) => (
          <button key={ex} onClick={() => send(ex)} className="text-[11px] px-2 py-1 rounded-full border border-border text-muted-foreground hover:text-foreground hover:border-primary/50 transition-colors">
            {ex}
          </button>
        ))}
      </div>
      <form className="p-3 flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); send(input) }}>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about availability, classes, skills, tasks…"
          className="flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary/60"
        />
        <button type="submit" aria-label="Send" className="w-8 h-8 rounded-lg bg-primary text-primary-foreground flex items-center justify-center shrink-0">
          <ArrowRight size={14} />
        </button>
      </form>
      <div className="px-4 pb-3">
        <button onClick={onGetStarted} className="text-[11px] font-medium text-primary hover:underline">
          Sign in to chat with your real team →
        </button>
      </div>
    </div>
  )
}

export function LandingPage({
  onGetStarted,
  onLogin
}: {
  onGetStarted: () => void;
  onLogin: () => void;
}) {
  const [now, setNow] = useState<Date>(new Date())

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date())
    }, 1000)
    return () => clearInterval(timer)
  }, [])

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col relative overflow-hidden">
      {/* Background Ambience */}
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          background: "radial-gradient(ellipse 800px 500px at 50% 20%, oklch(0.20 0.005 285 / 0.4) 0%, transparent 70%)",
        }}
      />
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          background: "radial-gradient(ellipse 600px 400px at 80% 80%, oklch(0.15 0.005 285 / 0.3) 0%, transparent 70%)",
        }}
      />

      {/* Navbar */}
      <nav className="relative z-10 w-full max-w-6xl mx-auto px-6 py-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-[12px] flex items-center justify-center"
            style={{ background: "oklch(0.98 0 0)", boxShadow: "0 4px 15px oklch(0 0 0 / 0.4)" }}
          >
            <Building2 size={20} style={{ color: "oklch(0.12 0.005 285)" }} />
          </div>
          <span className="text-xl font-bold tracking-tight text-foreground">RoverBuddiesKoi</span>
        </div>

        {/* Live Dhaka Clock in Navbar */}
        <div className="hidden md:flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-card/90 border border-primary/20 text-xs font-mono shadow-xs">
          <Clock size={15} className="text-primary animate-pulse shrink-0" />
          <span className="font-bold text-foreground text-xs sm:text-sm">{formatDhakaTime(now)}</span>
          <Badge variant="default" className="text-[10px] px-1 py-0 h-4 font-semibold hidden sm:inline-flex">
            BST
          </Badge>
          <span className="text-muted-foreground/60 hidden md:inline">· {formatDhakaDate(now)}</span>
        </div>

        <div className="flex items-center gap-2 sm:gap-4">
          <Button variant="ghost" className="hidden md:block text-muted-foreground hover:text-foreground text-xs sm:text-sm" onClick={onLogin}>
            Sign In
          </Button>
          <Button className="gap-2 text-xs sm:text-sm" onClick={onGetStarted}>
            Get Started <ArrowRight size={14} />
          </Button>
        </div>
      </nav>

      {/* Hero */}
      <header className="relative z-10 w-full max-w-6xl mx-auto px-6 pt-10 pb-16 grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
        <div className="text-left">
          <Badge variant="outline" className="mb-5 font-mono text-[11px] border-primary/30 text-primary bg-primary/5">
            Team availability, made simple
          </Badge>
          <h1 className="text-5xl md:text-6xl font-bold tracking-tight text-foreground leading-[1.08]">
            Know who is <span className="text-transparent bg-clip-text bg-gradient-to-r from-foreground to-muted-foreground">available</span> before you ask.
          </h1>
          <p className="text-lg text-muted-foreground mt-5 max-w-xl font-light leading-relaxed">
            RoverBuddies syncs everyone&rsquo;s class routines, shows who is free in
            real time, and helps managers plan meetings, tasks and skills — without
            a single &ldquo;are you free?&rdquo; message.
          </p>
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 mt-8">
            <Button size="lg" className="h-13 px-8 text-base gap-2 rounded-xl" onClick={onGetStarted}>
              Get Started <ArrowRight size={16} />
            </Button>
            <Button size="lg" variant="outline" className="h-13 px-8 text-base rounded-xl" onClick={onLogin}>
              Sign In to Account
            </Button>
          </div>
          <p className="text-xs text-muted-foreground mt-4 font-mono">Free for your team · Upload your routine and you are in</p>
        </div>

        {/* Sample preview of the real dashboard */}
        <div className="rounded-2xl border border-border bg-card/60 backdrop-blur-sm shadow-2xl overflow-hidden">
          <div className="flex items-center gap-2 px-4 py-3 border-b border-border">
            <span className="flex h-2 w-2 rounded-full bg-success animate-pulse"></span>
            <span className="text-xs font-semibold text-foreground">Live Availability</span>
            <Badge variant="secondary" className="text-[10px] font-mono ml-auto">Sample preview</Badge>
          </div>
          <div className="p-4 space-y-1.5">
            {SAMPLE_MEMBERS.map((m) => (
              <div key={m.name} className="flex items-center gap-3 rounded-xl border border-border bg-background/60 px-3.5 py-2.5">
                <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${m.dot}`} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-foreground truncate">{m.name}</p>
                  <p className="text-[11px] text-muted-foreground">{m.subteam}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-xs font-medium text-foreground">{m.status}</p>
                  <p className="text-[10px] text-muted-foreground font-mono">{m.until}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="px-4 pb-4">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">My Tasks</p>
            <div className="space-y-1.5">
              {SAMPLE_TASKS.map((t) => (
                <div key={t.title} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background/60 px-3.5 py-2">
                  <p className="text-xs font-medium text-foreground truncate">{t.title}</p>
                  <Badge variant={t.status === "In Progress" ? "warning" : "secondary"} className="text-[10px] shrink-0">{t.status}</Badge>
                </div>
              ))}
            </div>
            <p className="text-[10px] text-muted-foreground/60 mt-3 font-mono">This is a sample — sign in to see your real team.</p>
          </div>
        </div>
      </header>

      {/* How it works */}
      <section className="relative z-10 w-full max-w-6xl mx-auto px-6 py-14">
        <div className="text-center mb-10">
          <p className="text-xs font-mono uppercase tracking-widest text-primary mb-2">Getting started</p>
          <h2 className="text-3xl font-bold tracking-tight text-foreground">How it works</h2>
          <p className="text-muted-foreground mt-2">Three steps, and your team can coordinate.</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            {
              step: "01",
              icon: <MousePointerClick size={18} />,
              title: "Create your account",
              desc: "Sign up, pick your team and sub-team, and set your role — Member, Subteam Manager, Team Manager or Owner.",
            },
            {
              step: "02",
              icon: <UploadCloud size={18} />,
              title: "Upload your class routine",
              desc: "Add your weekly timetable (or upload the spreadsheet). The app calculates exactly when you are free and when you are in class.",
            },
            {
              step: "03",
              icon: <Signal size={18} />,
              title: "Coordinate in real time",
              desc: "See who is free right now, ask Buddy AI, plan meetings and track your tasks — all synced to Dhaka time.",
            },
          ].map((s) => (
            <div key={s.step} className="group relative rounded-2xl border border-border bg-card/40 backdrop-blur-sm p-6 text-left transition-all duration-300 hover:bg-card/80">
              <div className="flex items-center justify-between mb-4">
                <span className="text-4xl font-black font-mono text-primary/25 group-hover:text-primary/50 transition-colors">{s.step}</span>
                <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-primary/10 text-primary">
                  {s.icon}
                </div>
              </div>
              <h3 className="text-base font-semibold text-foreground">{s.title}</h3>
              <p className="text-sm text-muted-foreground mt-2 leading-relaxed">{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* What you can do */}
      <section className="relative z-10 w-full max-w-6xl mx-auto px-6 py-14">
        <div className="text-center mb-10">
          <p className="text-xs font-mono uppercase tracking-widest text-primary mb-2">Inside the app</p>
          <h2 className="text-3xl font-bold tracking-tight text-foreground">What you can do</h2>
          <p className="text-muted-foreground mt-2">Everything a rover team needs to stay in sync.</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[
            {
              icon: <LayoutDashboard size={18} />,
              title: "Live dashboard",
              desc: "Who is free, in class or free soon — updated in real time from everyone&rsquo;s routines, scoped to your role.",
            },
            {
              icon: <ListTodo size={18} />,
              title: "My Tasks",
              desc: "Your pending tasks on the dashboard, and a personal My Tasks page to update their status.",
            },
            {
              icon: <CalendarCheck size={18} />,
              title: "Meetings & Scheduler",
              desc: "Find common free slots for sub-teams and schedule meetings without the back-and-forth.",
            },
            {
              icon: <Sparkles size={18} />,
              title: "Skills, manager-approved",
              desc: "Request skills, and managers approve them before they show on your profile.",
            },
            {
              icon: <MessageCircle size={18} />,
              title: "Buddy AI assistant",
              desc: "Ask in plain words: &ldquo;Who is free after 3 PM?&rdquo;, &ldquo;What are Rahim&rsquo;s skills?&rdquo;, &ldquo;Who is working on Sensor Calibration?&rdquo;",
            },
            {
              icon: <Bug size={18} />,
              title: "Report Issue",
              desc: "Found a bug or have an idea? Submit it from anywhere — everyone can report, managers track it.",
            },
          ].map((f) => (
            <div key={f.title} className="rounded-2xl border border-border bg-card/40 backdrop-blur-sm p-6 text-left transition-all duration-300 hover:bg-card/80 hover:-translate-y-0.5">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-primary/10 text-primary mb-4">{f.icon}</div>
              <h3 className="text-base font-semibold text-foreground">{f.title}</h3>
              <p className="text-sm text-muted-foreground mt-2 leading-relaxed">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Try the assistant */}
      <section className="relative z-10 w-full max-w-6xl mx-auto px-6 py-14 grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
        <div className="text-left">
          <p className="text-xs font-mono uppercase tracking-widest text-primary mb-2">Try it live</p>
          <h2 className="text-3xl font-bold tracking-tight text-foreground">Chat with your team</h2>
          <p className="text-lg text-muted-foreground mt-4 leading-relaxed">
            Ask in plain words about availability, class times, skills and tasks —
            Buddy AI answers instantly, scoped to what you can see.
            This demo uses sample data; sign in to ask about your real team.
          </p>
          <ul className="mt-6 space-y-2.5 text-sm text-muted-foreground">
            {[
              "“Who is free after 3 PM today?”",
              "“What are Rahim's classes today?”",
              "“What are Rahim's class times this week?”",
              "“Who has Python skill?”",
              "“Who is working on Sensor Calibration?”",
            ].map((ex) => (
              <li key={ex} className="flex items-center gap-2">
                <CheckCircle2 size={14} className="text-primary shrink-0" />
                {ex}
              </li>
            ))}
          </ul>
          <Button size="lg" className="mt-8 h-12 px-8 text-base gap-2 rounded-xl" onClick={onGetStarted}>
            Get Started <ArrowRight size={16} />
          </Button>
        </div>
        <DemoChat onGetStarted={onGetStarted} />
      </section>

      {/* Roles */}
      <section className="relative z-10 w-full max-w-6xl mx-auto px-6 py-14">
        <div className="text-center mb-10">
          <p className="text-xs font-mono uppercase tracking-widest text-primary mb-2">Access levels</p>
          <h2 className="text-3xl font-bold tracking-tight text-foreground">Who is it for?</h2>
          <p className="text-muted-foreground mt-2">Each role sees the dashboard that matches its scope.</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <RoleFeatureCard
            title="Organization Owner"
            desc="Full org access — manage teams, roles & semesters."
            icon={<Building2 size={18} />}
            accent="oklch(0.60 0.20 15)"
            scope="All teams"
          />
          <RoleFeatureCard
            title="Team Manager"
            desc="Manage your assigned team and its subteams."
            icon={<LayoutDashboard size={18} />}
            accent="oklch(0.75 0.15 80)"
            scope="Team-scoped"
          />
          <RoleFeatureCard
            title="Subteam Manager"
            desc="Manage members and skills within your subteam."
            icon={<Search size={18} />}
            accent="oklch(0.65 0.15 150)"
            scope="Subteam-scoped"
          />
          <RoleFeatureCard
            title="Member"
            desc="Upload routine, request skills & find teammates."
            icon={<Zap size={18} />}
            accent="oklch(0.65 0 0)"
            scope="Own subteam"
          />
        </div>
      </section>

      {/* CTA band */}
      <section className="relative z-10 w-full max-w-6xl mx-auto px-6 pb-16">
        <div className="rounded-2xl border border-primary/25 bg-gradient-to-br from-card via-card to-primary/5 px-8 py-10 text-center">
          <h2 className="text-2xl font-bold tracking-tight text-foreground">Ready to coordinate your team?</h2>
          <p className="text-muted-foreground mt-2">Create your account, upload your routine, and see who is available.</p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mt-7">
            <Button size="lg" className="h-12 px-8 text-base gap-2 rounded-xl" onClick={onGetStarted}>
              Get Started <ArrowRight size={16} />
            </Button>
            <Button size="lg" variant="outline" className="h-12 px-8 text-base rounded-xl" onClick={onLogin}>
              Sign In to Account
            </Button>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="relative z-10 border-t border-border py-8 text-center text-sm text-muted-foreground font-mono">
        CAIR Lab · Robotics Division · RoverBuddiesKoi
      </footer>
    </div>
  )
}

function RoleFeatureCard({ title, desc, icon, accent, scope }: { title: string, desc: string, icon: React.ReactNode, accent: string, scope: string }) {
  return (
    <div
      className="group relative flex flex-col items-start p-6 rounded-2xl border bg-card/40 backdrop-blur-sm text-left transition-all duration-300 hover:bg-card/80 hover:-translate-y-1"
      style={{ borderColor: "var(--border)" }}
    >
      <div
        className="w-10 h-10 rounded-xl flex items-center justify-center mb-4 transition-transform duration-300 group-hover:scale-110"
        style={{ background: `color-mix(in oklch, ${accent} 20%, transparent)`, color: accent }}
      >
        {icon}
      </div>
      <h3 className="text-base font-semibold text-foreground">{title}</h3>
      <p className="text-sm text-muted-foreground mt-2 leading-relaxed flex-1">{desc}</p>

      <div className="mt-6 flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-secondary/50 border border-border/50 text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
        <CheckCircle2 size={12} style={{ color: accent }} />
        {scope}
      </div>

      {/* Accent glow on hover */}
      <div
        className="absolute inset-0 rounded-2xl opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity duration-300"
        style={{ boxShadow: `inset 0 0 0 1px ${accent}40` }}
      />
    </div>
  )
}
