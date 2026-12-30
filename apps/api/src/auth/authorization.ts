import {
  Authorization,
  CurrentActor,
  CurrentActorLabel,
  CurrentOrganization,
  CurrentProject,
  CurrentScopes,
  ProjectIdSchema,
} from "@watchpost/contract"
import { DeniedError } from "@watchpost/failure"
import { scopesOfRole } from "@watchpost/identity"
import type { Identity, MembershipStore, TokenStore } from "@watchpost/identity/service"
import { Database, Db } from "@watchpost/postgres"
import { ProjectStore } from "@watchpost/projects/service"
import { Effect, Layer, Redacted, Schema } from "effect"
import { HttpRouter } from "effect/http"

import { teamAccess, type TeamAccess } from "./access.ts"
import { authenticateCaller, authorizeCaller } from "./session.ts"

const DENIAL_DETAILS = {
  OutsideOrganization: "不在该组织",
  ProjectWithoutTeams: "项目未关联 team",
  NotInTeam: "不在项目所属 team",
} satisfies Record<Extract<TeamAccess, { denied: string }>["denied"], string>

export const authorization = Layer.effect(
  Authorization,
  Effect.gen(function* () {
    const projects = yield* ProjectStore
    const database = yield* Database
    const db = yield* Db
    const services = yield* Effect.context<TokenStore | Identity | MembershipStore | Db>()
    const decodeProjectId = Schema.decodeUnknownEffect(ProjectIdSchema)

    const requireTeamAccess = Effect.fnUntraced(function* (
      userId: string,
      project: Parameters<typeof teamAccess>[1],
    ) {
      const access = yield* teamAccess(userId, project)
      if ("denied" in access) {
        return yield* new DeniedError({ detail: DENIAL_DETAILS[access.denied] })
      }
      return scopesOfRole(access.granted)
    })

    return Authorization.of({
      bearer: Effect.fn("auth.authorize")(function* (httpEffect, { credential }) {
        const route = yield* HttpRouter.RouteContext
        const caller = yield* authenticateCaller(Redacted.value(credential)).pipe(
          Effect.provide(services),
        )
        const projectId = yield* decodeProjectId(route.params.projectId ?? "").pipe(
          Effect.mapError(() => new DeniedError({ detail: "项目访问被拒绝" })),
        )
        const project = yield* projects.get(projectId).pipe(Effect.provideService(Db, db))
        const { actor, actorLabel, scopes } = yield* authorizeCaller({
          caller,
          organizationId: project.organizationId,
          projectId,
          organizationMismatchDetail: "项目不属于该组织",
          userScopes: (userId) => requireTeamAccess(userId, project),
        }).pipe(Effect.provide(services))
        return yield* httpEffect.pipe(
          Effect.annotateSpans({ projectId, actor, scopes: scopes.join(",") }),
          Effect.provideService(Database, database),
          Effect.provideService(Db, db),
          Effect.provideService(CurrentProject, projectId),
          Effect.provideService(CurrentOrganization, project.organizationId),
          Effect.provideService(CurrentActor, actor),
          Effect.provideService(CurrentActorLabel, actorLabel),
          Effect.provideService(CurrentScopes, scopes),
        )
      }),
    })
  }),
)
