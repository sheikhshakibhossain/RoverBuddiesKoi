import { projectsApi } from "@/lib/api"

export async function fetchProjectsAndTasks() {
  const [p, t] = await Promise.all([projectsApi.getProjects(), projectsApi.getAllTasks()])
  if (!Array.isArray(p) || !Array.isArray(t)) throw new Error("Could not load projects and tasks from the database.")
  return { p, t }
}
