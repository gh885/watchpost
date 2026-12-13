import {
  Authorization,
  CurrentActor,
  CurrentProject,
  CurrentScopes,
  ProjectIdSchema,
} from "@watchpost/contract"
import { DeniedError, UnauthenticatedError } from "@watchpost/failure"
import {
  Identity,
  MembershipStore,
  TokenStore,
  type AuthScope,
  type OrgRole,
} from "@watchpost/identity"
import { type ProjectId, ProjectStore } from "@watchpost/projects"
import { Effect, Layer, Option, Redacted, Schema } from "effect"
import { HttpRouter, HttpServerRequest } from "effect/http"
import {
  alertPermissions,
  issuePermissions,
  projectPermissions,
  teamAccess,
  type TeamAccess,
} from "./access.ts"

const DENIAL_DETAILS = {
  OutsideOrganization: "不在该组织",
  ProjectWithoutTeams: "项目未关联 team",
  NotInTeam: "不在项目所属 team",
} satisfies Record<Extract<TeamAccess, { denied: string }>["denied"], string>

const roleScopes = (role: OrgRole): readonly AuthScope[] => {
  const issues = issuePermissions(role)
  const projects = projectPermissions(role)
  const alerts = alertPermissions(role)
  return [
    ...(projects.read ? (["project:read"] as const) : []),
    ...(projects.update ? (["project:write"] as const) : []),
    ...(issues.read ? (["event:read"] as const) : []),
    ...(issues.write ? (["event:write"] as const) : []),
    ...(alerts.read ? (["alert:read"] as const) : []),
    ...(alerts.write ? (["alert:write"] as const) : []),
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

    const requireTeamAccess = Effect.fn("auth.teamAccess")(function* (
      userId: string,
      project: Parameters<typeof teamAccess>[1],
    ) {
      const access = yield* teamAccess(userId, project).pipe(
        Effect.provideService(MembershipStore, memberships),
      )
      if ("denied" in access)
        return yield* new DeniedError({ detail: DENIAL_DETAILS[access.denied] })
      return roleScopes(access.granted)
    })

    return Authorization.of({
      bearer: Effect.fn("auth.authorize")(function* (httpEffect, { credential }) {
        const request = yield* HttpServerRequest.HttpServerRequest
        const route = yield* HttpRouter.RouteContext
        const projectId = yield* decodeProjectId(route.params.projectId ?? "").pipe(
          Effect.mapError(() => new DeniedError({ detail: "项目访问被拒绝" })),
        )
        const project = yield* projects.get(projectId)
        const token = Redacted.value(credential)

        if (token.length > 0) {
          const access = yield* tokens.authorize(token)
          if (access.projectIds.length > 0 && !access.projectIds.includes(projectId)) {
            return yield* new DeniedError({ detail: "token 未授权该项目" })
          }
          let scopes: readonly AuthScope[]
          if (access.subject.kind === "organization") {
            if (access.subject.organizationId !== project.organizationId) {
              return yield* new DeniedError({ detail: "项目不属于该组织" })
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

        const session = yield* identity.session(new Headers(request.headers))

        if (Option.isNone(session))
          return yield* new UnauthenticatedError({ detail: "缺少访问凭据" })
        const scopes = yield* requireTeamAccess(session.value.userId, project)
        return yield* authorized(httpEffect, projectId, `user:${session.value.userId}`, scopes)
      }),
    })
  }),
)
