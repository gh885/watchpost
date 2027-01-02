import { InvalidPayload, PayloadTooLarge } from "@watchpost/contract"
import {
  MAX_ATTACHMENT_BYTES,
  decodeCheckIns,
  decodeFeedback,
  type CheckInErrorCode,
  type DecodedAttachment,
  type DecodedCheckIn,
  type DecodedFeedback,
  type Envelope,
  type FeedbackDecodeOptions,
  type FeedbackErrorCode,
} from "@watchpost/envelope"
import {
  EventIdSchema,
  ProjectEventSchema,
  normalize,
  type EventId,
  type RequestMetadata,
} from "@watchpost/events"
import { categoryOfEventType, type DataCategory } from "@watchpost/inbox"
import {
  IngestItemQueue,
  IngestQueue,
  type IngestError,
  type OutcomeRecord,
} from "@watchpost/inbox/db"
import { atDecode, type Db } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/wire"
import { Effect, Option, Schema } from "effect"
import { SecureRandom } from "effect/crypto"
import { Hex } from "effect/encoding"

import type { RelayAcceptedEvent } from "./payload.ts"

const ITEM_WRITE_CONCURRENCY = 4

const FEEDBACK_ERROR_DETAIL = {
  MalformedPayload: "用户反馈载荷无法解析",
  InvalidEventId: "反馈关联的事件 ID 必须为 32 位小写十六进制字符串",
  EmptyMessage: "用户反馈内容不能为空",
  MessageTooLarge: "用户反馈内容超出 4096 字符上限",
} satisfies Record<FeedbackErrorCode, string>

const CHECKIN_ERROR_DETAIL = {
  MalformedPayload: "Cron 签到载荷无法解析",
  InvalidCheckInId: "check_in_id 必须为 32 位十六进制 UUID",
  InvalidMonitorSlug: "monitor_slug 不能为空且只能包含字母、数字、下划线或连字符",
  InvalidStatus: "签到状态仅支持 ok、error 或 in_progress",
  InvalidDuration: "签到耗时必须为合法的非负秒数且不超过 7 天",
} satisfies Record<CheckInErrorCode, string>

const decodeEventId = Schema.decodeUnknownOption(EventIdSchema)
const decodeProjectEvent = Schema.decodeEffect(ProjectEventSchema)

export type OutcomeRecorder = (
  outcome: OutcomeRecord["outcome"],
  opts?: {
    readonly reason?: string
    readonly ignore?: boolean
    readonly category?: DataCategory
  },
) => Effect.Effect<void, IngestError, Db>

export const readFeedback = Effect.fnUntraced(function* (
  envelope: Envelope,
  options?: FeedbackDecodeOptions,
) {
  return yield* decodeFeedback(envelope, options).pipe(
    Effect.mapError(
      ({ reason }) => new InvalidPayload({ detail: FEEDBACK_ERROR_DETAIL[reason], reason }),
    ),
  )
})

export const readCheckIns = Effect.fnUntraced(function* (envelope: Envelope) {
  return yield* decodeCheckIns(envelope).pipe(
    Effect.mapError(
      ({ reason }) => new InvalidPayload({ detail: CHECKIN_ERROR_DETAIL[reason], reason }),
    ),
  )
})

export const resolveHeaderEventId = (envelope: Envelope): Option.Option<EventId> => {
  const raw = envelope.header.event_id
  if (raw === undefined) return Option.none()
  return decodeEventId(raw.trim().replaceAll("-", "").toLowerCase())
}

export const persistEvent = Effect.fnUntraced(function* ({
  projectId,
  event,
  receivedAt,
  projectRoot,
  configRevision,
  request,
  recordOutcome,
}: {
  readonly projectId: ProjectId
  readonly event: RelayAcceptedEvent
  readonly receivedAt: number
  readonly projectRoot: Option.Option<string>
  readonly configRevision: number
  readonly request: RequestMetadata
  readonly recordOutcome: OutcomeRecorder
}) {
  const normalized = yield* decodeProjectEvent(
    normalize(
      { project_id: projectId, event: event.event, raw: event.raw },
      {
        now: receivedAt,
        projectRoot,
        ingress: Option.some({ drift: event.drift, request }),
      },
    ),
  ).pipe(atDecode)
  const category = categoryOfEventType(normalized.event.type)
  const queue = yield* IngestQueue
  const inserted = yield* queue.insert({
    version: 1,
    event: normalized,
    receivedAt,
    projectRoot,
    configRevision,
  })
  if (inserted) {
    yield* recordOutcome("accepted", { category })
  }
})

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
  if (attachments.some((attachment) => attachment.data.byteLength > MAX_ATTACHMENT_BYTES)) {
    yield* recordOutcome("invalid", {
      reason: "payload_too_large",
      category: "attachment",
      ignore: true,
    })
    return yield* new PayloadTooLarge({
      detail: "附件体积超出上限",
      limit: MAX_ATTACHMENT_BYTES,
    })
  }
  const queue = yield* IngestItemQueue
  yield* Effect.forEach(
    attachments,
    (attachment) =>
      Effect.gen(function* () {
        yield* queue.insert({
          payload: {
            version: 1,
            kind: "attachment",
            projectId,
            eventId: eventId.value,
            filename: attachment.filename,
            attachmentType: attachment.attachmentType,
            contentType: attachment.contentType,
            receivedAt,
          },
          blob: attachment.data,
        })
        yield* recordOutcome("accepted", {
          category: "attachment",
        })
      }),
    { concurrency: ITEM_WRITE_CONCURRENCY, discard: true },
  )
  return undefined
})

export const persistFeedback = Effect.fnUntraced(function* ({
  projectId,
  feedback,
  receivedAt,
}: {
  readonly projectId: ProjectId
  readonly feedback: DecodedFeedback
  readonly receivedAt: number
}) {
  const queue = yield* IngestItemQueue
  yield* queue.insert({
    payload: {
      version: 1,
      kind: "feedback",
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
    },
  })
})

export const persistCheckIns = Effect.fnUntraced(function* ({
  projectId,
  checkIns,
  receivedAt,
}: {
  readonly projectId: ProjectId
  readonly checkIns: readonly DecodedCheckIn[]
  readonly receivedAt: number
}) {
  if (checkIns.length === 0) return Option.none<string>()
  const queue = yield* IngestItemQueue
  const random = yield* SecureRandom.SecureRandom
  const items = yield* Effect.forEach(
    checkIns,
    (checkIn) =>
      Effect.gen(function* () {
        if (Option.isSome(checkIn.check_in_id) || checkIn.use_latest) {
          return { checkIn, checkInId: checkIn.check_in_id }
        }
        const bytes = yield* random.randomBytes(16)
        return { checkIn, checkInId: Option.some(Hex.encode(bytes)) }
      }),
    { concurrency: 1 },
  )
  yield* Effect.forEach(
    items,
    ({ checkIn, checkInId }) =>
      queue.insert({
        payload: {
          version: 1,
          kind: "check_in",
          projectId,
          monitorSlug: checkIn.monitor_slug,
          checkInId,
          useLatest: checkIn.use_latest,
          status: checkIn.status,
          environment: checkIn.environment,
          durationMs: checkIn.duration_ms,
          release: checkIn.release,
          traceId: checkIn.trace_id,
          monitorConfig: checkIn.monitor_config,
          receivedAt,
        },
      }),
    { concurrency: ITEM_WRITE_CONCURRENCY, discard: true },
  )
  return items.reduce<Option.Option<string>>(
    (lastGuid, item) => (Option.isSome(item.checkInId) ? item.checkInId : lastGuid),
    Option.none(),
  )
})
