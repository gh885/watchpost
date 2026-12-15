import { boolean, index, snakeCase, text, timestamp } from "drizzle-orm/pg-core"

import { projects } from "../project/tables.ts"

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
