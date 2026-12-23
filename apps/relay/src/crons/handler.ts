import { InvalidError, NotFoundError } from "@watchpost/failure"
import { OutcomeStore, singleOutcome } from "@watchpost/inbox/service"
import { slugifyMonitorSlug } from "@watchpost/monitors"
import { CronMonitorStore } from "@watchpost/monitors/service"
import type { ProjectId } from "@watchpost/projects"
import { ProjectStore } from "@watchpost/projects/service"
import { nowEpochSeconds } from "@watchpost/runtime/runtime"
import { Effect, Option, Schema } from "effect"
import type { HttpServerRequest } from "effect/http"

import { readSentryAuth } from "../envelope/auth.ts"

const MAX_DURATION_MS = 7 * 24 * 60 * 60 * 1000
const HEX_32 = /^[0-9a-f]{32}$/
const ZERO_ID = "00000000000000000000000000000000"

const trimNonEmpty = (value: string | undefined): Option.Option<string> => {
  if (value === undefined) return Option.none()
  const trimmed = value.trim()
  return trimmed.length > 0 ? Option.some(trimmed) : Option.none()
}

export const CronPingPayloadSchema = Schema.Struct({
  status: Schema.Literals(["ok", "error", "in_progress"]),
  check_in_id: Schema.optionalKey(Schema.String),
  environment: Schema.optionalKey(
    Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(64)),
  ),
  duration: Schema.optionalKey(Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0))),
  release: Schema.optionalKey(Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(200))),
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
  const receivedAt = yield* nowEpochSeconds
  const auth = yield* readSentryAuth(request)
  yield* (yield* ProjectStore).authorize(projectId, auth.sentry_key)

  const normalizedSlug = slugifyMonitorSlug(slug)
  if (normalizedSlug.length === 0) {
    return yield* new InvalidError({ detail: "无效的 monitor slug" })
  }

  let checkInId: Option.Option<string> = Option.none()
  let useLatest = true
  if (payload.check_in_id !== undefined && payload.check_in_id.trim() !== "") {
    const compact = payload.check_in_id.trim().replaceAll("-", "").toLowerCase()
    if (compact !== ZERO_ID) {
      if (!HEX_32.test(compact)) {
        return yield* new InvalidError({ detail: "check_in_id 必须为 32 位十六进制 UUID" })
      }
      checkInId = Option.some(compact)
      useLatest = false
    }
  }

  let durationMs: Option.Option<number> = Option.none()
  if (payload.duration !== undefined) {
    const ms = Math.round(payload.duration * 1000)
    if (ms > MAX_DURATION_MS) {
      return yield* new InvalidError({ detail: "签到耗时不能超过 7 天" })
    }
    durationMs = Option.some(ms)
  }

  const outcomes = yield* OutcomeStore
  const result = yield* (yield* CronMonitorStore).recordCheckIn({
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
  })

  if (result.outcome !== "accepted") {
    yield* Effect.ignore(
      outcomes.record(projectId, receivedAt, [
        singleOutcome({
          eventId: checkInId,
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
      eventId: Option.some(result.checkIn.guid),
      category: "monitor",
      outcome: "accepted",
      reason: Option.none(),
    }),
  ])

  return { id: result.checkIn.guid, status: result.checkIn.status }
})
