import type { ProjectId } from "@watchpost/interfaces"
import { boolean, index, integer, pgTable, text, uuid } from "drizzle-orm/pg-core"

export const projects = pgTable("projects", {
  id: text("id").$type<ProjectId>().primaryKey(),
  enabled: boolean("enabled").notNull().default(true),
  configRevision: integer("config_revision").notNull().default(1),
  projectRoot: text("project_root"),
})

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

export const projectTokens = pgTable(
  "project_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tokenHash: text("token_hash").notNull().unique(),
    projectId: text("project_id")
      .$type<ProjectId>()
      .notNull()
      .references(() => projects.id),
    enabled: boolean("enabled").notNull().default(true),
  },
  (table) => [index("project_tokens_project_idx").on(table.projectId)],
)
