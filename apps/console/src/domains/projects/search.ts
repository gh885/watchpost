import { useNavigate } from "@tanstack/react-router"
import type { ProjectListItem } from "@watchpost/contract"
import { useEffect } from "react"

export function parseProjectId(value: unknown): string | undefined {
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) return String(value)
  return typeof value === "string" && value !== "" ? value : undefined
}

export function parseProjectSearch(search: Record<string, unknown>): {
  readonly projectId?: string
} {
  const projectId = parseProjectId(search.projectId)
  return projectId === undefined ? {} : { projectId }
}

export function parseSourceMapsSearch(search: Record<string, unknown>): {
  readonly query?: string
} {
  return typeof search.query === "string" && search.query !== "" ? { query: search.query } : {}
}

export function useSyncDefaultProject(projectId?: string, project?: ProjectListItem) {
  const navigate = useNavigate({ from: "/" })
  useEffect(() => {
    if (projectId !== undefined || project === undefined) return
    void navigate({ search: (prev) => ({ ...prev, projectId: project.projectId }), replace: true })
  }, [projectId, project, navigate])
}
