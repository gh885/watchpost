import { InvalidError } from "@watchpost/failure"
import type { ProjectSummary } from "@watchpost/projects"
import { ProjectStore } from "@watchpost/projects/db"
import type { OrganizationId, ProjectId } from "@watchpost/wire"
import { Effect } from "effect"

export const matchProjectReferences = Effect.fnUntraced(function* (
  available: readonly Pick<ProjectSummary, "projectId" | "slug">[],
  requested: readonly string[],
  onMissing: (reference: string) => string,
) {
  const resolved: ProjectId[] = []
  for (const reference of requested) {
    const found = available.find(
      (project) => project.projectId === reference || project.slug === reference,
    )
    if (found === undefined) return yield* new InvalidError({ reason: onMissing(reference) })
    if (!resolved.includes(found.projectId)) resolved.push(found.projectId)
  }
  return resolved
})

export const resolveOrganizationProjects = Effect.fn("sentry.resolveOrganizationProjects")(
  function* (organizationId: OrganizationId, requested: readonly string[]) {
    const available = yield* ProjectStore.use((projects) => projects.list(organizationId))
    return yield* matchProjectReferences(available, requested, (ref) => `项目不存在: ${ref}`)
  },
)
