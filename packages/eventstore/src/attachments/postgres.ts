import { deflateSync, inflateSync } from "node:zlib"

import { NotFoundError } from "@watchpost/failure"
import {
  Db,
  atDatabase,
  attemptDecode,
  decodeRow,
  decodeRows,
  deleteInBatches,
  epochOf,
  msCursorBefore,
  msCursorEpoch,
  msTruncated,
  slicePage,
  toDate,
  whenSome,
  type Queryable,
} from "@watchpost/postgres"
import { and, desc, eq, inArray, isNull, lt, sql } from "drizzle-orm"
import { Effect, Layer, Option } from "effect"
import { Digest } from "effect/crypto"

import { events } from "../events/tables.ts"
import {
  EventAttachmentSchema,
  normalizeAttachmentContentType,
  sanitizeAttachmentName,
} from "./model.ts"
import { AttachmentStore } from "./service.ts"
import { eventAttachments } from "./tables.ts"

const decodeAttachment = decodeRow(EventAttachmentSchema)
const decodeAttachments = decodeRows(EventAttachmentSchema)

const attachmentProjection = {
  id: eventAttachments.id,
  project_id: eventAttachments.projectId,
  event_id: eventAttachments.eventId,
  issue_id: eventAttachments.issueId,
  name: eventAttachments.name,
  type: eventAttachments.type,
  content_type: eventAttachments.contentType,
  size: eventAttachments.size,
  sha1: eventAttachments.sha1,
  received_at: epochOf(eventAttachments.receivedAt),
}

const attachmentTarget = (projectId: string, eventId: string, attachmentId: string) =>
  and(
    eq(eventAttachments.projectId, projectId),
    eq(eventAttachments.eventId, eventId),
    eq(eventAttachments.id, attachmentId),
  )

export const msRowCursor = (row: { readonly cursorAt: number; readonly id: string }) => ({
  timestamp: row.cursorAt,
  id: row.id,
})

export const listAttachmentsByEvents = Effect.fnUntraced(function* (
  db: Queryable,
  projectId: string,
  eventIds: readonly string[],
) {
  if (eventIds.length === 0)
    return new Map<string, readonly (typeof EventAttachmentSchema.Type)[]>()
  const rows = yield* db
    .select(attachmentProjection)
    .from(eventAttachments)
    .where(
      and(
        eq(eventAttachments.projectId, projectId),
        inArray(eventAttachments.eventId, [...eventIds]),
      ),
    )
    .orderBy(desc(eventAttachments.receivedAt), desc(eventAttachments.id))
    .pipe(atDatabase)
  const decoded = yield* decodeAttachments(rows)
  const grouped = new Map<string, (typeof EventAttachmentSchema.Type)[]>()
  for (const item of decoded) {
    const list = grouped.get(item.event_id)
    if (list === undefined) grouped.set(item.event_id, [item])
    else list.push(item)
  }
  return grouped
})

