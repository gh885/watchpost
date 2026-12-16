import { RateLimited } from "@watchpost/contract"
import { InvalidError } from "@watchpost/failure"
import { IngestQueue, OutcomeStore, type OutcomeRecord } from "@watchpost/inbox/service"
import type { ProjectId } from "@watchpost/projects"
import { ProjectStore } from "@watchpost/projects/service"
import { DateTime, Effect, Option } from "effect"
import { HttpServerRespondable, HttpServerResponse, type HttpServerRequest } from "effect/http"

import { readSentryAuth } from "./auth.ts"
import { readEnvelopeBody } from "./body.ts"
import { readClientReports } from "./client-report.ts"
import { readEvent } from "./payload.ts"

const QUOTA_WINDOW_SECONDS = 3600
const MAX_ITEMS = 100
const RATE_LIMIT_REASON = "quota_exceeded"

export const handleEnvelope = Effect.fn("relay.handleEnvelope")(function* ({
  params: { projectId },
  request,
}: {
  readonly params: { readonly projectId: ProjectId }
  readonly request: HttpServerRequest.HttpServerRequest
}) {
  const receivedAt = DateTime.toEpochMillis(yield* DateTime.now) / 1000
  const auth = yield* readSentryAuth(request)
  const config = yield* (yield* ProjectStore).authorize(projectId, auth.sentry_key)
  const outcomes = yield* OutcomeStore

  const recordOutcome = (
    outcome: OutcomeRecord["outcome"],
    opts?: { readonly eventId?: string; readonly reason?: string; readonly ignore?: boolean },
  ) => {
    const effect = outcomes.record(projectId, receivedAt, [
      {
        eventId: Option.fromUndefinedOr(opts?.eventId),
        category: "error",
        outcome,
        reason: Option.fromUndefinedOr(opts?.reason),
        quantity: 1,
      },
    ])
    return opts?.ignore === true ? Effect.ignore(effect) : effect
  }

  const envelope = yield* readEnvelopeBody(request)
  if (envelope.items.length > MAX_ITEMS) {
    yield* recordOutcome("invalid", { reason: "too_many_items", ignore: true })
    return yield* new InvalidError({ detail: `item 数量超过 ${MAX_ITEMS} 上限` })
  }

  const reports = readClientReports(envelope)
  if (reports.length > 0) yield* outcomes.record(projectId, receivedAt, reports)

  const quota = Option.getOrNull(config.eventQuotaPerHour)
  if (quota !== null && envelope.items.some((item) => item.header.type === "event")) {
    const windowStart = Math.floor(receivedAt / QUOTA_WINDOW_SECONDS) * QUOTA_WINDOW_SECONDS
    const accepted = yield* outcomes.acceptedCount(
      projectId,
      windowStart,
      windowStart + QUOTA_WINDOW_SECONDS,
    )
    if (accepted >= quota) {
      const retryAfter = Math.ceil(windowStart + QUOTA_WINDOW_SECONDS - receivedAt)
      yield* recordOutcome("rate_limited", { reason: RATE_LIMIT_REASON })
      const response = yield* HttpServerRespondable.toResponse(
        new RateLimited({ detail: "项目用量超出配额", limit: quota, retry_after: retryAfter }),
      )
      return HttpServerResponse.setHeader(
        response,
        "x-sentry-rate-limits",
        `${retryAfter}:error:project:${RATE_LIMIT_REASON}`,
      )
    }
  }

  const event = yield* readEvent(envelope).pipe(
    Effect.tapError(() => recordOutcome("invalid", { reason: "invalid_event", ignore: true })),
  )
  if (Option.isSome(event)) {
    yield* (yield* IngestQueue).insert({
      version: 1,
      event: { project_id: projectId, event: event.value.event, raw: event.value.raw },
      receivedAt,
      ...(Option.isSome(config.projectRoot) ? { projectRoot: config.projectRoot.value } : {}),
      configRevision: config.revision,
    })
    yield* recordOutcome("accepted", { eventId: event.value.event.event_id })
  }

  return { id: Option.getOrNull(Option.map(event, (value) => value.event.event_id)) }
})
