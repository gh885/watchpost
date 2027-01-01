import { DEFAULT_ATTACHMENT_TYPE } from "@watchpost/envelope"
import { sql } from "drizzle-orm"
import { bytea, check, index, integer, snakeCase, text, timestamp, uuid } from "drizzle-orm/pg-core"

export const eventAttachments = snakeCase.table(
  "event_attachments",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: text().notNull(),
    eventId: text().notNull(),
    issueId: uuid(),
    name: text().notNull(),
    type: text().notNull().default(DEFAULT_ATTACHMENT_TYPE),
    contentType: text().notNull().default("application/octet-stream"),
    size: integer().notNull(),
    sha1: text().notNull(),
    data: bytea().notNull(),
    receivedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("event_attachments_project_event_idx").on(
      table.projectId,
      table.eventId,
      table.receivedAt.desc(),
      table.id.desc(),
    ),
    index("event_attachments_project_issue_idx")
      .on(table.projectId, table.issueId, table.receivedAt.desc(), table.id.desc())
      .where(sql`${table.issueId} is not null`),
    index("event_attachments_received_at_idx").on(table.receivedAt),
    check("event_attachments_size_check", sql`${table.size} >= 0`),
  ],
)
