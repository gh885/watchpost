import { InvalidError } from "@watchpost/failure"
import type { OrganizationId, ProjectId } from "@watchpost/projects"
import { ProjectStore } from "@watchpost/projects/service"
import { Effect, type Schema } from "effect"
import {
  HttpRouter,
  HttpServerRequest,
  HttpServerRespondable,
  HttpServerResponse,
} from "effect/http"

const ORGANIZATION_REF = "organizationReference"

export const invalid = (reason: string) => new InvalidError({ reason })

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

export const routeParam = (name: string) =>
  Effect.map(HttpRouter.RouteContext, (route) => route.params[name] ?? "")

export const organizationReference = routeParam(ORGANIZATION_REF)

export const orgRoute = <E, R>(
  method: Parameters<typeof HttpRouter.add>[0],
  suffix: `/${string}`,
  effect: Effect.Effect<HttpServerResponse.HttpServerResponse, E, R>,
) =>
  HttpRouter.add(method, `/api/0/organizations/:${ORGANIZATION_REF}${suffix}`, toResponse(effect))

export const decodeJsonBody = <A, RD>(schema: Schema.ConstraintDecoder<A, RD>, reason: string) =>
  HttpServerRequest.schemaBodyJson(schema).pipe(Effect.mapError(() => invalid(reason)))

export const jsonResponse = (body: unknown, status?: number) =>
  HttpServerResponse.jsonUnsafe(body, status === undefined ? undefined : { status })

export const matchProjectReferences = Effect.fnUntraced(function* (
  available: readonly { readonly projectId: ProjectId; readonly slug: string }[],
  requested: readonly string[],
  onMissing: (reference: string) => string,
  dedupe?: boolean,
) {
  const resolved: ProjectId[] = []
  for (const reference of requested) {
    const found = available.find(
      (project) => project.projectId === reference || project.slug === reference,
    )
    if (found === undefined) return yield* invalid(onMissing(reference))
    if (dedupe === false || !resolved.includes(found.projectId)) resolved.push(found.projectId)
  }
  return resolved
})

export const resolveOrganizationProjects = Effect.fn("resolveOrganizationProjects")(function* (
  organizationId: OrganizationId,
  requested: readonly string[],
) {
  const available = yield* ProjectStore.use((projects) => projects.list(organizationId))
  return yield* matchProjectReferences(available, requested, (ref) => `项目不存在: ${ref}`)
})
