import { sql } from "drizzle-orm"
import { createInsertSchema } from "drizzle-orm/effect-schema"
import {
  boolean,
  check,
  index,
  integer,
  primaryKey,
  snakeCase,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"
import { Schema } from "effect"

import { AuthScopeSchema, type AuthScope } from "../scope.ts"

export const users = snakeCase.table("user", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: boolean().notNull(),
  image: text(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
})

export const organizations = snakeCase.table("organization", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  slug: text().notNull().unique(),
  logo: text(),
  metadata: text(),
  createdAt: timestamp({ withTimezone: true }).notNull(),
})

export const organizationMembers = snakeCase.table(
  "member",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    index("member_organization_id_idx").on(table.organizationId),
    index("member_user_id_idx").on(table.userId),
  ],
)

export const invitations = snakeCase.table(
  "invitation",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    email: text().notNull(),
    role: text(),
    teamId: text(),
    status: text().notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    inviterId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (table) => [
    index("invitation_organization_id_idx").on(table.organizationId),
    index("invitation_email_idx").on(table.email),
  ],
)

export const teams = snakeCase.table(
  "team",
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    memberCount: integer().notNull(),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    createdAt: timestamp({ withTimezone: true }).notNull(),
    updatedAt: timestamp({ withTimezone: true }),
  },
  (table) => [index("team_organization_id_idx").on(table.organizationId)],
)

export const teamMembers = snakeCase.table(
  "team_member",
  {
    id: uuid().primaryKey().defaultRandom(),
    teamId: uuid()
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    membershipKey: text().unique(),
    createdAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    index("team_member_team_id_idx").on(table.teamId),
    index("team_member_user_id_idx").on(table.userId),
  ],
)

export const sessions = snakeCase.table(
  "session",
  {
    id: uuid().primaryKey().defaultRandom(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    token: text().notNull().unique(),
    ipAddress: text(),
    userAgent: text(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    activeOrganizationId: text(),
    activeTeamId: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [index("session_user_id_idx").on(table.userId)],
)

export const accounts = snakeCase.table(
  "account",
  {
    id: uuid().primaryKey().defaultRandom(),
    accountId: text().notNull(),
    providerId: text().notNull(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: timestamp({ withTimezone: true }),
    refreshTokenExpiresAt: timestamp({ withTimezone: true }),
    scope: text(),
    password: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [index("account_user_id_idx").on(table.userId)],
)

export const verifications = snakeCase.table(
  "verification",
  {
    id: uuid().primaryKey().defaultRandom(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)],
)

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
    expiresAt: () => Schema.OptionFromNullOr(Schema.Date),
  }),
)
