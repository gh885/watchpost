import { projects } from "@watchpost/projects/postgres/schema"
import {
  index,
  integer,
  primaryKey,
  snakeCase,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

export const releases = snakeCase.table(
  "releases",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid().notNull(),
    version: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull(),
    releasedAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    uniqueIndex("releases_organization_version_idx").on(table.organizationId, table.version),
    index("releases_organization_created_idx").on(table.organizationId, table.createdAt.desc()),
  ],
)

export const releaseProjects = snakeCase.table(
  "release_projects",
  {
    releaseId: uuid()
      .notNull()
      .references(() => releases.id, { onDelete: "cascade" }),
    projectId: text()
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    newGroups: integer().notNull().default(0),
    firstSeen: timestamp({ withTimezone: true }).notNull(),
    lastSeen: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.releaseId, table.projectId] }),
    index("release_projects_project_last_seen_idx").on(table.projectId, table.lastSeen.desc()),
  ],
)

export const releaseProjectEnvironments = snakeCase.table(
  "release_project_environments",
  {
    releaseId: uuid()
      .notNull()
      .references(() => releases.id, { onDelete: "cascade" }),
    projectId: text()
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    environment: text().notNull().default(""),
    newIssuesCount: integer().notNull().default(0),
    firstSeen: timestamp({ withTimezone: true }).notNull(),
    lastSeen: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.releaseId, table.projectId, table.environment] }),
    index("release_project_environments_project_last_seen_idx").on(
      table.projectId,
      table.environment,
      table.lastSeen.desc(),
    ),
  ],
)
