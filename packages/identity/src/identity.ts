import type { CorruptError, UnauthenticatedError, UnavailableError } from "@watchpost/failure"

import { Context, type Effect, type Option, Schema } from "effect"
import { ORG_ROLE_VALUES } from "./access.ts"

export const OrgRoleSchema = Schema.Literals(ORG_ROLE_VALUES)

export type OrgRole = typeof OrgRoleSchema.Type

export const SessionSchema = Schema.Struct({
  userId: Schema.String,
  email: Schema.String,
  activeOrganizationId: Schema.OptionFromNullOr(Schema.String),
})

export type Session = typeof SessionSchema.Type

export type IdentityError = CorruptError | UnauthenticatedError | UnavailableError

export class Identity extends Context.Service<
  Identity,
  {
    readonly session: (headers: Headers) => Effect.Effect<Option.Option<Session>, IdentityError>
    readonly handler: (request: Request) => Effect.Effect<Response, IdentityError>
  }
>()("watchpost/identity/Identity") {}
