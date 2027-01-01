import { decodeRow, decodeRows, epochMillis, epochOf, epochOfNullable } from "@watchpost/postgres"
import { sql } from "drizzle-orm"
import { createSelectSchema } from "drizzle-orm/effect-schema"
import { Schema } from "effect"

import { AuthScopeSchema } from "../access/permissions.ts"
import { TokenAccessSchema, UserTokenSchema } from "./model.ts"
import { authTokenProjects, authTokens } from "./schema.ts"

export const tokenRow = createSelectSchema(authTokens, {
  userId: Schema.OptionFromNullOr(Schema.String),
  organizationId: Schema.OptionFromNullOr(Schema.String.check(Schema.isUUID())),
  scopes: Schema.mutable(Schema.Array(AuthScopeSchema)),
  expiresAt: Schema.OptionFromNullOr(epochMillis),
})

export const decodeTokenRow = decodeRow(
  Schema.Struct({
    id: tokenRow.fields.id,
    name: tokenRow.fields.name,
    userId: tokenRow.fields.userId,
    organizationId: tokenRow.fields.organizationId,
    scopes: tokenRow.fields.scopes,
    projectIds: Schema.Array(Schema.String),
    expiresAt: tokenRow.fields.expiresAt,
    enabled: tokenRow.fields.enabled,
  }),
)
export const decodeTokenAccess = decodeRow(TokenAccessSchema)
export const decodeUserTokens = decodeRows(UserTokenSchema)

export const projectIdsSql = sql<
  string[]
>`coalesce(array_agg(${authTokenProjects.projectId} order by ${authTokenProjects.projectId}) filter (where ${authTokenProjects.projectId} is not null), '{}')`

export const tokenSummarySelection = {
  tokenId: authTokens.id,
  name: authTokens.name,
  scopes: authTokens.scopes,
  projectIds: projectIdsSql,
  expiresAt: epochOfNullable(authTokens.expiresAt),
  createdAt: epochOf(authTokens.createdAt),
}
