import {
  Authorization,
  CurrentActor,
  CurrentActorLabel,
  CurrentOrganization,
  CurrentScopes,
  ProjectIdSchema,
  RequiredScope,
  api,
} from "@watchpost/contract"
import {
  CorruptError,
  DeniedError,
  InvalidError,
  NotFoundError,
  TooLargeError,
  UnauthenticatedError,
  UnavailableError,
} from "@watchpost/failure"
import { scopesOfRole } from "@watchpost/identity"
import type {
  Identity,
  MembershipStore,
  OrganizationStore,
  TokenStore,
} from "@watchpost/identity/db"
import { Database, Db } from "@watchpost/postgres"
import type { ProjectDescriptor } from "@watchpost/projects"
import { ProjectStore } from "@watchpost/projects/db"
import { Context, Effect, Function, Layer, Option, Redacted, Schema } from "effect"
import { HttpRouter } from "effect/http"
import { HttpApi, HttpApiMiddleware } from "effect/http-api"

import { teamAccess, type TeamAccess } from "./access.ts"
import { requireOrganizationAccess, type OrganizationAccess } from "./organization.ts"
import { assertScope } from "./scopes.ts"
import { authenticateCaller, authorizeCaller } from "./session.ts"

const DENIAL_DETAILS = {
  OutsideOrganization: "不在该组织",
  ProjectWithoutTeams: "项目未关联 team",
  NotInTeam: "不在项目所属 team",
} satisfies Record<Extract<TeamAccess, { denied: string }>["denied"], string>

export const authorization = Layer.effect(
  Authorization,
  Effect.gen(function* () {
    yield* Effect.sync(() => {
      HttpApi.reflect(api, {
        predicate: ({ endpoint }) => endpoint.middlewares.has(Authorization),
        onGroup: Function.constVoid,
        onEndpoint: ({ group, endpoint }) => {
          if (Option.isNone(Context.getOption(endpoint.annotations, RequiredScope))) {
            throw new Error(`接口 ${group.identifier}.${endpoint.identifier} 未声明 RequiredScope`)
          }
        },
      })
    })

    const projects = yield* ProjectStore
    const database = yield* Database
    const db = yield* Db
    const services = yield* Effect.context<TokenStore | Identity | MembershipStore | Db>()
    const decodeProjectId = Schema.decodeUnknownEffect(ProjectIdSchema)

    const requireTeamAccess = Effect.fnUntraced(function* (
      userId: string,
      project: ProjectDescriptor,
    ) {
      const access = yield* teamAccess(userId, project)
      if ("denied" in access) {
        return yield* new DeniedError({ detail: DENIAL_DETAILS[access.denied] })
      }
      return scopesOfRole(access.granted)
    })

    return Authorization.of({
      bearer: Effect.fn("auth.authorize")(function* (httpEffect, { credential, endpoint }) {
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
        const requiredScope = Context.getOption(endpoint.annotations, RequiredScope)
        if (Option.isNone(requiredScope)) return yield* new DeniedError()
        yield* assertScope(scopes, requiredScope.value)
        return yield* httpEffect.pipe(
          Effect.annotateSpans({ ...route.params, projectId, actor, scopes: scopes.join(",") }),
          Effect.provideService(Database, database),
          Effect.provideService(Db, db),
          Effect.provideService(CurrentOrganization, project.organizationId),
          Effect.provideService(CurrentActor, actor),
          Effect.provideService(CurrentActorLabel, actorLabel),
          Effect.provideService(CurrentScopes, scopes),
        )
      }),
    })
  }),
)

export const SENTRY_CLI_ERRORS = [
  UnauthenticatedError,
  DeniedError,
  InvalidError,
  TooLargeError,
  NotFoundError,
  CorruptError,
  UnavailableError,
] as const

export class CurrentOrganizationAccess extends Context.Service<
  CurrentOrganizationAccess,
  OrganizationAccess
>()("watchpost/api/CurrentOrganizationAccess") {}

export class SentryAuthorization extends HttpApiMiddleware.Service<
  SentryAuthorization,
  { provides: CurrentOrganizationAccess }
>()("watchpost/api/SentryAuthorization", { error: SENTRY_CLI_ERRORS }) {}

export const sentryAuthorization = Layer.effect(
  SentryAuthorization,
  Effect.gen(function* () {
    const services = yield* Effect.context<
      Identity | TokenStore | MembershipStore | OrganizationStore | Db
    >()
    return SentryAuthorization.of(
      Effect.fn("auth.sentryOrganization")(function* (httpEffect) {
        const route = yield* HttpRouter.RouteContext
        const access = yield* requireOrganizationAccess(
          route.params.organizationReference ?? "",
        ).pipe(Effect.provide(services))
        return yield* httpEffect.pipe(Effect.provideService(CurrentOrganizationAccess, access))
      }),
    )
  }),
)
