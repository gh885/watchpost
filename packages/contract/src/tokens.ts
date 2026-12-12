import { AuthScopeSchema } from "@watchpost/identity/scope"
import { IssuedUserTokenSchema, UserTokenSchema } from "@watchpost/identity/user-token"
import { ProjectIdSchema } from "@watchpost/projects/model"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"
import {
  CorruptData,
  Forbidden,
  InvalidRequest,
  NotFound,
  ServiceUnavailable,
  Unauthenticated,
} from "./problem.ts"

const errors = [
  Unauthenticated,
  Forbidden,
  InvalidRequest,
  CorruptData,
  NotFound,
  ServiceUnavailable,
]

const tokenParams = Schema.Struct({ tokenId: Schema.String.check(Schema.isUUID()) })

const createPayload = Schema.Struct({
  name: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(100))),
  scopes: Schema.Array(AuthScopeSchema).check(Schema.isBetweenLength(1, 8)),
  projectIds: Schema.optionalKey(
    Schema.Array(ProjectIdSchema).check(Schema.isBetweenLength(1, 50)),
  ),
  expiresInDays: Schema.optionalKey(
    Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 365 })),
  ),
})

export type CreateTokenArgs = { readonly payload: typeof createPayload.Type }

export type RevokeTokenArgs = { readonly params: typeof tokenParams.Type }

export const tokensGroup = HttpApiGroup.make("tokens")
  .add(
    HttpApiEndpoint.get("listTokens", "/api/tokens", {
      success: Schema.Struct({ tokens: Schema.Array(UserTokenSchema) }),
      error: errors,
    }),
  )
  .add(
    HttpApiEndpoint.post("createToken", "/api/tokens", {
      payload: createPayload,
      success: IssuedUserTokenSchema,
      error: errors,
    }),
  )
  .add(
    HttpApiEndpoint.delete("revokeToken", "/api/tokens/:tokenId", {
      params: tokenParams,
      success: Schema.Struct({ deleted: Schema.Boolean }),
      error: errors,
    }),
  )
