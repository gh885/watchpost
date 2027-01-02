import { RateLimited } from "@watchpost/contract"
import { decodeAttachments } from "@watchpost/envelope"
import { computeClockDrift, parseSentAt } from "@watchpost/events"
import { DeniedError, InvalidError } from "@watchpost/failure"
import { categoryOfEventType } from "@watchpost/inbox"
import { OutcomeStore, singleOutcome } from "@watchpost/inbox/db"
import { ProjectStore } from "@watchpost/projects/db"
import { nowEpochSeconds } from "@watchpost/runtime/runtime"
import type { ProjectId } from "@watchpost/wire"
import { Duration, Effect, Metric, Option, Result } from "effect"
import { HttpServerRequest, HttpServerRespondable, HttpServerResponse } from "effect/http"

import { matchesAnyOrigin } from "../filter/origin.ts"
import { filterEvent } from "../filter/rules.ts"
import { QuotaGate } from "../quota-gate.ts"
import { readSentryAuth } from "./auth.ts"
import { readEnvelopeBody } from "./body.ts"
import { readClientReports } from "./client-report.ts"
import {
  persistAttachments,
  persistCheckIns,
  persistEvent,
  persistFeedback,
  readCheckIns,
  readFeedback,
  resolveHeaderEventId,
  type OutcomeRecorder,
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
  const projects = yield* ProjectStore
  const config = yield* projects.authorize(projectId, auth.sentry_key)
  const outcomes = yield* OutcomeStore
  const configuredLimit = yield* HttpServerRequest.MaxBodySize
  const maxEventBytes =
    configuredLimit === undefined
      ? DEFAULT_MAX_EVENT_BYTES
      : Math.min(Number(configuredLimit), DEFAULT_MAX_EVENT_BYTES)

  const recordOutcome: OutcomeRecorder = (
    outcome,
    { category = "error", reason, ignore = false } = {},
  ) => {
    const effect = Effect.gen(function* () {
      yield* Metric.update(relayOutcomes, `${category}:${outcome}`)
      yield* outcomes.record(projectId, receivedAt, [
        singleOutcome({
          category,
          outcome,
          reason: Option.fromUndefinedOr(reason),
        }),
      ])
    })
    return ignore ? Effect.ignore(effect) : effect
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

  const sentAt = parseSentAt(Option.fromUndefinedOr(envelope.header.sent_at))
  const drift = computeClockDrift(sentAt, receivedAt)
  const requestMeta = readRequestMetadata(request)

  const eventResult = yield* readEvent(envelope, { maxEventBytes, receivedAt, drift })
  if (Result.isFailure(eventResult)) {
    yield* recordOutcome("invalid", {
      reason: invalidEventOutcomeReason(eventResult.failure.error),
      ignore: true,
      category: eventResult.failure.category,
    })
    return yield* eventResult.failure.error
  }
  const event = eventResult.success

  const feedback = yield* readFeedback(envelope, { receivedAt, drift }).pipe(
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

  const attachments = decodeAttachments(envelope)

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

  const persistEnvelope = Effect.gen(function* () {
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
        request: requestMeta,
        recordOutcome,
      })
    }
    return checkInGuid
  })

  const primaryEventId = Option.orElse(
    Option.map(event, (value) => value.event.event_id),
    () => Option.map(feedback, (value) => value.event_id),
  )
  const envelopeEventId = Option.orElse(primaryEventId, () => resolveHeaderEventId(envelope))
  const quotaCategory = Option.map(activeEvent, (value) => categoryOfEventType(value.event.type))
  const quota = Option.flatMap(quotaCategory, (category) =>
    category === "transaction" ? config.transactionQuotaPerHour : config.eventQuotaPerHour,
  )

  let checkInGuid: Option.Option<string>
  if (Option.isSome(quotaCategory) && Option.isSome(quota)) {
    const category = quotaCategory.value
    const limit = quota.value
    const gate = yield* QuotaGate
    const windowStart = Math.floor(receivedAt / QUOTA_WINDOW_SECONDS) * QUOTA_WINDOW_SECONDS
    const windowEnd = windowStart + QUOTA_WINDOW_SECONDS
    const decision = yield* gate.withPermit(
      `${projectId}:${category}`,
      Effect.gen(function* () {
        const accepted = yield* outcomes.acceptedCount(
          projectId,
          windowStart,
          windowEnd,
          Option.some(category),
        )
        if (accepted >= limit) {
          const retryAfter = Math.ceil(windowEnd - receivedAt)
          yield* Metric.update(Metric.withAttributes(relayRateLimited, { category }), 1)
          yield* recordOutcome("rate_limited", { reason: RATE_LIMIT_REASON, category })
          return { limited: true as const, retryAfter }
        }
        const guid = yield* persistEnvelope
        return { limited: false as const, checkInGuid: guid }
      }),
    )
    if (decision.limited) {
      const response = yield* HttpServerRespondable.toResponse(
        new RateLimited({
          detail: "项目用量超出配额",
          limit,
          retry_after: decision.retryAfter,
        }),
      )
      return HttpServerResponse.setHeader(
        response,
        "x-sentry-rate-limits",
        `${decision.retryAfter}:${category}:project:${RATE_LIMIT_REASON}`,
      )
    }
    checkInGuid = decision.checkInGuid
  } else {
    checkInGuid = yield* persistEnvelope
  }

  const responseId = Option.orElse(primaryEventId, () =>
    Option.orElse(checkInGuid, () => (attachments.length > 0 ? envelopeEventId : Option.none())),
  )

  return { id: Option.getOrNull(responseId) }
})
