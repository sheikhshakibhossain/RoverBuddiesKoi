import { useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { issuesApi } from "@/lib/api"
import { useCachedQuery } from "@/lib/query-cache"
import { useUser } from "@/lib/user-context"
import { Bug } from "lucide-react"

const CATEGORIES = ["Bug", "Feature Request", "UI/UX", "Other"]
const SEVERITIES = ["Low", "Medium", "High"]
const STATUSES = ["Open", "In Progress", "Resolved"]

const SEVERITY_VARIANT: Record<string, "secondary" | "warning" | "destructive"> = {
  Low: "secondary",
  Medium: "warning",
  High: "destructive",
}

const STATUS_VARIANT: Record<string, "secondary" | "warning" | "success"> = {
  Open: "secondary",
  "In Progress": "warning",
  Resolved: "success",
}

export function ReportIssuePage() {
  const user = useUser()
  const isManager = user.role === "org-owner" || user.role === "team-manager" || user.role === "subteam-manager"
  const issuesQuery = useCachedQuery("issues", () => issuesApi.list())
  const issues: any[] = Array.isArray(issuesQuery.data) ? issuesQuery.data : []

  const [title, setTitle] = useState("")
  const [category, setCategory] = useState("Bug")
  const [severity, setSeverity] = useState("Medium")
  const [page, setPage] = useState("")
  const [description, setDescription] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [rowError, setRowError] = useState<string | null>(null)
  const [savingId, setSavingId] = useState<string | null>(null)

  const counts = {
    open: issues.filter((i) => i.status === "Open").length,
    inProgress: issues.filter((i) => i.status === "In Progress").length,
    resolved: issues.filter((i) => i.status === "Resolved").length,
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError(null)
    setSuccess(null)
    if (title.trim().length < 3) {
      setFormError("Please give the issue a short title (min 3 characters).")
      return
    }
    if (description.trim().length < 10) {
      setFormError("Please describe the issue in at least 10 characters.")
      return
    }
    setSubmitting(true)
    try {
      await issuesApi.create({ title: title.trim(), category, description: description.trim(), severity, page: page.trim() })
      setTitle("")
      setPage("")
      setDescription("")
      setCategory("Bug")
      setSeverity("Medium")
      setSuccess("Thank you! Your report was submitted.")
      issuesQuery.refresh()
    } catch (err: any) {
      setFormError(err?.message || "Could not submit the report.")
    } finally {
      setSubmitting(false)
    }
  }

  const changeStatus = async (id: string, status: string) => {
    setSavingId(id)
    setRowError(null)
    try {
      await issuesApi.updateStatus(id, status)
      issuesQuery.refresh()
    } catch (err: any) {
      setRowError(err?.message || "Could not update the status.")
    } finally {
      setSavingId(null)
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Report an Issue</h1>
        <p className="text-muted-foreground text-sm mt-0.5">
          Found a bug, something not working, or have a feature idea? Tell us here — everyone can submit.
        </p>
      </div>

      {/* Overview */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: "Open", value: counts.open },
          { label: "In Progress", value: counts.inProgress },
          { label: "Resolved", value: counts.resolved },
        ].map((s) => (
          <Card key={s.label}>
            <CardContent className="p-3.5">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{s.label}</p>
              <p className="text-2xl font-black font-mono text-foreground mt-0.5">{s.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Bug size={15} className="text-warning" /> New Report
          </CardTitle>
          <CardDescription className="text-xs mt-0.5">Reports are saved to the database and tracked by the team.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <label htmlFor="issue-title" className="text-xs font-medium text-muted-foreground">Title *</label>
                <Input
                  id="issue-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Dashboard does not load on mobile"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">Type</label>
                  <Select value={category} onValueChange={setCategory}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">Severity</label>
                  <Select value={severity} onValueChange={setSeverity}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {SEVERITIES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="issue-page" className="text-xs font-medium text-muted-foreground">Related feature / page (optional)</label>
              <Input
                id="issue-page"
                value={page}
                onChange={(e) => setPage(e.target.value)}
                placeholder="e.g. My Space, Scheduler, Heatmap"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="issue-desc" className="text-xs font-medium text-muted-foreground">Description *</label>
              <textarea
                id="issue-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={4}
                placeholder="What did you expect, and what actually happened? Include steps to reproduce if you can."
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary/60 placeholder:text-muted-foreground/60 resize-y"
              />
            </div>
            {formError && (
              <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-xs text-destructive">{formError}</div>
            )}
            {success && (
              <div className="rounded-xl border border-success/30 bg-success/5 px-3.5 py-2.5 text-xs text-success">{success}</div>
            )}
            <div className="flex items-center gap-2">
              <Button type="submit" size="sm" disabled={submitting}>
                {submitting ? "Submitting…" : "Submit Report"}
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => issuesQuery.refresh()}>Refresh</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">{isManager ? "All Reports" : "My Reports"}</CardTitle>
          <CardDescription className="text-xs mt-0.5">
            {isManager ? "Reports from your team. Update a status to mark progress." : "Reports you submitted and their status."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {rowError && (
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-xs text-destructive">{rowError}</div>
          )}
          {issuesQuery.loading && issues.length === 0 ? (
            <p className="text-sm text-muted-foreground animate-pulse text-center py-8">Loading reports…</p>
          ) : issues.length === 0 ? (
            <div className="text-center py-10">
              <Bug size={28} className="mx-auto mb-2 text-muted-foreground/30" />
              <p className="text-sm font-medium text-foreground">No reports yet</p>
              <p className="text-xs text-muted-foreground mt-1">Submitted reports will appear here.</p>
            </div>
          ) : (
            issues.map((i) => (
              <div key={i.id} className="rounded-xl border border-border bg-card px-4 py-3 space-y-1.5">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-semibold text-foreground">{i.title}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {i.reporterName} · {new Date(i.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                      {i.page ? ` · ${i.page}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Badge variant="secondary" className="text-[10px]">{i.category}</Badge>
                    <Badge variant={SEVERITY_VARIANT[i.severity] ?? "secondary"} className="text-[10px]">{i.severity}</Badge>
                    {isManager ? (
                      <Select value={i.status} onValueChange={(v) => changeStatus(i.id, v)} disabled={savingId === i.id}>
                        <SelectTrigger className="h-7 w-32 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    ) : (
                      <Badge variant={STATUS_VARIANT[i.status] ?? "secondary"} className="text-[10px]">{i.status}</Badge>
                    )}
                  </div>
                </div>
                <p className="text-xs text-muted-foreground whitespace-pre-line">{i.description}</p>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  )
}
