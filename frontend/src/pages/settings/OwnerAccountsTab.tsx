import { useEffect, useMemo, useRef, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import { authApi, membersApi } from "@/lib/api"
import { useCachedQuery } from "@/lib/query-cache"
import { Loader2, Plus, Shield, UserCheck } from "lucide-react"

type ExistingMember = {
  id: string
  name: string
  email: string
  roleCode?: string
  role?: string
}

export function OrganizationOwnersCard() {
  const ownersQuery = useCachedQuery("owners", () => authApi.getOrganizationOwners())
  const membersQuery = useCachedQuery("members", () => membersApi.getMembers())
  const owners: any[] = Array.isArray(ownersQuery.data) ? ownersQuery.data : []
  const members: ExistingMember[] = Array.isArray(membersQuery.data) ? membersQuery.data : []

  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [selectedMember, setSelectedMember] = useState<ExistingMember | null>(null)
  const [emailFocused, setEmailFocused] = useState(false)
  const blurTimeout = useRef<number | null>(null)

  const loadOwners = () => ownersQuery.refresh()

  useEffect(() => {
    return () => {
      if (blurTimeout.current) window.clearTimeout(blurTimeout.current)
    }
  }, [])

  const emailQuery = email.trim().toLowerCase()
  const memberMatches = useMemo(() => {
    if (!emailQuery || selectedMember) return []
    return members
      .filter((m) => m.roleCode !== "ORG_OWNER" && m.role !== "Organization Owner")
      .filter((m) => {
        const memberEmail = String(m.email || "").toLowerCase()
        const memberName = String(m.name || "").toLowerCase()
        return memberEmail.includes(emailQuery) || memberName.includes(emailQuery)
      })
      .slice(0, 6)
  }, [emailQuery, members, selectedMember])

  function selectMember(member: ExistingMember) {
    setSelectedMember(member)
    setName(member.name || "")
    setEmail(member.email || "")
    setPassword("")
    setError(null)
  }

  function handleEmailChange(value: string) {
    setEmail(value)
    if (selectedMember && value.trim().toLowerCase() !== String(selectedMember.email || "").toLowerCase()) {
      if (name === selectedMember.name) setName("")
      setSelectedMember(null)
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setSuccess(null)

    if (selectedMember) {
      setBusy(true)
      try {
        await authApi.createOrganizationOwner({ existingUserId: selectedMember.id })
        setName("")
        setEmail("")
        setPassword("")
        setSelectedMember(null)
        setSuccess(`${selectedMember.name} was promoted to Organization Owner.`)
        loadOwners()
        membersQuery.refresh()
      } catch (err: any) {
        setError(err.message || "Failed to promote member.")
      } finally {
        setBusy(false)
      }
      return
    }

    if (!name.trim() || !email.trim() || !password.trim()) {
      setError("Name, email, and password are required.")
      return
    }
    setBusy(true)
    try {
      await authApi.createOrganizationOwner({
        name: name.trim(),
        email: email.trim(),
        password: password.trim(),
      })
      setName("")
      setEmail("")
      setPassword("")
      setSuccess("Organization owner account created.")
      loadOwners()
      membersQuery.refresh()
    } catch (err: any) {
      setError(err.message || "Failed to create organization owner.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Organization Owners</CardTitle>
        <CardDescription>
          Create additional Organization Owner accounts or promote an existing member by selecting their email. They receive full organization access.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          {owners.length === 0 ? (
            <p className="text-xs text-muted-foreground">No owners found.</p>
          ) : owners.map(owner => (
            <div key={owner.id} className="flex items-center gap-3 rounded-lg border border-border px-3 py-2">
              <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center">
                <Shield size={13} className="text-primary" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-foreground truncate">{owner.name}</p>
                <p className="text-[11px] text-muted-foreground font-mono truncate">{owner.email}</p>
              </div>
              <Badge variant="secondary" className="text-[10px]">Owner</Badge>
            </div>
          ))}
        </div>

        <Separator />

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Full Name</label>
              <Input
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="Owner name"
                readOnly={!!selectedMember}
                className={selectedMember ? "bg-muted/40" : undefined}
              />
            </div>
            <div className="space-y-1.5 relative">
              <label className="text-xs font-medium text-muted-foreground">Email</label>
              <Input
                type="email"
                value={email}
                onChange={e => handleEmailChange(e.target.value)}
                onFocus={() => {
                  if (blurTimeout.current) window.clearTimeout(blurTimeout.current)
                  setEmailFocused(true)
                }}
                onBlur={() => {
                  blurTimeout.current = window.setTimeout(() => setEmailFocused(false), 120)
                }}
                placeholder="Search member email or enter new email"
                autoComplete="off"
              />
              {emailFocused && memberMatches.length > 0 && (
                <div className="absolute z-20 mt-1 w-full rounded-md border border-border bg-popover shadow-md overflow-hidden">
                  {memberMatches.map((member) => (
                    <button
                      key={member.id}
                      type="button"
                      className="w-full px-3 py-2 text-left hover:bg-accent transition-colors"
                      onMouseDown={(e) => {
                        e.preventDefault()
                        selectMember(member)
                      }}
                    >
                      <p className="text-xs font-medium text-foreground truncate">{member.name}</p>
                      <p className="text-[11px] text-muted-foreground font-mono truncate">{member.email}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {selectedMember ? (
            <div className="flex items-start gap-2 rounded-md border border-primary/20 bg-primary/5 px-3 py-2">
              <UserCheck size={14} className="text-primary mt-0.5 shrink-0" />
              <p className="text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{selectedMember.name}</span> is an existing member. Creating this owner account will promote them to Organization Owner.
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Temporary Password</label>
              <Input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="At least 6 characters" />
            </div>
          )}

          {error && <p className="text-xs text-destructive">{error}</p>}
          {success && <p className="text-xs text-success">{success}</p>}
          <div className="flex justify-end">
            <Button type="submit" size="sm" className="gap-1.5" disabled={busy}>
              {busy ? (
                <><Loader2 size={13} className="animate-spin" />{selectedMember ? "Promoting…" : "Creating…"}</>
              ) : (
                <><Plus size={13} />{selectedMember ? "Promote to Owner" : "Create Owner"}</>
              )}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}
