import {
  CHECKIN_ENVELOPE_STATUS_VALUES,
  parseCheckInDurationMs,
  parseCheckInId,
} from "@watchpost/envelope"
import {
  EnvironmentNameSchema,
  MAX_RELEASE_VERSION_LENGTH,
  slugifyMonitorSlug,
} from "@watchpost/events/interfaces"
import { InvalidError, NotFoundError } from "@watchpost/failure"
import { OutcomeStore, singleOutcome } from "@watchpost/inbox/service"
import { CronMonitorStore } from "@watchpost/monitors/service"
import { Database } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { ProjectStore } from "@watchpost/projects/service"
import { nowEpochSeconds } from "@watchpost/runtime/runtime"
import { Effect, Option, Schema } from "effect"
import type { HttpServerRequest } from "effect/http"

import { readSentryAuth } from "../envelope/auth.ts"

const trimNonEmpty = (value: string | undefined): Option.Option<string> => {
  if (value === undefined) return Option.none()
  const trimmed = value.trim()
  return trimmed.length > 0 ? Option.some(trimmed) : Option.none()
}

export const CronPingPayloadSchema = Schema.Struct({
  status: Schema.Literals(CHECKIN_ENVELOPE_STATUS_VALUES),
  check_in_id: Schema.optionalKey(Schema.String),
  environment: Schema.optionalKey(EnvironmentNameSchema),
  duration: Schema.optionalKey(Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0))),
  release: Schema.optionalKey(
    Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(MAX_RELEASE_VERSION_LENGTH)),
  ),
})

export const CronPingResponseSchema = Schema.Struct({
  id: Schema.String,
  status: Schema.String,
})

export const handleCronPing = Effect.fn("relay.handleCronPing")(function* ({
  params: { projectId, slug },
  payload,
  request,
}: {
  readonly params: { readonly projectId: ProjectId; readonly slug: string }
  readonly payload: typeof CronPingPayloadSchema.Type
  readonly request: HttpServerRequest.HttpServerRequest
}) {
  yield* Effect.annotateCurrentSpan({ projectId, monitorSlug: slug })
  const receivedAt = yield* nowEpochSeconds
  const auth = yield* readSentryAuth(request)
  yield* (yield* ProjectStore).authorize(projectId, auth.sentry_key)

  const normalizedSlug = slugifyMonitorSlug(slug)
  if (normalizedSlug.length === 0) {
    return yield* new InvalidError({ detail: "无效的 monitor slug" })
  }

  const { id: checkInId, useLatest } = yield* parseCheckInId(payload.check_in_id).pipe(
    Effect.mapError(() => new InvalidError({ detail: "check_in_id 必须为 32 位十六进制 UUID" })),
  )
  const durationMs = yield* parseCheckInDurationMs(payload.duration).pipe(
    Effect.mapError(() => new InvalidError({ detail: "签到耗时不能超过 7 天" })),
  )

  const outcomes = yield* OutcomeStore
  const monitors = yield* CronMonitorStore
  const database = yield* Database
  const result = yield* database.transaction(
    monitors.recordCheckIn({
      projectId,
      monitorSlug: normalizedSlug,
      checkInId,
      useLatest,
      status: payload.status,
      environment: trimNonEmpty(payload.environment),
      durationMs,
      release: trimNonEmpty(payload.release),
      traceId: Option.none(),
      monitorConfig: Option.none(),
      receivedAt,
    }),
  )

  if (result.outcome !== "accepted") {
    yield* Effect.ignore(
      outcomes.record(projectId, receivedAt, [
        singleOutcome({
          category: "monitor",
          outcome: "filtered",
          reason: Option.some(result.reason),
        }),
      ]),
    )
    if (result.reason === "monitor_not_found") {
      return yield* new NotFoundError({ detail: `未找到 Cron 监控：${normalizedSlug}` })
    }
    return yield* new InvalidError({ detail: `签到被忽略：${result.reason}` })
  }

  yield* outcomes.record(projectId, receivedAt, [
    singleOutcome({
      category: "monitor",
      outcome: "accepted",
      reason: Option.none(),
    }),
  ])

  return { id: result.checkIn.guid, status: result.checkIn.status }
})
