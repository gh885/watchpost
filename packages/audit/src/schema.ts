import { enumCheck } from "@watchpost/postgres"
import { sql } from "drizzle-orm"
import { index, snakeCase, text, timestamp, uuid } from "drizzle-orm/pg-core"

import { AUDIT_ACTION_VALUES, AUDIT_ACTOR_TYPE_VALUES, AUDIT_TARGET_TYPE_VALUES } from "./model.ts"

export const auditLogEntries = snakeCase.table(
  "audit_log_entry",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid().notNull(),
    actorType: text({ enum: AUDIT_ACTOR_TYPE_VALUES }).notNull(),
    actorId: text(),
    actorLabel: text().notNull(),
    action: text({ enum: AUDIT_ACTION_VALUES }).notNull(),
    targetType: text({ enum: AUDIT_TARGET_TYPE_VALUES }),
    targetId: text(),
    targetLabel: text(),
    occurredAt: timestamp({ withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (table) => [
    index("audit_log_entry_organization_occurred_idx").on(
      table.organizationId,
      table.occurredAt.desc(),
      table.id.desc(),
    ),
    enumCheck("audit_log_entry_actor_type_check", table.actorType, AUDIT_ACTOR_TYPE_VALUES),
    enumCheck("audit_log_entry_action_check", table.action, AUDIT_ACTION_VALUES),
    enumCheck("audit_log_entry_target_type_check", table.targetType, AUDIT_TARGET_TYPE_VALUES),
  ],
)
