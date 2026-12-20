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
import { DeletedSchema } from "../schema/pagination.ts"
import { UuidSchema } from "../schema/params.ts"

export const tokensGroup = HttpApiGroup.make("tokens")
  .add(
    HttpApiEndpoint.get("listTokens", "/", {
      success: Schema.Struct({ tokens: Schema.Array(UserTokenSchema) }),
      error: STANDARD_ERRORS,
    }),
    HttpApiEndpoint.post("createToken", "/", {
      payload: Schema.Struct({
        name: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(100))),
        scopes: Schema.Array(AuthScopeSchema).check(
          Schema.isBetweenLength(1, AUTH_SCOPE_VALUES.length),
        ),
        projectIds: Schema.optionalKey(
          Schema.Array(ProjectIdSchema).check(Schema.isBetweenLength(1, 50)),
        ),
        expiresInDays: Schema.optionalKey(
          Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 365 })),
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
