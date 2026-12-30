import { sql } from "drizzle-orm"
import { createInsertSchema } from "drizzle-orm/effect-schema"
import {
  boolean,
  check,
  index,
  primaryKey,
  snakeCase,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"
import { Schema } from "effect"

import { AuthScopeSchema, type AuthScope } from "../access/permissions.ts"
import { organizations } from "../organization/tables.ts"
import { users } from "../session/tables.ts"

export const authTokens = snakeCase.table(
  "auth_token",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid().references(() => users.id, { onDelete: "cascade" }),
    organizationId: uuid().references(() => organizations.id, {
      onDelete: "cascade",
    }),
    name: text().notNull(),
    tokenHash: text().notNull().unique(),
    scopes: text().array().$type<AuthScope>().notNull(),
    expiresAt: timestamp({ withTimezone: true }),
    enabled: boolean().notNull().default(true),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "auth_token_subject_check",
      sql`(${table.userId} is null) <> (${table.organizationId} is null)`,
    ),
    index("auth_token_user_id_idx").on(table.userId),
    index("auth_token_organization_id_idx").on(table.organizationId),
  ],
)

export const authTokenProjects = snakeCase.table(
  "auth_token_project",
  {
    tokenId: uuid()
      .notNull()
      .references(() => authTokens.id, { onDelete: "cascade" }),
    projectId: text().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.tokenId, table.projectId] }),
    index("auth_token_project_project_id_idx").on(table.projectId),
  ],
)

export const encodeAuthTokenInsert = Schema.encodeEffect(
  createInsertSchema(authTokens, {
    scopes: () => Schema.mutable(Schema.Array(AuthScopeSchema)),
    expiresAt: Schema.optionalKey(Schema.OptionFromNullOr(Schema.Date)),
  }),
)
