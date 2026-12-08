import type { OrganizationId, ProjectId, TeamId } from "../model.ts"
import { sql } from "drizzle-orm"
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

export const projects = pgTable(
  "projects",
  {
    id: text("id").$type<ProjectId>().primaryKey(),
    organizationId: uuid("organization_id").$type<OrganizationId>().notNull(),
    slug: text("slug").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    configRevision: integer("config_revision").notNull().default(1),
    projectRoot: text("project_root"),
    platform: text("platform"),
  },
  (table) => [
    uniqueIndex("projects_organization_slug_idx").on(table.organizationId, table.slug),
    check("projects_config_revision_check", sql`${table.configRevision} > 0`),
  ],
)

export const projectTeams = pgTable(
  "project_teams",
  {
    projectId: text("project_id")
      .$type<ProjectId>()
      .notNull()
      .references(() => projects.id),
    teamId: uuid("team_id").$type<TeamId>().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.projectId, table.teamId] }),
    index("project_teams_team_idx").on(table.teamId),
  ],
)

export const projectKeys = pgTable(
  "project_keys",
  {
    publicKey: text("public_key").primaryKey(),
    projectId: text("project_id")
      .$type<ProjectId>()
      .notNull()
      .references(() => projects.id),
    enabled: boolean("enabled").notNull().default(true),
  },
  (table) => [index("project_keys_project_idx").on(table.projectId)],
)
