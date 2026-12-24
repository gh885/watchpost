import { InvalidPayload, PayloadTooLarge } from "@watchpost/contract"
import {
  decodeAttachments,
  decodeCheckIns,
  decodeFeedback,
  type CheckInErrorCode,
  type DecodedAttachment,
  type DecodedCheckIn,
  type DecodedEvent,
  type DecodedFeedback,
  type Envelope,
  type FeedbackErrorCode,
} from "@watchpost/envelope"
import { normalize, type IngressContext } from "@watchpost/events"
import { EventIdSchema, ProjectEventSchema, type EventId } from "@watchpost/events/interfaces"
import { MAX_ATTACHMENT_BYTES } from "@watchpost/eventstore"
import { AttachmentStore, UserFeedbackStore } from "@watchpost/eventstore/service"
import { categoryOfEventType, type DataCategory } from "@watchpost/inbox"
import { IngestQueue, type IngestError, type OutcomeRecord } from "@watchpost/inbox/service"
import { CronMonitorStore } from "@watchpost/monitors/service"
import { atDecode, type Db } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { Effect, Option, Schema } from "effect"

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

export const readCheckIns = Effect.fnUntraced(function* (envelope: Envelope) {
  return yield* decodeCheckIns(envelope).pipe(
    Effect.mapError(
      ({ reason }) => new InvalidPayload({ detail: CHECKIN_ERROR_DETAIL[reason], reason }),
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

export const persistEvent = Effect.fnUntraced(function* ({
  projectId,
  event,
  receivedAt,
  projectRoot,
  configRevision,
  ingress,
  recordOutcome,
}: {
  readonly projectId: ProjectId
  readonly event: DecodedEvent
  readonly receivedAt: number
  readonly projectRoot: Option.Option<string>
  readonly configRevision: number
  readonly ingress: IngressContext
  readonly recordOutcome: OutcomeRecorder
}) {
  const normalized = yield* decodeProjectEvent(
    normalize(
      { project_id: projectId, event: event.event, raw: event.raw },
      { now: receivedAt, projectRoot, ingress: Option.some(ingress) },
    ),
  ).pipe(atDecode)
  const category = categoryOfEventType(normalized.event.type)
  const inserted = yield* (yield* IngestQueue).insert({
    version: 1,
    event: normalized,
    receivedAt,
    ...(Option.isSome(projectRoot) ? { projectRoot: projectRoot.value } : {}),
    configRevision,
  })
  if (inserted) {
    yield* recordOutcome("accepted", { eventId: normalized.event.event_id, category })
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

export const persistCheckIns = Effect.fnUntraced(function* ({
  projectId,
  checkIns,
  receivedAt,
  recordOutcome,
}: {
  readonly projectId: ProjectId
  readonly checkIns: readonly DecodedCheckIn[]
  readonly receivedAt: number
  readonly recordOutcome: OutcomeRecorder
}) {
  if (checkIns.length === 0) return Option.none<string>()
  const store = yield* CronMonitorStore
  let lastGuid: Option.Option<string> = Option.none()
  for (const checkIn of checkIns) {
    const result = yield* store.recordCheckIn({
      projectId,
      monitorSlug: checkIn.monitor_slug,
      checkInId: checkIn.check_in_id,
      useLatest: checkIn.use_latest,
      status: checkIn.status,
      environment: checkIn.environment,
      durationMs: checkIn.duration_ms,
      release: checkIn.release,
      traceId: checkIn.trace_id,
      monitorConfig: checkIn.monitor_config,
      receivedAt,
    })
    if (result.outcome === "accepted") {
      lastGuid = Option.some(result.checkIn.guid)
      yield* recordOutcome("accepted", {
        eventId: result.checkIn.guid,
        category: "monitor",
      })
    } else {
      yield* recordOutcome("filtered", {
        ...(Option.isSome(checkIn.check_in_id) ? { eventId: checkIn.check_in_id.value } : {}),
        reason: result.reason,
        category: "monitor",
        ignore: true,
      })
    }
  }
  return lastGuid
})
