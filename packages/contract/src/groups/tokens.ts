import {
  AUTH_SCOPE_VALUES,
  AuthScopeSchema,
  IssuedUserTokenSchema,
  UserTokenSchema,
} from "@watchpost/identity"
import { ProjectIdSchema } from "@watchpost/projects"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

import { STANDARD_ERRORS } from "../authorization.ts"
import { DeletedSchema, MAX_FILTER_LIST } from "../schema/pagination.ts"
import { UuidSchema } from "../schema/params.ts"

const MAX_TOKEN_NAME_LENGTH = 100
export const MAX_TOKEN_EXPIRES_DAYS = 365

export const tokensGroup = HttpApiGroup.make("tokens")
  .add(
    HttpApiEndpoint.get("listTokens", "/", {
      success: Schema.Struct({ tokens: Schema.Array(UserTokenSchema) }),
      error: STANDARD_ERRORS,
    }),
    HttpApiEndpoint.post("createToken", "/", {
      payload: Schema.Struct({
        name: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(MAX_TOKEN_NAME_LENGTH))),
        scopes: Schema.Array(AuthScopeSchema).check(
          Schema.isBetweenLength(1, AUTH_SCOPE_VALUES.length),
        ),
        projectIds: Schema.optionalKey(
          Schema.Array(ProjectIdSchema).check(Schema.isBetweenLength(1, MAX_FILTER_LIST)),
        ),
        expiresInDays: Schema.optionalKey(
          Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: MAX_TOKEN_EXPIRES_DAYS })),
        ),
      }),
      success: IssuedUserTokenSchema,
      error: STANDARD_ERRORS,
    }),
    HttpApiEndpoint.delete("revokeToken", "/:tokenId", {
      params: Schema.Struct({ tokenId: UuidSchema }),
      success: DeletedSchema,
      error: STANDARD_ERRORS,
    }),
  )
  .prefix("/api/tokens")
