import { getNeonAccessToken, neonSignOut } from "@/lib/neon-auth"
import { invalidateAll } from "@/lib/query-cache"

function resolveApiBaseUrl(): string {
  // In the browser, check if running on a remote host (e.g. *.vercel.app, mobile client, WAN domain)
  if (typeof window !== "undefined") {
    const host = window.location.hostname
    const isLocalhost = host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0"

    // When deployed or accessed remotely (mobile network, cellular data, Vercel),
    // always use relative path "" so Vercel rewrites forward /api calls securely over HTTPS.
    if (!isLocalhost) {
      const explicit = import.meta.env.VITE_API_BASE_URL
      if (explicit && explicit.startsWith("https://") && !explicit.includes("localhost")) {
        return explicit.replace(/\/$/, "")
      }
      return ""
    }
  }

  // Local development fallback
  const envUrl = import.meta.env.VITE_API_BASE_URL
  if (envUrl && typeof envUrl === "string" && envUrl.trim() !== "") {
    return envUrl.trim().replace(/\/$/, "")
  }

  // In dev, empty string lets Vite proxy forward /api to port 5000
  return ""
}

export const API_BASE_URL = resolveApiBaseUrl()

export async function fetchApi<T = any>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const url = `${API_BASE_URL}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`
  const token = await getNeonAccessToken()

  const headers = new Headers(options.headers || {})
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`)
  }

  if (!headers.has("Content-Type") && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json")
  }

  let res: Response
  try {
    res = await fetch(url, { ...options, headers })
  } catch (fetchErr: any) {
    // Graceful handling of network connection failure
    const msg = fetchErr?.message || ""
    if (msg.includes("fetch") || fetchErr.name === "TypeError") {
      throw new Error(
        `Unable to reach backend server at ${API_BASE_URL || window.location.origin}. Please ensure the backend is running.`
      )
    }
    throw fetchErr
  }

  // The Neon JWT may have expired: fetch a fresh one and retry once
  if (res.status === 401 && token) {
    const fresh = await getNeonAccessToken(true)
    if (fresh) {
      headers.set("Authorization", `Bearer ${fresh}`)
      try {
        res = await fetch(url, { ...options, headers })
      } catch {
        throw new Error("Unable to connect to the backend server. Please ensure the backend is running.")
      }
    }
  }

  const data = await res.json().catch(() => ({}))

  if (res.status === 403 && /blocked/i.test(String(data.error || data.message || ""))) {
    // Blocked by a manager: remember it so the app shows the banned screen
    // (instead of silently logging the user out to the landing page).
    localStorage.setItem("rb_banned", "1")
    localStorage.removeItem("userSession")
    window.dispatchEvent(new Event("rb:account-blocked"))
    window.location.reload()
  }

  if (!res.ok) {
    const error = new Error(data.error || data.message || `Request failed with status ${res.status}`) as Error & {
      status?: number
      data?: any
    }
    error.status = res.status
    error.data = data
    throw error
  }

  if ((options.method || "GET").toUpperCase() !== "GET") invalidateAll()
  return data as T
}

// ─── API Domain Clients ───────────────────────────────────────────────────────

export const authApi = {
  getMe: async () => {
    return fetchApi<any>("/api/auth/me")
  },

  completeOnboarding: async (data: {
    name?: string
    universityEmail?: string
    universityId?: string
    batch?: string
    dateOfBirth?: string
    whatsapp?: string
    role?: string
    teamName?: string
    subteamNames?: string[]
  }) => {
    const res = await fetchApi<{ message: string; user: any }>("/api/auth/onboarding", {
      method: "PUT",
      body: JSON.stringify(data),
    })
    return res.user
  },

  updateProfile: async (data: {
    name?: string
    email?: string
    whatsapp?: string
    batch?: string
    team?: string
    teamName?: string
    subteam?: string
    subteamNames?: string[]
    universityEmail?: string
    universityId?: string
    dateOfBirth?: string
  }) => {
    const res = await fetchApi<{ message: string; user: any }>("/api/auth/me", {
      method: "PUT",
      body: JSON.stringify(data),
    })
    return res.user
  },

  logout: async () => {
    await neonSignOut()
  },

  deleteAccount: async () => {
    await fetchApi("/api/auth/me", { method: "DELETE" })
    await neonSignOut()
  },

  getOrganizationOwners: async () => {
    return fetchApi<any[]>("/api/auth/organization-owners")
  },

  createOrganizationOwner: async (data: { name?: string; email?: string; password?: string; whatsapp?: string; existingUserId?: string }) => {
    return fetchApi<{ message: string; user: any }>("/api/auth/organization-owners", {
      method: "POST",
      body: JSON.stringify(data),
    })
  },
}

export const membersApi = {
  getPendingApprovals: async () => fetchApi<any[]>("/api/members/pending-approvals"),
  approveMember: async (id: string) => fetchApi<any>(`/api/members/${id}/approve`, { method: "PUT" }),
  rejectMember: async (id: string) => fetchApi<any>(`/api/members/${id}/reject`, { method: "PUT" }),
  deleteMember: async (id: string) => fetchApi<any>(`/api/members/${id}`, { method: "DELETE" }),

  getMembers: async (filters: Record<string, string> = {}) => {
    const query = new URLSearchParams(filters).toString()
    return fetchApi<any[]>(`/api/members?${query}`)
  },

  getMemberById: async (id: string) => {
    return fetchApi<any>(`/api/members/${id}`)
  },

  getPendingRoles: async () => {
    return fetchApi<any[]>("/api/members/pending-roles")
  },

  updateRole: async (id: string, action: "approve" | "reject") => {
    return fetchApi(`/api/members/${id}/role`, {
      method: "PUT",
      body: JSON.stringify({ action })
    })
  },

  setAccess: async (id: string, blocked: boolean) => {
    return fetchApi<{ id: string; isBlocked: boolean }>(`/api/members/${id}/access`, {
      method: "PUT",
      body: JSON.stringify({ blocked }),
    })
  },

  assignMember: async (
    id: string,
    data: { teamId: string; subteamId?: string | null; role: "MEMBER" | "SUBTEAM_MANAGER" | "TEAM_MANAGER" }
  ) => {
    return fetchApi<{ message: string; user: any }>(`/api/members/${id}/assign`, {
      method: "PUT",
      body: JSON.stringify(data),
    })
  },
}

export const notificationsApi = {
  list: async () => fetchApi<{
    items: any[]
    unread: number
    summary?: {
      taskStatusChanges24h: number
      newTaskAssignments24h: number
      pendingMemberRequests: number
      pendingSkillRequests: number
    } | null
  }>("/api/notifications"),
  markRead: async (id: string) => fetchApi<any>(`/api/notifications/${id}/read`, { method: "PUT" }),
  markAllRead: async () => fetchApi<any>("/api/notifications/read-all", { method: "PUT" }),
}

export const teamsApi = {
  // Public teams & subteams list used by registration
  getPublicTeams: async () => {
    return fetchApi<any[]>("/api/teams/public")
  },
  // Returns teams with subteams for this user's scope
  getTeams: async () => {
    return fetchApi<any[]>("/api/teams")
  },
  // Returns {batches: string[], skills: {id,name,category}[]}
  getOrgMeta: async () => {
    return fetchApi<{ batches: string[]; skills: { id: string; name: string; category: string }[] }>(
      "/api/teams/meta"
    )
  },
  createTeam: async (name: string, description?: string) => {
    return fetchApi<any>("/api/teams", {
      method: "POST",
      body: JSON.stringify({ name, description }),
    })
  },
  updateTeam: async (id: string, name: string, description?: string) => {
    return fetchApi<any>(`/api/teams/${id}`, {
      method: "PUT",
      body: JSON.stringify({ name, description }),
    })
  },
  deleteTeam: async (id: string) => {
    return fetchApi<any>(`/api/teams/${id}`, { method: "DELETE" })
  },
  createSubteam: async (teamId: string, name: string) => {
    return fetchApi<any>(`/api/teams/${teamId}/subteams`, {
      method: "POST",
      body: JSON.stringify({ name }),
    })
  },
  updateSubteam: async (teamId: string, id: string, name: string) => {
    return fetchApi<any>(`/api/teams/${teamId}/subteams/${id}`, {
      method: "PUT",
      body: JSON.stringify({ name }),
    })
  },
  deleteSubteam: async (teamId: string, id: string) => {
    return fetchApi<any>(`/api/teams/${teamId}/subteams/${id}`, { method: "DELETE" })
  },
}

export const routinesApi = {
  uploadRoutine: async (file: File) => {
    const formData = new FormData()
    formData.append("file", file)
    return fetchApi<any>("/api/routines/upload", {
      method: "POST",
      body: formData,
    })
  },
  getMyRoutine: async () => {
    return fetchApi<any[]>("/api/routines/me")
  },
  addCustomSlot: async (slot: { day: string; startTime: string; endTime: string; course: string; room?: string }) => {
    return fetchApi<any>("/api/routines/custom-slot", {
      method: "POST",
      body: JSON.stringify(slot),
    })
  },
  deleteSlot: async (id: string) => {
    return fetchApi<any>(`/api/routines/slot/${id}`, {
      method: "DELETE",
    })
  },
  updateSlot: async (id: string, data: { day?: string; startTime?: string; endTime?: string; course?: string; room?: string }) => {
    return fetchApi<any>(`/api/routines/slot/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    })
  },
}

