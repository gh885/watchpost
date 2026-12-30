import {
  CorruptError,
  DeniedError,
  InvalidError,
  NotFoundError,
  TooLargeError,
  UnauthenticatedError,
  UnavailableError,
} from "@watchpost/failure"
import {
  type Identity,
  type MembershipStore,
  type OrganizationStore,
  type TokenStore,
} from "@watchpost/identity/service"
import type { Db } from "@watchpost/postgres"
import { Context, Effect, Layer } from "effect"
import { HttpRouter } from "effect/http"
import { HttpApiMiddleware } from "effect/http-api"

import { requireOrganizationAccess, type OrganizationAccess } from "../auth/organization.ts"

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
