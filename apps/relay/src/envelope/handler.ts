import { RateLimited } from "@watchpost/contract"
import { InvalidError } from "@watchpost/failure"
import { categoryOfEventType, type DataCategory } from "@watchpost/inbox"
import {
  IngestQueue,
  OutcomeStore,
  singleOutcome,
  type OutcomeRecord,
} from "@watchpost/inbox/service"
import type { ProjectId } from "@watchpost/projects"
import { ProjectStore } from "@watchpost/projects/service"
import { nowEpochSeconds } from "@watchpost/runtime/runtime"
import { ByteSize, Effect, Option } from "effect"
import { HttpServerRequest, HttpServerRespondable, HttpServerResponse } from "effect/http"

import { readSentryAuth } from "./auth.ts"
import { readEnvelopeBody } from "./body.ts"
import { readClientReports } from "./client-report.ts"
import {
  persistAttachments,
  persistCheckIns,
  persistFeedback,
  readAttachments,
  readCheckIns,
  readFeedback,
  resolveHeaderEventId,
} from "./items.ts"
import { readEvent } from "./payload.ts"

const QUOTA_WINDOW_SECONDS = 3600
const MAX_ITEMS = 100
const RATE_LIMIT_REASON = "quota_exceeded"
const DEFAULT_MAX_EVENT_BYTES = Number(ByteSize.mebibytes(1))

export const handleEnvelope = Effect.fn("relay.handleEnvelope")(function* ({
  params: { projectId },
  request,
}: {
  readonly params: { readonly projectId: ProjectId }
  readonly request: HttpServerRequest.HttpServerRequest
}) {
  const receivedAt = yield* nowEpochSeconds
  const auth = yield* readSentryAuth(request)
  const config = yield* (yield* ProjectStore).authorize(projectId, auth.sentry_key)
  const outcomes = yield* OutcomeStore
  const configuredLimit = yield* HttpServerRequest.MaxBodySize
  const maxEventBytes =
    configuredLimit === undefined
      ? DEFAULT_MAX_EVENT_BYTES
      : Math.min(Number(configuredLimit), DEFAULT_MAX_EVENT_BYTES)

  const recordOutcome = (
    outcome: OutcomeRecord["outcome"],
    opts?: {
      readonly eventId?: string
      readonly reason?: string
      readonly ignore?: boolean
      readonly category?: DataCategory
    },
  ) => {
    const effect = outcomes.record(projectId, receivedAt, [
      singleOutcome({
        eventId: Option.fromUndefinedOr(opts?.eventId),
        category: opts?.category ?? "error",
        outcome,
        reason: Option.fromUndefinedOr(opts?.reason),
      }),
    ])
    return opts?.ignore === true ? Effect.ignore(effect) : effect
  }

  const envelope = yield* readEnvelopeBody(request).pipe(
    Effect.tapError((error) =>
      recordOutcome("invalid", {
        reason: error._tag === "TooLargeError" ? "too_large" : "invalid_envelope",
        ignore: true,
      }),
    ),
  )
  if (envelope.items.length > MAX_ITEMS) {
    yield* recordOutcome("invalid", { reason: "too_many_items", ignore: true })
    return yield* new InvalidError({ detail: `item 数量超过 ${MAX_ITEMS} 上限` })
  }

  const reports = readClientReports(envelope)
  if (reports.length > 0) yield* outcomes.record(projectId, receivedAt, reports)

  const eventItem = envelope.items.find(
    (item) => item.header.type === "event" || item.header.type === "transaction",
  )
  const itemCategory = categoryOfEventType(eventItem?.header.type ?? "error")

  const event = yield* readEvent(envelope, maxEventBytes).pipe(
    Effect.tapError((error) =>
      recordOutcome("invalid", {
        reason: error._tag === "PayloadTooLarge" ? "payload_too_large" : "invalid_event",
        ignore: true,
        category: itemCategory,
      }),
    ),
  )

  const feedback = yield* readFeedback(envelope).pipe(
    Effect.tapError(() =>
      recordOutcome("invalid", {
        reason: "invalid_feedback",
        ignore: true,
        category: "feedback",
      }),
    ),
  )

  const checkIns = yield* readCheckIns(envelope).pipe(
    Effect.tapError(() =>
      recordOutcome("invalid", {
        reason: "invalid_check_in",
        ignore: true,
        category: "monitor",
      }),
    ),
  )

  const attachments = readAttachments(envelope)

  if (Option.isSome(event)) {
    const category = categoryOfEventType(event.value.event.type)
    const quota = Option.getOrNull(
      category === "transaction" ? config.transactionQuotaPerHour : config.eventQuotaPerHour,
    )
    if (quota !== null) {
      const windowStart = Math.floor(receivedAt / QUOTA_WINDOW_SECONDS) * QUOTA_WINDOW_SECONDS
      const accepted = yield* outcomes.acceptedCount(
        projectId,
        windowStart,
        windowStart + QUOTA_WINDOW_SECONDS,
        Option.some(category),
      )
      if (accepted >= quota) {
        const retryAfter = Math.ceil(windowStart + QUOTA_WINDOW_SECONDS - receivedAt)
        yield* recordOutcome("rate_limited", { reason: RATE_LIMIT_REASON, category })
        const response = yield* HttpServerRespondable.toResponse(
          new RateLimited({ detail: "项目用量超出配额", limit: quota, retry_after: retryAfter }),
        )
        return HttpServerResponse.setHeader(
          response,
          "x-sentry-rate-limits",
          `${retryAfter}:${category}:project:${RATE_LIMIT_REASON}`,
        )
      }
    }
  }

  const primaryEventId = Option.orElse(
    Option.map(event, (value) => value.event.event_id),
    () => Option.map(feedback, (value) => value.event_id),
  )
  const envelopeEventId = Option.orElse(primaryEventId, () => resolveHeaderEventId(envelope))

  yield* persistAttachments({
    projectId,
    eventId: envelopeEventId,
    attachments,
    receivedAt,
    recordOutcome,
  })

  if (Option.isSome(feedback)) {
    yield* persistFeedback({
      projectId,
      feedback: feedback.value,
      receivedAt,
      recordOutcome,
    })
  }

  const checkInGuid = yield* persistCheckIns({
    projectId,
    checkIns,
    receivedAt,
    recordOutcome,
  })

  if (Option.isSome(event)) {
    const category = categoryOfEventType(event.value.event.type)
    const inserted = yield* (yield* IngestQueue).insert({
      version: 1,
      event: { project_id: projectId, event: event.value.event, raw: event.value.raw },
      receivedAt,
      ...(Option.isSome(config.projectRoot) ? { projectRoot: config.projectRoot.value } : {}),
      configRevision: config.revision,
    })
    if (inserted) {
      yield* recordOutcome("accepted", { eventId: event.value.event.event_id, category })
    }
  }

  const responseId = Option.orElse(primaryEventId, () =>
    Option.orElse(checkInGuid, () => (attachments.length > 0 ? envelopeEventId : Option.none())),
  )

  return { id: Option.getOrNull(responseId) }
})
