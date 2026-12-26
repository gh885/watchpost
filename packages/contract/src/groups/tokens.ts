import {
  AUTH_SCOPE_VALUES,
  AuthScopeSchema,
  IssuedUserTokenSchema,
  MAX_TOKEN_EXPIRES_DAYS,
  MAX_TOKEN_NAME_LENGTH,
  TokenExpiresInDaysSchema,
  UserTokenSchema,
} from "@watchpost/identity"
import { ProjectIdSchema } from "@watchpost/projects"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api"

import { STANDARD_ERRORS } from "../authorization.ts"
import { DeletedSchema, MAX_FILTER_LIST } from "../schema/pagination.ts"
import { UuidSchema } from "../schema/params.ts"

export { MAX_TOKEN_EXPIRES_DAYS }

const CreateTokenPayloadSchema = Schema.Struct({
  name: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(MAX_TOKEN_NAME_LENGTH))),
  scopes: Schema.Array(AuthScopeSchema).check(Schema.isBetweenLength(1, AUTH_SCOPE_VALUES.length)),
  projectIds: Schema.optionalKey(
    Schema.Array(ProjectIdSchema).check(Schema.isBetweenLength(1, MAX_FILTER_LIST)),
  ),
  expiresInDays: Schema.optionalKey(TokenExpiresInDaysSchema),
}).annotate({
  identifier: "CreateTokenPayload",
  title: "创建令牌载荷",
  description: "用户 API 令牌创建载荷",
})

export const tokensGroup = HttpApiGroup.make("tokens")
  .add(
    HttpApiEndpoint.get("listTokens", "/", {
      success: Schema.Struct({ tokens: Schema.Array(UserTokenSchema) }),
      error: STANDARD_ERRORS,
    }).annotate(OpenApi.Summary, "列出令牌"),
    HttpApiEndpoint.post("createToken", "/", {
      payload: CreateTokenPayloadSchema,
      success: IssuedUserTokenSchema,
      error: STANDARD_ERRORS,
    }).annotate(OpenApi.Summary, "创建令牌"),
    HttpApiEndpoint.delete("revokeToken", "/:tokenId", {
      params: Schema.Struct({ tokenId: UuidSchema }),
      success: DeletedSchema,
      error: STANDARD_ERRORS,
    }).annotate(OpenApi.Summary, "吊销令牌"),
  )
  .prefix("/api/tokens")
  .annotate(OpenApi.Title, "令牌")
  .annotate(OpenApi.Description, "用户 API 令牌的签发与吊销")
