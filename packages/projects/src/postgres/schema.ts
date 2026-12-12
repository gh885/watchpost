import { sql } from "drizzle-orm"
import {
  boolean,
  check,
  index,
  integer,
  primaryKey,
  snakeCase,
  text,
  timestamp,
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
  },
  (table) => [
    uniqueIndex("projects_organization_slug_idx")
      .on(table.organizationId, table.slug)
      .where(sql`${table.enabled}`),
    check("projects_config_revision_check", sql`${table.configRevision} > 0`),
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

export const projectKeys = snakeCase.table(
  "project_keys",
  {
    publicKey: text().primaryKey(),
    projectId: text()
      .notNull()
      .references(() => projects.id),
    name: text(),
    enabled: boolean().notNull().default(true),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("project_keys_project_idx").on(table.projectId)],
)
