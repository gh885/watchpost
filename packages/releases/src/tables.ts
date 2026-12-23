import { projects } from "@watchpost/projects/db/schema"
import { sql } from "drizzle-orm"
import {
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

import { COMMIT_FILE_CHANGE_TYPES, RELEASE_STATUS_VALUES } from "./model.ts"

const statusValues = sql.join(
  RELEASE_STATUS_VALUES.map((value) => sql`${value}`),
  sql`, `,
)

const fileChangeTypeValues = sql.join(
  COMMIT_FILE_CHANGE_TYPES.map((value) => sql`${value}`),
  sql`, `,
)

export const releases = snakeCase.table(
  "releases",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid().notNull(),
    version: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull(),
    releasedAt: timestamp({ withTimezone: true }),
    url: text(),
    status: text({ enum: RELEASE_STATUS_VALUES }).notNull().default("open"),
  },
  (table) => [
    uniqueIndex("releases_organization_version_idx").on(table.organizationId, table.version),
    index("releases_organization_created_idx").on(table.organizationId, table.createdAt.desc()),
    check("releases_status_check", sql`${table.status} in (${statusValues.inlineParams()})`),
  ],
)

export const deploys = snakeCase.table(
  "deploys",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid().notNull(),
    releaseId: uuid()
      .notNull()
      .references(() => releases.id, { onDelete: "cascade" }),
    environment: text().notNull(),
    name: text(),
    url: text(),
    dateStarted: timestamp({ withTimezone: true }),
    dateFinished: timestamp({ withTimezone: true }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("deploys_release_finished_idx").on(table.releaseId, table.dateFinished.desc()),
    index("deploys_organization_created_idx").on(table.organizationId, table.createdAt.desc()),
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
    lastDeployId: uuid().references(() => deploys.id, { onDelete: "set null" }),
  },
  (table) => [
    primaryKey({ columns: [table.releaseId, table.projectId, table.environment] }),
    index("release_project_environments_project_last_seen_idx").on(
      table.projectId,
      table.environment,
      table.lastSeen.desc(),
    ),
    index("release_project_environments_last_deploy_idx").on(table.lastDeployId),
  ],
)

export const commits = snakeCase.table(
  "commits",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid().notNull(),
    repository: text().notNull(),
    key: text().notNull(),
    message: text(),
    authorName: text(),
    authorEmail: text(),
    committedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("commits_organization_repository_key_idx").on(
      table.organizationId,
      table.repository,
      table.key,
    ),
    index("commits_organization_key_idx").on(table.organizationId, table.key),
  ],
)

export const commitFileChanges = snakeCase.table(
  "commit_file_changes",
  {
    commitId: uuid()
      .notNull()
      .references(() => commits.id, { onDelete: "cascade" }),
    filename: text().notNull(),
    type: text({ enum: COMMIT_FILE_CHANGE_TYPES }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.commitId, table.filename] }),
    check(
      "commit_file_changes_type_check",
      sql`${table.type} in (${fileChangeTypeValues.inlineParams()})`,
    ),
  ],
)

export const releaseCommits = snakeCase.table(
  "release_commits",
  {
    releaseId: uuid()
      .notNull()
      .references(() => releases.id, { onDelete: "cascade" }),
    commitId: uuid()
      .notNull()
      .references(() => commits.id, { onDelete: "cascade" }),
    order: integer().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.releaseId, table.commitId] }),
    uniqueIndex("release_commits_release_order_idx").on(table.releaseId, table.order),
    index("release_commits_commit_idx").on(table.commitId),
    check("release_commits_order_check", sql`${table.order} >= 0`),
  ],
)
