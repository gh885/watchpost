import { RateLimited } from "@watchpost/contract"
import { filterEvent, matchesAnyOrigin, parseSentAt } from "@watchpost/events"
import { DeniedError, InvalidError } from "@watchpost/failure"
import { categoryOfEventType, type DataCategory } from "@watchpost/inbox"
import { OutcomeStore, singleOutcome, type OutcomeRecord } from "@watchpost/inbox/service"
import type { ProjectId } from "@watchpost/projects"
import { ProjectStore } from "@watchpost/projects/service"
import { nowEpochSeconds } from "@watchpost/runtime/runtime"
import { Duration, Effect, Metric, Option } from "effect"
import { HttpServerRequest, HttpServerRespondable, HttpServerResponse } from "effect/http"

import { readSentryAuth } from "./auth.ts"
import { readEnvelopeBody } from "./body.ts"
import { readClientReports } from "./client-report.ts"
import {
  persistAttachments,
  persistCheckIns,
  persistEvent,
  persistFeedback,
  readAttachments,
  readCheckIns,
  readFeedback,
  resolveHeaderEventId,
} from "./items.ts"
import { DEFAULT_MAX_EVENT_BYTES, readEvent } from "./payload.ts"
import { readRequestMetadata, readRequestOrigin } from "./request-meta.ts"

const QUOTA_WINDOW_SECONDS = Duration.toSeconds(Duration.hours(1))
const MAX_ITEMS = 100
const RATE_LIMIT_REASON = "quota_exceeded"
const relayOutcomes = Metric.frequency("relay.outcomes")
const relayRateLimited = Metric.counter("relay.rate_limited")

const invalidEventOutcomeReason = (error: { readonly _tag: string; readonly reason?: string }) => {
  if (error._tag === "PayloadTooLarge") return "payload_too_large"
  if (error.reason === "EventTooOld") return "event_too_old"
  if (error.reason === "InvalidTransactionTraceContext") return "invalid_transaction"
  return "invalid_event"
}

export const handleEnvelope = Effect.fn("relay.handleEnvelope")(function* ({
  params: { projectId },
  request,
}: {
  readonly params: { readonly projectId: ProjectId }
  readonly request: HttpServerRequest.HttpServerRequest
}) {
  yield* Effect.annotateCurrentSpan({ projectId })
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
      readonly reason?: string
      readonly ignore?: boolean
      readonly category?: DataCategory
    },
  ) => {
    const category = opts?.category ?? "error"
    const effect = Effect.gen(function* () {
      yield* Metric.update(relayOutcomes, `${category}:${outcome}`)
      yield* outcomes.record(projectId, receivedAt, [
        singleOutcome({
          category,
          outcome,
          reason: Option.fromUndefinedOr(opts?.reason),
        }),
      ])
    })
    return opts?.ignore === true ? Effect.ignore(effect) : effect
  }

  const origin = readRequestOrigin(request)
  if (!matchesAnyOrigin(origin, config.allowedDomains)) {
    yield* recordOutcome("invalid", { reason: "cors", ignore: true })
    return yield* new DeniedError({ detail: "请求来源域名不在项目允许列表中" })
  }

  const envelope = yield* readEnvelopeBody(request).pipe(
    Effect.tapError((error) =>
      recordOutcome("invalid", {
        reason: error._tag === "TooLargeError" ? "too_large" : "invalid_envelope",
        ignore: true,
      }),
    ),
  )
  yield* Effect.annotateCurrentSpan({ "envelope.items": envelope.items.length })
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
  const sentAt = parseSentAt(Option.fromUndefinedOr(envelope.header.sent_at))
  const requestMeta = readRequestMetadata(request)

  const event = yield* readEvent(envelope, { maxEventBytes, receivedAt, sentAt }).pipe(
    Effect.tapError((error) =>
      recordOutcome("invalid", {
        reason: invalidEventOutcomeReason(error),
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

  const filteredReason = Option.flatMap(event, (decoded) =>
    filterEvent(
      {
        event: decoded.event,
        raw: decoded.raw,
        clientIp: requestMeta.clientIp,
        userAgent: requestMeta.userAgent,
      },
      config.filters,
    ),
  )

  const activeEvent = Option.isSome(filteredReason) ? Option.none() : event
  if (Option.isSome(event) && Option.isSome(filteredReason)) {
    yield* recordOutcome("filtered", {
      reason: filteredReason.value,
      category: categoryOfEventType(event.value.event.type),
    })
  }

  if (Option.isSome(activeEvent)) {
    const category = categoryOfEventType(activeEvent.value.event.type)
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
        yield* Metric.update(Metric.withAttributes(relayRateLimited, { category }), 1)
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

  if (Option.isNone(filteredReason)) {
    yield* persistAttachments({
      projectId,
      eventId: envelopeEventId,
      attachments,
      receivedAt,
      recordOutcome,
    })
  }

  if (Option.isSome(feedback)) {
    yield* persistFeedback({
      projectId,
      feedback: feedback.value,
      receivedAt,
    })
  }

  const checkInGuid = yield* persistCheckIns({
    projectId,
    checkIns,
    receivedAt,
  })

  if (Option.isSome(activeEvent)) {
    yield* persistEvent({
      projectId,
      event: activeEvent.value,
      receivedAt,
      projectRoot: config.projectRoot,
      configRevision: config.revision,
      ingress: { sentAt, request: requestMeta },
      recordOutcome,
    })
  }

  const responseId = Option.orElse(primaryEventId, () =>
    Option.orElse(checkInGuid, () => (attachments.length > 0 ? envelopeEventId : Option.none())),
  )

  return { id: Option.getOrNull(responseId) }
})
