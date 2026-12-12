import {
  asClientFailure,
  InvalidRequest,
  type Problem,
  RateLimited,
  toProblem,
} from "@watchpost/contract"
import type { Failure } from "@watchpost/model"
import { IngestQueue, OutcomeStore } from "@watchpost/inbox"
import { ProjectStore } from "@watchpost/projects"
import { DateTime, Effect, Option } from "effect"
import { HttpServerRespondable, HttpServerResponse, type HttpServerRequest } from "effect/http"
import type { EnvelopeParams } from "./api.ts"
import { readSentryAuth } from "./auth.ts"
import { readEnvelopeBody } from "./body.ts"
import { readClientReports } from "./client-report.ts"
import { readEvent } from "./payload.ts"

const problemOf = (failure: Failure): Problem => toProblem(asClientFailure(failure))

const QUOTA_WINDOW_SECONDS = 3600

const MAX_ITEMS = 100

const RATE_LIMIT_REASON = "quota_exceeded"

export const handleEnvelope = Effect.fn("relay.handleEnvelope")(function* ({
  params,
  request,
}: {
  readonly params: EnvelopeParams
  readonly request: HttpServerRequest.HttpServerRequest
}) {
  const receivedAt = DateTime.toEpochMillis(yield* DateTime.now) / 1000
  const auth = yield* readSentryAuth(request)
  const projects = yield* ProjectStore
  const config = yield* projects
    .authorize(params.projectId, auth.sentry_key)
    .pipe(Effect.mapError(problemOf))
  const outcomes = yield* OutcomeStore

  const envelope = yield* readEnvelopeBody(request)
  if (envelope.items.length > MAX_ITEMS) {
    yield* outcomes
      .record(params.projectId, receivedAt, [
        {
          eventId: Option.none(),
          category: "error",
          outcome: "invalid",
          reason: Option.some("too_many_items"),
          quantity: 1,
        },
      ])
      .pipe(Effect.ignore)
    return yield* new InvalidRequest({ detail: `item 数量超过 ${MAX_ITEMS} 上限` })
  }

  const reports = readClientReports(envelope)
  if (reports.length > 0)
    yield* outcomes.record(params.projectId, receivedAt, reports).pipe(Effect.mapError(problemOf))

  const hasEvent = envelope.items.some((item) => item.header.type === "event")
  const quota = Option.getOrNull(config.eventQuotaPerHour)
  if (hasEvent && quota !== null) {
    const windowStart = Math.floor(receivedAt / QUOTA_WINDOW_SECONDS) * QUOTA_WINDOW_SECONDS
    const accepted = yield* outcomes
      .acceptedCount(params.projectId, windowStart, windowStart + QUOTA_WINDOW_SECONDS)
      .pipe(Effect.mapError(problemOf))
    if (accepted >= quota) {
      const retryAfter = Math.ceil(windowStart + QUOTA_WINDOW_SECONDS - receivedAt)
      yield* outcomes
        .record(params.projectId, receivedAt, [
          {
            eventId: Option.none(),
            category: "error",
            outcome: "rate_limited",
            reason: Option.some(RATE_LIMIT_REASON),
            quantity: 1,
          },
        ])
        .pipe(Effect.mapError(problemOf))
      const problem = new RateLimited({
        detail: "项目用量超出配额",
        limit: quota,
        retry_after: retryAfter,
      })
      const response = yield* HttpServerRespondable.toResponse(problem)
      return HttpServerResponse.setHeader(
        response,
        "x-sentry-rate-limits",
        `${retryAfter}:error:project:${RATE_LIMIT_REASON}`,
      )
    }
  }

  const event = yield* readEvent(envelope).pipe(
    Effect.tapError(() =>
      outcomes
        .record(params.projectId, receivedAt, [
          {
            eventId: Option.none(),
            category: "error",
            outcome: "invalid",
            reason: Option.some("invalid_event"),
            quantity: 1,
          },
        ])
        .pipe(Effect.ignore),
    ),
  )
  const queue = yield* IngestQueue

  if (Option.isSome(event)) {
    const projectRoot = config.projectRoot
    yield* queue
      .insert({
        version: 1,
        event: { project_id: params.projectId, event: event.value.event, raw: event.value.raw },
        receivedAt,
        ...Option.match(projectRoot, {
          onNone: () => ({}),
          onSome: (value) => ({ projectRoot: value }),
        }),
        configRevision: config.revision,
      })
      .pipe(Effect.mapError(problemOf))
    yield* outcomes
      .record(params.projectId, receivedAt, [
        {
          eventId: Option.some(event.value.event.event_id),
          category: "error",
          outcome: "accepted",
          reason: Option.none(),
          quantity: 1,
        },
      ])
      .pipe(Effect.mapError(problemOf))
  }

  return {
    id: Option.match(event, { onNone: () => null, onSome: (value) => value.event.event_id }),
  }
})
