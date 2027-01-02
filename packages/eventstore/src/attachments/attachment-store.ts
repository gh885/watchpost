import { deflateSync, inflateSync } from "node:zlib"

import type { EventId } from "@watchpost/events"
import { NotFoundError } from "@watchpost/failure"
import {
  Db,
  atDatabase,
  attemptDecode,
  decodeMsCursorPage,
  deleteInBatches,
  lockEventLink,
  msCursorBefore,
  msCursorEpoch,
  msOrderDesc,
  toDate,
  whenSome,
} from "@watchpost/postgres"
import type { Cursor, Page, IssueId, ProjectId } from "@watchpost/wire"
import { and, desc, eq, isNull, lt, sql } from "drizzle-orm"
import { Context, Effect, Option, Layer } from "effect"
import { Digest } from "effect/crypto"

import type { StoreError } from "../events/event-store.ts"
import { events } from "../events/schema.ts"
import {
  type AttachmentId,
  type EventAttachment,
  normalizeAttachmentContentType,
  sanitizeAttachmentName,
} from "./model.ts"
import { attachmentProjection, decodeAttachment, decodeAttachments } from "./projections.ts"
import { eventAttachments } from "./schema.ts"

export type SaveAttachmentInput = {
  readonly projectId: ProjectId
  readonly eventId: EventId
  readonly issueId: Option.Option<IssueId>
  readonly name: string
  readonly type: string
  readonly contentType: Option.Option<string>
  readonly data: Uint8Array
  readonly receivedAt: number
}

export type DownloadedAttachment = {
  readonly attachment: EventAttachment
  readonly data: Uint8Array
}

export type ListIssueAttachmentsOptions = {
  readonly limit: number
  readonly cursor: Option.Option<Cursor>
}

const attachmentTarget = (projectId: string, eventId: string, attachmentId: string) =>
  and(
    eq(eventAttachments.projectId, projectId),
    eq(eventAttachments.eventId, eventId),
    eq(eventAttachments.id, attachmentId),
  )

/** @effect-expect-leaking Db */
export class AttachmentStore extends Context.Service<
  AttachmentStore,
  {
    readonly save: (input: SaveAttachmentInput) => Effect.Effect<EventAttachment, StoreError, Db>
    readonly attachIssue: (
      projectId: ProjectId,
      eventId: EventId,
      issueId: IssueId,
    ) => Effect.Effect<number, StoreError, Db>
    readonly listByEvent: (
      projectId: ProjectId,
      eventId: EventId,
    ) => Effect.Effect<readonly EventAttachment[], StoreError, Db>
    readonly listByIssue: (
      projectId: ProjectId,
      issueId: IssueId,
      options: ListIssueAttachmentsOptions,
    ) => Effect.Effect<Page<EventAttachment>, StoreError, Db>
    readonly countByIssue: (
      projectId: ProjectId,
      issueId: IssueId,
    ) => Effect.Effect<number, StoreError, Db>
    readonly get: (
      projectId: ProjectId,
      eventId: EventId,
      attachmentId: AttachmentId,
    ) => Effect.Effect<EventAttachment, StoreError, Db>
    readonly download: (
      projectId: ProjectId,
      eventId: EventId,
      attachmentId: AttachmentId,
    ) => Effect.Effect<DownloadedAttachment, StoreError, Db>
    readonly remove: (
      projectId: ProjectId,
      eventId: EventId,
      attachmentId: AttachmentId,
    ) => Effect.Effect<void, StoreError, Db>
    readonly prune: (before: Date, batchSize: number) => Effect.Effect<number, StoreError, Db>
  }
>()("watchpost/eventstore/AttachmentStore") {
  static readonly layer = Layer.effect(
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
            yield* lockEventLink(db, input.projectId, input.eventId)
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
          const db = yield* Db
          const rows = yield* db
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
            const db = yield* Db
            const rows = yield* db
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
              .orderBy(...msOrderDesc(eventAttachments.receivedAt, eventAttachments.id))
              .limit(options.limit + 1)
              .pipe(atDatabase)
            return yield* decodeMsCursorPage(rows, options.limit, decodeAttachments)
          },
        ),

        countByIssue: Effect.fn("AttachmentStore.countByIssue")(function* (projectId, issueId) {
          const db = yield* Db
          const [row] = yield* db
            .select({ count: sql<number>`count(*)::int` })
            .from(eventAttachments)
            .where(
              and(eq(eventAttachments.projectId, projectId), eq(eventAttachments.issueId, issueId)),
            )
            .pipe(atDatabase)
          return row?.count ?? 0
        }),

        get: Effect.fn("AttachmentStore.get")(function* (projectId, eventId, attachmentId) {
          const db = yield* Db
          const [row] = yield* db
            .select(attachmentProjection)
            .from(eventAttachments)
            .where(attachmentTarget(projectId, eventId, attachmentId))
            .limit(1)
            .pipe(atDatabase)
          if (row === undefined) return yield* new NotFoundError()
          return yield* decodeAttachment(row)
        }),

        download: Effect.fn("AttachmentStore.download")(
          function* (projectId, eventId, attachmentId) {
            const db = yield* Db
            const [row] = yield* db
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
          },
        ),

        remove: Effect.fn("AttachmentStore.remove")(function* (projectId, eventId, attachmentId) {
          const db = yield* Db
          const deleted = yield* db
            .delete(eventAttachments)
            .where(attachmentTarget(projectId, eventId, attachmentId))
            .returning({ id: eventAttachments.id })
            .pipe(atDatabase)
          if (deleted.length === 0) return yield* new NotFoundError()
          return undefined
        }),

        prune: Effect.fn("AttachmentStore.prune")(function* (before, batchSize) {
          const db = yield* Db
          return yield* deleteInBatches(
            db,
            eventAttachments,
            lt(eventAttachments.receivedAt, before),
            batchSize,
          )
        }),
      })
    }),
  )
}
