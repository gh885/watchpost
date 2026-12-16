import {
  Authorization,
  CurrentActor,
  CurrentProject,
  CurrentScopes,
  ProjectIdSchema,
} from "@watchpost/contract"
import { DeniedError, UnauthenticatedError } from "@watchpost/failure"
import type { AuthScope } from "@watchpost/identity"
import { Identity, MembershipStore, TokenStore } from "@watchpost/identity/service"
import { ProjectStore } from "@watchpost/projects/service"
import { Effect, Layer, Option, Redacted, Schema } from "effect"
import { HttpRouter, HttpServerRequest } from "effect/http"

import { scopesOf, teamAccess, type TeamAccess } from "./access.ts"

const DENIAL_DETAILS = {
  OutsideOrganization: "不在该组织",
  ProjectWithoutTeams: "项目未关联 team",
  NotInTeam: "不在项目所属 team",
} satisfies Record<Extract<TeamAccess, { denied: string }>["denied"], string>

export const authorization = Layer.effect(
  Authorization,
  Effect.gen(function* () {
    const projects = yield* ProjectStore
    const tokens = yield* TokenStore
    const memberships = yield* MembershipStore
    const identity = yield* Identity
    const decodeProjectId = Schema.decodeUnknownEffect(ProjectIdSchema)

    const requireTeamAccess = Effect.fnUntraced(function* (
      userId: string,
      project: Parameters<typeof teamAccess>[1],
    ) {
      const access = yield* teamAccess(userId, project).pipe(
        Effect.provideService(MembershipStore, memberships),
      )
      if ("denied" in access) {
        return yield* new DeniedError({ detail: DENIAL_DETAILS[access.denied] })
      }
      return scopesOf(access.granted)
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
        const grant = (actor: string, scopes: readonly AuthScope[]) =>
          httpEffect.pipe(
            Effect.annotateSpans({ projectId, actor, scopes: scopes.join(",") }),
            Effect.provideService(CurrentProject, projectId),
            Effect.provideService(CurrentActor, actor),
            Effect.provideService(CurrentScopes, scopes),
          )

        if (token.length > 0) {
          const access = yield* tokens.authorize(token)
          if (access.projectIds.length > 0 && !access.projectIds.includes(projectId)) {
            return yield* new DeniedError({ detail: "token 未授权该项目" })
          }
          if (access.subject.kind === "organization") {
            if (access.subject.organizationId !== project.organizationId) {
              return yield* new DeniedError({ detail: "项目不属于该组织" })
            }
            return yield* grant(`token:${access.tokenId}`, access.scopes)
          }
          const allowed = yield* requireTeamAccess(access.subject.userId, project)
          return yield* grant(
            `user:${access.subject.userId}`,
            access.scopes.filter((scope) => allowed.includes(scope)),
          )
        }

        const session = yield* identity.session(new Headers(request.headers))
        if (Option.isNone(session)) {
          return yield* new UnauthenticatedError({ detail: "缺少访问凭据" })
        }
        return yield* grant(
          `user:${session.value.userId}`,
          yield* requireTeamAccess(session.value.userId, project),
        )
      }),
    })
  }),
)
