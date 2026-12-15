import { ProjectIdSchema } from "@watchpost/projects"
import { Schema } from "effect"

import { AuthScopeSchema } from "../scope/model.ts"

export const UserTokenSchema = Schema.Struct({
  tokenId: Schema.String.check(Schema.isUUID()),
  name: Schema.String,
  scopes: Schema.Array(AuthScopeSchema),
  projectIds: Schema.Array(ProjectIdSchema),
  expiresAt: Schema.OptionFromNullOr(Schema.Finite.check(Schema.isGreaterThan(0))),
  createdAt: Schema.Finite.check(Schema.isGreaterThan(0)),
})

export type UserToken = typeof UserTokenSchema.Type

export const IssuedUserTokenSchema = Schema.Struct({
  ...UserTokenSchema.fields,
  token: Schema.String,
})

export type IssuedUserToken = typeof IssuedUserTokenSchema.Type
