import {
  CorruptError,
  DeniedError,
  InvalidError,
  NotFoundError,
  UnauthenticatedError,
  UnavailableError,
} from "@watchpost/failure"
import { AuthScopeSchema } from "@watchpost/identity/scope"
import { IssuedUserTokenSchema, UserTokenSchema } from "@watchpost/identity/user-token"
import { ProjectIdSchema } from "@watchpost/projects/model"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

const errors = [
  UnauthenticatedError,
  DeniedError,
  InvalidError,
  CorruptError,
  NotFoundError,
  UnavailableError,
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

const listTokensEndpoint = HttpApiEndpoint.get("listTokens", "/api/tokens", {
  success: Schema.Struct({ tokens: Schema.Array(UserTokenSchema) }),
  error: errors,
})

const createTokenEndpoint = HttpApiEndpoint.post("createToken", "/api/tokens", {
  payload: createPayload,
  success: IssuedUserTokenSchema,
  error: errors,
})

const revokeTokenEndpoint = HttpApiEndpoint.delete("revokeToken", "/api/tokens/:tokenId", {
  params: tokenParams,
  success: Schema.Struct({ deleted: Schema.Boolean }),
  error: errors,
})

export const tokensGroup = HttpApiGroup.make("tokens").add(
  listTokensEndpoint,
  createTokenEndpoint,
  revokeTokenEndpoint,
)

type ParamsOf<Endpoint> = HttpApiEndpoint.Params<Endpoint>["Type"]
type PayloadOf<Endpoint> = HttpApiEndpoint.Payload<Endpoint>["Type"]

export type CreateTokenArgs = { readonly payload: PayloadOf<typeof createTokenEndpoint> }

export type RevokeTokenArgs = { readonly params: ParamsOf<typeof revokeTokenEndpoint> }
