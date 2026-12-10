import { FAILURE_FIELDS, failureCodeSchema } from "@watchpost/model"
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

export class IdentityError extends Schema.TaggedError<
  IdentityError,
  { readonly brand: unique symbol }
>()("IdentityError", {
  ...FAILURE_FIELDS,
  code: failureCodeSchema(["Unauthenticated", "Unavailable", "Corrupt"]),
  cause: Schema.Defect(),
}) {}

export class Identity extends Context.Service<
  Identity,
  {
    readonly session: (headers: Headers) => Effect.Effect<Option.Option<Session>, IdentityError>
    readonly handler: (request: Request) => Effect.Effect<Response, IdentityError>
  }
>()("watchpost/identity/Identity") {}
