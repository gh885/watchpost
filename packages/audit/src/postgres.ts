import {
  Db,
  atDatabase,
  decodeMsCursorPage,
  decodeRows,
  epochOf,
  msCursorBefore,
  msCursorEpoch,
  msOrderDesc,
  whenSome,
} from "@watchpost/postgres"
import type { OrganizationId } from "@watchpost/projects"
import { and, eq } from "drizzle-orm"
import { Effect, Layer, Option } from "effect"

import { AuditLogEntrySchema, type AuditRecordInput } from "./model.ts"
import { AuditLogStore, type ListAuditOptions } from "./service.ts"
import { auditLogEntries } from "./tables.ts"

const decodeEntries = decodeRows(AuditLogEntrySchema)

const selection = {
  id: auditLogEntries.id,
  organizationId: auditLogEntries.organizationId,
  actorType: auditLogEntries.actorType,
  actorId: auditLogEntries.actorId,
  actorLabel: auditLogEntries.actorLabel,
  action: auditLogEntries.action,
  targetType: auditLogEntries.targetType,
  targetId: auditLogEntries.targetId,
  targetLabel: auditLogEntries.targetLabel,
}

const record = Effect.fn("AuditLogStore.record")(function* (input: AuditRecordInput) {
  yield* (yield* Db)
    .insert(auditLogEntries)
    .values({
      organizationId: input.organizationId,
      actorType: input.actorType,
      actorId: Option.getOrNull(input.actorId),
      actorLabel: input.actorLabel,
      action: input.action,
      targetType: Option.getOrNull(input.targetType),
      targetId: Option.getOrNull(input.targetId),
      targetLabel: Option.getOrNull(input.targetLabel),
    })
    .pipe(atDatabase)
})

const list = Effect.fn("AuditLogStore.list")(function* (
  organizationId: OrganizationId,
  options: ListAuditOptions,
) {
  const rows = yield* (yield* Db)
    .select({
      ...selection,
      occurredAt: epochOf(auditLogEntries.occurredAt),
      cursorAt: msCursorEpoch(auditLogEntries.occurredAt),
    })
    .from(auditLogEntries)
    .where(
      and(
        eq(auditLogEntries.organizationId, organizationId),
        whenSome(options.cursor, (cursor) =>
          msCursorBefore(
            auditLogEntries.occurredAt,
            auditLogEntries.id,
            cursor.timestamp,
            cursor.id,
          ),
        ),
      ),
    )
    .orderBy(...msOrderDesc(auditLogEntries.occurredAt, auditLogEntries.id))
    .limit(options.limit + 1)
    .pipe(atDatabase)
  return yield* decodeMsCursorPage(rows, options.limit, decodeEntries)
})

export const auditLogLayer = Layer.succeed(
  AuditLogStore,
  AuditLogStore.of({
    record,
    list,
  }),
)
