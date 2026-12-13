import {
  Authorization,
  CurrentActor,
  CurrentProject,
  CurrentScopes,
  Forbidden,
  Unauthenticated,
  toProblem,
  ProjectIdSchema,
} from "@watchpost/contract"
import {
  Identity,
  MembershipStore,
  TokenStore,
  orgRoles,
  type AuthScope,
  type OrgRole,
} from "@watchpost/identity"
import { type ProjectId, ProjectStore, type ProjectDescriptor } from "@watchpost/projects"
import { Effect, Layer, Option, Schema } from "effect"
import { HttpRouter, HttpServerRequest } from "effect/http"
import { bearerOf } from "./session.ts"

const roleScopes = (role: OrgRole): readonly AuthScope[] => {
  if (role === "billing") return []
  const issuePermissions = orgRoles[role].statements.issue
  const projectPermissions: readonly string[] = orgRoles[role].statements.project
  const alertPermissions: readonly string[] = orgRoles[role].statements.alert
  return [
    ...(projectPermissions.includes("read") ? (["project:read"] as const) : []),
    ...(projectPermissions.includes("update") ? (["project:write"] as const) : []),
    ...(issuePermissions.includes("read") ? (["event:read"] as const) : []),
    ...(issuePermissions.includes("write") ? (["event:write"] as const) : []),
    ...(alertPermissions.includes("read") ? (["alert:read"] as const) : []),
    ...(alertPermissions.includes("write") ? (["alert:write"] as const) : []),
  ]
}

const authorized = <A, E, R>(
  httpEffect: Effect.Effect<A, E, R>,
  projectId: ProjectId,
  actor: string,
  scopes: readonly AuthScope[],
) =>
  httpEffect.pipe(
    Effect.annotateSpans({ projectId, actor, scopes: scopes.join(",") }),
    Effect.provideService(CurrentProject, projectId),
    Effect.provideService(CurrentActor, actor),
    Effect.provideService(CurrentScopes, scopes),
  )

export const authorization = Layer.effect(
  Authorization,
  Effect.gen(function* () {
    const projects = yield* ProjectStore
    const tokens = yield* TokenStore
    const memberships = yield* MembershipStore
    const identity = yield* Identity
    const decodeProjectId = Schema.decodeUnknownEffect(ProjectIdSchema)

    const requireTeamAccess = Effect.fn("api.requireTeamAccess")(function* (
      userId: string,
      project: ProjectDescriptor,
    ) {
      const role = yield* memberships
        .role(project.organizationId, userId)
        .pipe(Effect.mapError(toProblem))
      if (Option.isNone(role)) return yield* new Forbidden({ detail: "不在该组织" })
      if (role.value !== "owner" && role.value !== "manager") {
        if (project.teamIds.length === 0) return yield* new Forbidden({ detail: "项目未关联 team" })
        const memberTeams = yield* memberships
          .teams(userId, project.teamIds)
          .pipe(Effect.mapError(toProblem))
        if (memberTeams.size === 0) return yield* new Forbidden({ detail: "不在项目所属 team" })
      }
      return roleScopes(role.value)
    })

    return Authorization.of((httpEffect) =>
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest
        const route = yield* HttpRouter.RouteContext
        const projectId = yield* decodeProjectId(route.params.projectId ?? "").pipe(
          Effect.mapError(() => new Forbidden({ detail: "项目访问被拒绝" })),
        )
        const project = yield* projects.get(projectId).pipe(Effect.mapError(toProblem))
        const token = Option.getOrUndefined(bearerOf(request.headers))

        if (token !== undefined) {
          const access = yield* tokens.authorize(token).pipe(Effect.mapError(toProblem))
          if (access.projectIds.length > 0 && !access.projectIds.includes(projectId)) {
            return yield* new Forbidden({ detail: "token 未授权该项目" })
          }
          let scopes: readonly AuthScope[]
          if (access.subject.kind === "organization") {
            if (access.subject.organizationId !== project.organizationId) {
              return yield* new Forbidden({ detail: "项目不属于该组织" })
            }
            scopes = access.scopes
          } else {
            const rolePermissions = yield* requireTeamAccess(access.subject.userId, project)
            scopes = access.scopes.filter((scope) => rolePermissions.includes(scope))
          }
          const actor =
            access.subject.kind === "user"
              ? `user:${access.subject.userId}`
              : `token:${access.tokenId}`
          return yield* authorized(httpEffect, projectId, actor, scopes)
        }

        const session = yield* identity
          .session(new Headers(request.headers as Record<string, string>))
          .pipe(Effect.mapError(toProblem))
        if (Option.isNone(session)) return yield* new Unauthenticated({ detail: "缺少访问凭据" })
        const scopes = yield* requireTeamAccess(session.value.userId, project)
        return yield* authorized(httpEffect, projectId, `user:${session.value.userId}`, scopes)
      }),
    )
  }),
)
