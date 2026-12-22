import { InvalidPayload, PayloadTooLarge } from "@watchpost/contract"
import {
  decodeAttachments,
  decodeFeedback,
  type DecodedAttachment,
  type DecodedFeedback,
  type Envelope,
  type FeedbackErrorCode,
} from "@watchpost/envelope"
import { EventIdSchema, type EventId } from "@watchpost/events/interfaces"
import { MAX_ATTACHMENT_BYTES } from "@watchpost/eventstore"
import { AttachmentStore, UserFeedbackStore } from "@watchpost/eventstore/service"
import type { DataCategory } from "@watchpost/inbox"
import type { IngestError, OutcomeRecord } from "@watchpost/inbox/service"
import type { Db } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { Effect, Option, Schema } from "effect"

const FEEDBACK_ERROR_DETAIL = {
  MalformedPayload: "用户反馈载荷无法解析",
  InvalidEventId: "反馈关联的事件 ID 必须为 32 位小写十六进制字符串",
  EmptyMessage: "用户反馈内容不能为空",
  MessageTooLarge: "用户反馈内容超出 4096 字符上限",
} satisfies Record<FeedbackErrorCode, string>

const decodeEventId = Schema.decodeUnknownOption(EventIdSchema)

export type OutcomeRecorder = (
  outcome: OutcomeRecord["outcome"],
  opts?: {
    readonly eventId?: string
    readonly reason?: string
    readonly ignore?: boolean
    readonly category?: DataCategory
  },
) => Effect.Effect<void, IngestError, Db>

export const readFeedback = Effect.fnUntraced(function* (envelope: Envelope) {
  return yield* decodeFeedback(envelope).pipe(
    Effect.mapError(
      ({ reason }) => new InvalidPayload({ detail: FEEDBACK_ERROR_DETAIL[reason], reason }),
    ),
  )
})

export const readAttachments = (envelope: Envelope): readonly DecodedAttachment[] =>
  decodeAttachments(envelope)

export const resolveHeaderEventId = (envelope: Envelope): Option.Option<EventId> => {
  const raw = envelope.header.event_id
  if (raw === undefined) return Option.none()
  return decodeEventId(raw.trim().replaceAll("-", "").toLowerCase())
}

export const persistAttachments = Effect.fnUntraced(function* ({
  projectId,
  eventId,
  attachments,
  receivedAt,
  recordOutcome,
}: {
  readonly projectId: ProjectId
  readonly eventId: Option.Option<EventId>
  readonly attachments: readonly DecodedAttachment[]
  readonly receivedAt: number
  readonly recordOutcome: OutcomeRecorder
}) {
  if (attachments.length === 0) return undefined
  if (Option.isNone(eventId)) {
    yield* recordOutcome("invalid", {
      reason: "missing_event_id",
      category: "attachment",
      ignore: true,
    })
    return yield* new InvalidPayload({
      detail: "附件缺少有效的事件 ID",
      reason: "InvalidEventId",
    })
  }
  const store = yield* AttachmentStore
  for (const attachment of attachments) {
    if (attachment.data.byteLength > MAX_ATTACHMENT_BYTES) {
      yield* recordOutcome("invalid", {
        eventId: eventId.value,
        reason: "payload_too_large",
        category: "attachment",
        ignore: true,
      })
      return yield* new PayloadTooLarge({
        detail: "附件体积超出上限",
        limit: MAX_ATTACHMENT_BYTES,
      })
    }
    yield* store.save({
      projectId,
      eventId: eventId.value,
      issueId: Option.none(),
      name: attachment.filename,
      type: attachment.attachmentType,
      contentType: attachment.contentType,
      data: attachment.data,
      receivedAt,
    })
    yield* recordOutcome("accepted", {
      eventId: eventId.value,
      category: "attachment",
    })
  }
  return undefined
})

export const persistFeedback = Effect.fnUntraced(function* ({
  projectId,
  feedback,
  receivedAt,
  recordOutcome,
}: {
  readonly projectId: ProjectId
  readonly feedback: DecodedFeedback
  readonly receivedAt: number
  readonly recordOutcome: OutcomeRecorder
}) {
  const store = yield* UserFeedbackStore
  const result = yield* store.save({
    projectId,
    eventId: feedback.event_id,
    associatedEventId: feedback.associated_event_id,
    source: feedback.source,
    name: feedback.name,
    email: feedback.email,
    message: feedback.message,
    url: feedback.url,
    environment: feedback.environment,
    release: feedback.release,
    timestamp: feedback.timestamp,
    receivedAt,
  })
  if (result.kind === "created" || result.kind === "updated") {
    yield* recordOutcome("accepted", {
      eventId: feedback.event_id,
      category: "feedback",
    })
  } else if (result.kind === "conflict") {
    yield* recordOutcome("invalid", {
      eventId: feedback.event_id,
      reason: "duplicate_report",
      category: "feedback",
      ignore: true,
    })
  }
})
