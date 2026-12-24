import { sql } from "drizzle-orm"
import {
  boolean,
  check,
  index,
  integer,
  primaryKey,
  snakeCase,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

export const projects = snakeCase.table(
  "projects",
  {
    id: text().primaryKey(),
    organizationId: uuid().notNull(),
    slug: text().notNull(),
    enabled: boolean().notNull().default(true),
    configRevision: integer().notNull().default(1),
    projectRoot: text(),
    platform: text(),
    eventQuotaPerHour: integer(),
    transactionQuotaPerHour: integer(),
    allowedDomains: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    filterLocalhost: boolean().notNull().default(false),
    filterBrowserExtensions: boolean().notNull().default(false),
    filterWebCrawlers: boolean().notNull().default(false),
    filteredErrorMessages: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    filteredReleases: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    filteredIps: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    filteredTransactions: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
  },
  (table) => [
    uniqueIndex("projects_organization_slug_idx")
      .on(table.organizationId, table.slug)
      .where(sql`${table.enabled}`),
    check("projects_config_revision_check", sql`${table.configRevision} > 0`),
    check(
      "projects_event_quota_check",
      sql`${table.eventQuotaPerHour} is null or ${table.eventQuotaPerHour} > 0`,
    ),
    check(
      "projects_transaction_quota_check",
      sql`${table.transactionQuotaPerHour} is null or ${table.transactionQuotaPerHour} > 0`,
    ),
  ],
)

export const projectTeams = snakeCase.table(
  "project_teams",
  {
    projectId: text()
      .notNull()
      .references(() => projects.id),
    teamId: uuid().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.projectId, table.teamId] }),
    index("project_teams_team_idx").on(table.teamId),
  ],
)
