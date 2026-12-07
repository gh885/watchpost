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