export const attachmentStoreLayer = Layer.effect(
  AttachmentStore,
  Effect.gen(function* () {
    const digest = yield* Digest.Digest
    return AttachmentStore.of({
      save: Effect.fn("AttachmentStore.save")(function* (input) {
        const db = yield* Db
        const name = sanitizeAttachmentName(input.name)
        const contentType = normalizeAttachmentContentType(input.contentType, name)
        const sha1 = yield* digest.digestHex(Digest.sha1, input.data)
        const compressed = deflateSync(Buffer.from(input.data))

        let resolvedIssueId: string | null = Option.getOrNull(input.issueId)
        if (resolvedIssueId === null) {
          const [found] = yield* db
            .select({ issueId: events.issueId })
            .from(events)
            .where(and(eq(events.projectId, input.projectId), eq(events.eventId, input.eventId)))
            .limit(1)
            .pipe(atDatabase)
          resolvedIssueId = found?.issueId ?? null
        }

        const [row] = yield* db
          .insert(eventAttachments)
          .values({
            projectId: input.projectId,
            eventId: input.eventId,
            issueId: resolvedIssueId,
            name,
            type: input.type,
            contentType,
            size: input.data.byteLength,
            sha1,
            data: compressed,
            receivedAt: toDate(input.receivedAt),
          })
          .returning(attachmentProjection)
          .pipe(atDatabase)
        if (row === undefined) return yield* new NotFoundError()
        return yield* decodeAttachment(row)
      }),

      attachIssue: Effect.fn("AttachmentStore.attachIssue")(
        function* (projectId, eventId, issueId) {
          const db = yield* Db
          const updated = yield* db
            .update(eventAttachments)
            .set({ issueId })
            .where(
              and(
                eq(eventAttachments.projectId, projectId),
                eq(eventAttachments.eventId, eventId),
                isNull(eventAttachments.issueId),
              ),
            )
            .returning({ id: eventAttachments.id })
            .pipe(atDatabase)
          return updated.length
        },
      ),

      listByEvent: Effect.fn("AttachmentStore.listByEvent")(function* (projectId, eventId) {
        const rows = yield* (yield* Db)
          .select(attachmentProjection)
          .from(eventAttachments)
          .where(
            and(eq(eventAttachments.projectId, projectId), eq(eventAttachments.eventId, eventId)),
          )
          .orderBy(desc(eventAttachments.receivedAt), desc(eventAttachments.id))
          .pipe(atDatabase)
        return yield* decodeAttachments(rows)
      }),

      listByIssue: Effect.fn("AttachmentStore.listByIssue")(
        function* (projectId, issueId, options) {
          const rows = yield* (yield* Db)
            .select({
              ...attachmentProjection,
              cursorAt: msCursorEpoch(eventAttachments.receivedAt),
            })
            .from(eventAttachments)
            .where(
              and(
                eq(eventAttachments.projectId, projectId),
                eq(eventAttachments.issueId, issueId),
                whenSome(options.cursor, (cursor) =>
                  msCursorBefore(
                    eventAttachments.receivedAt,
                    eventAttachments.id,
                    cursor.timestamp,
                    cursor.id,
                  ),
                ),
              ),
            )
            .orderBy(desc(msTruncated(eventAttachments.receivedAt)), desc(eventAttachments.id))
            .limit(options.limit + 1)
            .pipe(atDatabase)
          const page = slicePage(rows, options.limit, msRowCursor)
          return {
            items: yield* decodeAttachments(page.items),
            nextCursor: page.nextCursor,
          }
        },
      ),

      countByIssue: Effect.fn("AttachmentStore.countByIssue")(function* (projectId, issueId) {
        const [row] = yield* (yield* Db)
          .select({ count: sql<number>`count(*)::int` })
          .from(eventAttachments)
          .where(
            and(eq(eventAttachments.projectId, projectId), eq(eventAttachments.issueId, issueId)),
          )
          .pipe(atDatabase)
        return row?.count ?? 0
      }),

      get: Effect.fn("AttachmentStore.get")(function* (projectId, eventId, attachmentId) {
        const [row] = yield* (yield* Db)
          .select(attachmentProjection)
          .from(eventAttachments)
          .where(attachmentTarget(projectId, eventId, attachmentId))
          .limit(1)
          .pipe(atDatabase)
        if (row === undefined) return yield* new NotFoundError()
        return yield* decodeAttachment(row)
      }),

      download: Effect.fn("AttachmentStore.download")(function* (projectId, eventId, attachmentId) {
        const [row] = yield* (yield* Db)
          .select({
            ...attachmentProjection,
            data: eventAttachments.data,
          })
          .from(eventAttachments)
          .where(attachmentTarget(projectId, eventId, attachmentId))
          .limit(1)
          .pipe(atDatabase)
        if (row === undefined) return yield* new NotFoundError()
        const { data: compressed, ...meta } = row
        const attachment = yield* decodeAttachment(meta)
        const decompressed = yield* attemptDecode(() => new Uint8Array(inflateSync(compressed)))
        return { attachment, data: decompressed }
      }),

      remove: Effect.fn("AttachmentStore.remove")(function* (projectId, eventId, attachmentId) {
        const deleted = yield* (yield* Db)
          .delete(eventAttachments)
          .where(attachmentTarget(projectId, eventId, attachmentId))
          .returning({ id: eventAttachments.id })
          .pipe(atDatabase)
        if (deleted.length === 0) return yield* new NotFoundError()
        return undefined
      }),

      prune: Effect.fn("AttachmentStore.prune")(function* (before, batchSize) {
        return yield* deleteInBatches(
          yield* Db,
          eventAttachments,
          lt(eventAttachments.receivedAt, before),
          batchSize,
        )
      }),
    })
  }),
)
