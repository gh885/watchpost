import { InvalidError } from "@watchpost/failure"
import type { OrganizationId, ProjectId } from "@watchpost/projects"
import { ProjectStore } from "@watchpost/projects/service"
import { Effect } from "effect"
import { HttpServerRespondable, type HttpServerResponse } from "effect/http"

export const toResponse = <E, R>(
  effect: Effect.Effect<HttpServerResponse.HttpServerResponse, E, R>,
) =>
  effect.pipe(
    Effect.catch((error) =>
      HttpServerRespondable.isRespondable(error)
        ? HttpServerRespondable.toResponse(error)
        : Effect.die(error),
    ),
  )

export const resolveOrganizationProjects = Effect.fn("resolveOrganizationProjects")(function* (
  organizationId: OrganizationId,
  requested: readonly string[],
) {
  const projects = yield* ProjectStore
  const available = yield* projects.list(organizationId)
  const resolved: ProjectId[] = []
  for (const reference of requested) {
    const found = available.find(
      (project) => project.projectId === reference || project.slug === reference,
    )
    if (found === undefined) {
      return yield* new InvalidError({ reason: `项目不存在: ${reference}` })
    }
    if (!resolved.includes(found.projectId)) resolved.push(found.projectId)
  }
  return resolved
})