export const skillsApi = {
  getSkillsCatalog: async () => {
    return fetchApi<{ catalog: any[]; mySkills: any[] }>("/api/skills")
  },

  requestSkill: async (skillName: string, category?: string) => {
    return fetchApi("/api/skills/request", {
      method: "POST",
      body: JSON.stringify({ skillName, category }),
    })
  },

  createSkill: async (name: string, category: string = "General") => {
    return fetchApi<{ message: string; skill: any }>("/api/skills/create", {
      method: "POST",
      body: JSON.stringify({ name, category }),
    })
  },

  getPendingSkills: async () => {
    return fetchApi<any[]>("/api/skills/pending")
  },

  approveSkill: async (id: string) => {
    return fetchApi(`/api/skills/${id}/approve`, { method: "PUT" })
  },

  rejectSkill: async (id: string) => {
    return fetchApi(`/api/skills/${id}/reject`, { method: "PUT" })
  },
}

// Bug / feature reports (submittable by everyone, status managed by managers)
export const issuesApi = {
  list: () => fetchApi<any[]>("/api/issues"),

  create: (data: { title: string; category?: string; description: string; severity?: string; page?: string }) =>
    fetchApi<any>("/api/issues", { method: "POST", body: JSON.stringify(data) }),

  updateStatus: (id: string, status: string) =>
    fetchApi<any>(`/api/issues/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) }),
}

// Read-only rule-based team assistant (node-nlp, no AI APIs)
export const chatApi = {
  send: (message: string) =>
    fetchApi<{ reply: string; intent: string; confidence: number }>("/api/chat", {
      method: "POST",
      body: JSON.stringify({ message }),
    }),
}

export const heatmapApi = {
  // Live computed heatmap
  getHeatmap: async (params: Record<string, string> = {}) => {
    const query = new URLSearchParams(params).toString()
    return fetchApi<any>(`/api/heatmap?${query}`)
  },
  // Historical snapshots (last 14)
  getSnapshots: async () => {
    return fetchApi<any[]>("/api/heatmap/snapshots")
  },
  // Member-level availability grid with team/subteam statistics (server-scoped)
  getMemberHeatmap: async (params: Record<string, string> = {}) => {
    const query = new URLSearchParams(params).toString()
    return fetchApi<any>(`/api/heatmap/members${query ? `?${query}` : ""}`)
  },
  // Manually trigger a snapshot (Org Owner only)
  computeSnapshot: async () => {
    return fetchApi<any>("/api/heatmap/compute", { method: "POST" })
  },
}

export const aiApi = {
  sendChatMessage: async (message: string) => {
    return fetchApi<{ reply: string; members?: any[]; meta?: string }>("/api/ai/chat", {
      method: "POST",
      body: JSON.stringify({ message }),
    })
  },
}

// ─── Projects & Tasks API ─────────────────────────────────────────────────────

export const projectsApi = {
  // ── Projects ──────────────────────────────────────────────────────────────
  getProjects: () =>
    fetchApi<any[]>("/api/projects"),

  createProject: (data: { name: string; description?: string; color?: string; teamId?: string }) =>
    fetchApi<any>("/api/projects", { method: "POST", body: JSON.stringify(data) }),

  updateProject: (id: string, data: { name?: string; description?: string; color?: string }) =>
    fetchApi<any>(`/api/projects/${id}`, { method: "PUT", body: JSON.stringify(data) }),

  deleteProject: (id: string) =>
    fetchApi<any>(`/api/projects/${id}`, { method: "DELETE" }),

  // ── Tasks ──────────────────────────────────────────────────────────────────
  getAllTasks: () =>
    fetchApi<any[]>("/api/projects/tasks/all"),

  getProjectTasks: (projectId: string) =>
    fetchApi<any[]>(`/api/projects/${projectId}/tasks`),

  getAssignOptions: () =>
    fetchApi<{
      members: { id: string; name: string; teamId?: string | null; subteamIds: string[] }[]
      subteams: { id: string; name: string; teamId: string; teamName: string }[]
      lockedSubteamIds?: string[]
    }>("/api/projects/assign-options"),

  createTask: (
    projectId: string,
    data: {
      title: string; description?: string; status?: string; priority?: string
      assigneeId?: string | null; assignedSubteamId?: string | null; subteamId?: string | null
      assigneeIds?: string[]; assignedSubteamIds?: string[]
      assigneeLabel?: string; due?: string; tags?: string[]
    }
  ) =>
    fetchApi<any>(`/api/projects/${projectId}/tasks`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updateTask: (
    taskId: string,
    data: {
      title?: string; description?: string; status?: string; priority?: string
      assigneeId?: string | null; assignedSubteamId?: string | null
      assigneeIds?: string[]; assignedSubteamIds?: string[]
      assigneeLabel?: string; due?: string; tags?: string[]
    }
  ) =>
    fetchApi<any>(`/api/projects/tasks/${taskId}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  deleteTask: (taskId: string) =>
    fetchApi<any>(`/api/projects/tasks/${taskId}`, { method: "DELETE" }),
}


export const meetingsApi = {
  getMeetings: () =>
    fetchApi<any[]>("/api/meetings"),

  createMeeting: (data: {
    title: string
    teamId: string
    subteamId?: string | null
    day: string
    startTime: string
    endTime: string
    attendeeCount?: number
  }) =>
    fetchApi<any>("/api/meetings", { method: "POST", body: JSON.stringify(data) }),
}

// ─── Announcements ───────────────────────────────────────────────────────────

export const announcementsApi = {
  list: () => fetchApi<any[]>("/api/announcements"),

  create: (data: {
    title: string; message: string; date?: string; startTime?: string; endTime?: string
    teamId?: string | null; subteamId?: string | null
  }) => fetchApi<any>("/api/announcements", { method: "POST", body: JSON.stringify(data) }),

  update: (id: string, data: Partial<{ title: string; message: string; date: string; startTime: string; endTime: string }>) =>
    fetchApi<any>(`/api/announcements/${id}`, { method: "PUT", body: JSON.stringify(data) }),

  remove: (id: string) => fetchApi<any>(`/api/announcements/${id}`, { method: "DELETE" }),
}

// ─── Team events (campus / outside events) ───────────────────────────────────

export type EventDateInput = { date: string; startTime?: string; endTime?: string }

export const eventsApi = {
  list: () => fetchApi<any[]>("/api/events"),

  create: (data: {
    name: string; dates: EventDateInput[]; location: string; description?: string
    checkinDeadline?: string | null; allowCheckin?: boolean; memberIds?: string[]
    teamId?: string | null; subteamId?: string | null
  }) => fetchApi<any>("/api/events", { method: "POST", body: JSON.stringify(data) }),

  update: (id: string, data: Partial<{
    name: string; dates: EventDateInput[]; location: string; description: string
    checkinDeadline: string | null; allowCheckin: boolean; memberIds: string[]
  }>) => fetchApi<any>(`/api/events/${id}`, { method: "PUT", body: JSON.stringify(data) }),

  remove: (id: string) => fetchApi<any>(`/api/events/${id}`, { method: "DELETE" }),

  checkin: (id: string, status: "GOING" | "DECLINED") =>
    fetchApi<{ ok: boolean; status: string }>(`/api/events/${id}/checkin`, {
      method: "POST",
      body: JSON.stringify({ status }),
    }),
}

// ─── Academic calendar, trimesters & exam routines ───────────────────────────

export const academicApi = {
  getOverview: () => fetchApi<{
    activeSemester: any | null
    semesters: any[]
    events: any[]
    myExams: any[]
    canManage: boolean
  }>("/api/academic"),

  getMyExams: () => fetchApi<any[]>("/api/academic/exams/me"),

  uploadExamRoutine: (file: File, examType = "MIDTERM") => {
    const formData = new FormData()
    formData.append("file", file)
    formData.append("examType", examType)
    return fetchApi<{ message: string; inserted: number; members: number; unmatched: string[] }>(
      "/api/academic/exams/upload",
      { method: "POST", body: formData }
    )
  },

  createTrimester: (data: { name: string; startDate: string; endDate: string; routineDeadline?: string }) =>
    fetchApi<any>("/api/academic/trimesters", { method: "POST", body: JSON.stringify(data) }),

  updateTrimester: (id: string, data: { name?: string; startDate?: string; endDate?: string; routineDeadline?: string }) =>
    fetchApi<any>(`/api/academic/trimesters/${id}`, { method: "PUT", body: JSON.stringify(data) }),

  activateTrimester: (id: string) =>
    fetchApi<any>(`/api/academic/trimesters/${id}/activate`, { method: "POST" }),

  createEvent: (data: { title: string; description?: string; category?: string; startDate: string; endDate?: string; startTime?: string; endTime?: string }) =>
    fetchApi<any>("/api/academic/events", { method: "POST", body: JSON.stringify(data) }),

  updateEvent: (id: string, data: Partial<{ title: string; description: string; category: string; startDate: string; endDate: string; startTime: string; endTime: string }>) =>
    fetchApi<any>(`/api/academic/events/${id}`, { method: "PUT", body: JSON.stringify(data) }),

  removeEvent: (id: string) => fetchApi<any>(`/api/academic/events/${id}`, { method: "DELETE" }),

  autoSchedule: () => fetchApi<any[]>("/api/academic/auto-schedule", { method: "POST" }),
}

// ─── Developer console (CRM + Calendar) ──────────────────────────────────────

export const devApi = {
  getStats: () => fetchApi<{
    users: number; teams: number; semesters: number; announcements: number; events: number; issues: number
  }>("/api/dev/stats"),

  getUsers: (filters: Record<string, string> = {}) => {
    const query = new URLSearchParams(filters).toString()
    return fetchApi<any[]>(`/api/dev/users${query ? `?${query}` : ""}`)
  },

  updateUser: (id: string, data: Partial<{
    name: string; email: string; whatsapp: string; batch: string
    universityEmail: string; universityId: string; role: string
    approvalStatus: string; isBlocked: boolean; teamId: string | null; subteamIds: string[]
  }>) => fetchApi<any>(`/api/dev/users/${id}`, { method: "PATCH", body: JSON.stringify(data) }),

  deleteUser: (id: string) => fetchApi<any>(`/api/dev/users/${id}`, { method: "DELETE" }),

  resetPassword: (id: string) =>
    fetchApi<{ ok: boolean; message: string }>(`/api/dev/users/${id}/reset-password`, { method: "POST" }),

  promoteToDev: (id: string) =>
    fetchApi<any>(`/api/dev/users/${id}/promote-dev`, { method: "POST" }),
}
