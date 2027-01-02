import { targetHostErrorOf } from "@watchpost/alerts/db"
import {
  MAX_UPTIME_ERROR_MESSAGE_LENGTH,
  MAX_UPTIME_REDIRECTS,
  MAX_UPTIME_RESPONSE_CAPTURE_BYTES,
  isExpectedUptimeStatus,
  type UptimeFailureReason,
} from "@watchpost/monitors"
import {
  UptimeMonitorStore,
  type DueUptimeMonitor,
  type RecordUptimeCheckInput,
} from "@watchpost/monitors/db"
import { nowEpochSeconds } from "@watchpost/runtime/runtime"
import { Cause, Clock, Duration, Effect, Layer, Metric, Option, Predicate, Stream } from "effect"
import {
  Headers,
  HttpClient,
  HttpClientRequest,
  type HttpClientError,
  type HttpClientResponse,
} from "effect/http"

import { periodicTask } from "../queue/polling.ts"

const POLL_INTERVAL = Duration.seconds(5)
const PROBE_CONCURRENCY = 5
const MAX_BATCHES_PER_SWEEP = 4
const uptimeChecks = Metric.frequency("uptime.checks")
const uptimeDuration = Metric.histogram("uptime.check.duration", {
  description: "Uptime 拨测耗时（毫秒）",
  boundaries: [25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 30000],
})
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308])
const DNS_ERROR_CODES = new Set(["ENOTFOUND", "EAI_AGAIN", "EAI_NONAME", "EAI_FAIL"])
const CONNECTION_ERROR_CODES = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ECONNABORTED",
  "ETIMEDOUT",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "EPIPE",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_SOCKET",
])

type ProbeOutcome = Pick<
  RecordUptimeCheckInput,
  "status" | "reason" | "httpStatusCode" | "durationMs" | "errorMessage"
>

const truncateError = (message: string): string =>
  message.length <= MAX_UPTIME_ERROR_MESSAGE_LENGTH
    ? message
    : `${message.slice(0, MAX_UPTIME_ERROR_MESSAGE_LENGTH - 1)}…`

const errorCodeOf = (error: unknown): string | undefined => {
  if (!Predicate.isObject(error)) return undefined
  if ("code" in error && typeof error.code === "string") return error.code
  if ("cause" in error && Predicate.isObject(error.cause) && "code" in error.cause) {
    if (typeof error.cause.code === "string") return error.cause.code
  }
  return undefined
}

const errorMessageOf = (error: unknown): string => {
  if (error instanceof Error) {
    if (error.cause instanceof Error && error.cause.message.length > 0) {
      return truncateError(`${error.message}: ${error.cause.message}`)
    }
    return truncateError(error.message)
  }
  return truncateError(String(error))
}

const classifyProbeError = (
  error: HttpClientError.HttpClientError,
): { readonly reason: UptimeFailureReason; readonly message: string } => {
  const targetError = targetHostErrorOf(error)
  if (targetError !== undefined) {
    return { reason: targetError.reason, message: truncateError(targetError.message) }
  }
  const cause = error.reason.cause
  if (cause instanceof Error && cause.name === "AbortError") {
    return { reason: "timeout", message: "请求超时" }
  }
  const code = errorCodeOf(cause)
  const message = cause === undefined ? errorMessageOf(error) : errorMessageOf(cause)
  if (code !== undefined) {
    if (DNS_ERROR_CODES.has(code)) return { reason: "dns_error", message }
    if (
      code.startsWith("CERT_") ||
      code.startsWith("ERR_TLS_") ||
      code.startsWith("UNABLE_TO_VERIFY_") ||
      code === "DEPTH_ZERO_SELF_SIGNED_CERT"
    ) {
      return { reason: "tls_error", message }
    }
    if (CONNECTION_ERROR_CODES.has(code)) return { reason: "connection_error", message }
  }
  return { reason: "unknown", message }
}

const readBoundedText = (
  response: HttpClientResponse.HttpClientResponse,
  maxBytes: number,
): Effect.Effect<string, HttpClientError.HttpClientError> =>
  response.stream.pipe(
    Stream.mapAccum(
      () => 0,
      (total: number, chunk: Uint8Array) => {
        const remaining = maxBytes - total
        if (remaining <= 0) {
          return [total, [{ done: true, chunk: new Uint8Array(0) }]] as const
        }
        const part = chunk.byteLength > remaining ? chunk.subarray(0, remaining) : chunk
        const next = total + part.byteLength
        return [next, [{ done: next >= maxBytes, chunk: part }]] as const
      },
    ),
    Stream.takeUntil(({ done }) => done),
    Stream.map(({ chunk }) => chunk),
    Stream.runCollect,
    Effect.map((chunks) => {
      const merged = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0))
      let offset = 0
      for (const chunk of chunks) {
        merged.set(chunk, offset)
        offset += chunk.byteLength
      }
      return new TextDecoder("utf-8", { fatal: false }).decode(merged)
    }),
    Effect.catchIf(
      (error) => error.reason._tag === "EmptyBodyError",
      () => Effect.succeed(""),
    ),
  )

const buildRequest = (monitor: DueUptimeMonitor): HttpClientRequest.HttpClientRequest => {
  const headerEntries: (readonly [string, string])[] = []
  let hasUserAgent = false
  let contentType: string | undefined
  for (const [name, value] of monitor.headers) {
    const lowered = name.toLowerCase()
    if (lowered === "user-agent") hasUserAgent = true
    if (lowered === "content-type") contentType = value
    headerEntries.push([name, value])
  }
  if (!hasUserAgent) headerEntries.push(["user-agent", "Watchpost-Uptime/1.0"])
  const request = HttpClientRequest.make(monitor.method)(monitor.url, { headers: headerEntries })
  if (Option.isSome(monitor.body) && monitor.method !== "GET" && monitor.method !== "HEAD") {
    return HttpClientRequest.bodyText(
      request,
      monitor.body.value,
      contentType ?? "text/plain;charset=UTF-8",
    )
  }
  return request
}

const discardBody = (response: HttpClientResponse.HttpClientResponse): Effect.Effect<void> =>
  response.stream.pipe(Stream.take(1), Stream.runDrain, Effect.ignore)

const failureOutcome = (
  reason: UptimeFailureReason,
  durationMs: number,
  httpStatusCode: Option.Option<number>,
  message: string,
): ProbeOutcome => ({
  status: "failure",
  reason: Option.some(reason),
  httpStatusCode,
  durationMs,
  errorMessage: Option.some(truncateError(message)),
})

const evaluateFinalResponse = (
  response: HttpClientResponse.HttpClientResponse,
  monitor: DueUptimeMonitor,
  elapsed: Effect.Effect<number>,
): Effect.Effect<ProbeOutcome, HttpClientError.HttpClientError> =>
  Effect.gen(function* () {
    if (!isExpectedUptimeStatus(response.status, monitor.expectedStatus)) {
      yield* discardBody(response)
      const expectedLabel = Option.match(monitor.expectedStatus, {
        onNone: () => "2xx",
        onSome: (code) => String(code),
      })
      const durationMs = yield* elapsed
      return failureOutcome(
        "status_mismatch",
        durationMs,
        Option.some(response.status),
        `预期状态码 ${expectedLabel}，实际返回 ${response.status}`,
      )
    }

    if (Option.isSome(monitor.bodyContains)) {
      const text = yield* readBoundedText(response, MAX_UPTIME_RESPONSE_CAPTURE_BYTES)
      if (!text.includes(monitor.bodyContains.value)) {
        const durationMs = yield* elapsed
        return failureOutcome(
          "body_mismatch",
          durationMs,
          Option.some(response.status),
          "响应正文未包含预期关键字",
        )
      }
    } else {
      yield* discardBody(response)
    }

    return {
      status: "success",
      reason: Option.none(),
      httpStatusCode: Option.some(response.status),
      durationMs: yield* elapsed,
      errorMessage: Option.none(),
    }
  })

const probeUptime = Effect.fn("uptime.probe")(function* (monitor: DueUptimeMonitor) {
  const startedAt = yield* Clock.currentTimeMillis
  const elapsed = Effect.map(Clock.currentTimeMillis, (now) =>
    Math.max(0, Math.round(now - startedAt)),
  )
  const baseClient = yield* HttpClient.HttpClient
  const client = monitor.followRedirects
    ? baseClient.pipe(HttpClient.followRedirects(MAX_UPTIME_REDIRECTS))
    : baseClient
  const request = buildRequest(monitor)

  return yield* Effect.gen(function* () {
    const response = yield* client.execute(request)
    if (monitor.followRedirects && REDIRECT_STATUSES.has(response.status)) {
      const location = Headers.get(response.headers, "location")
      if (Option.isSome(location)) {
        yield* discardBody(response)
        const baseUrl = response.url === "" ? monitor.url : response.url
        const nextUrl = URL.parse(location.value, baseUrl)
        const durationMs = yield* elapsed
        if (nextUrl === null) {
          return failureOutcome(
            "unknown",
            durationMs,
            Option.some(response.status),
            "重定向 Location 地址无效",
          )
        }
        return failureOutcome(
          "redirect_limit",
          durationMs,
          Option.some(response.status),
          `重定向超过上限 ${MAX_UPTIME_REDIRECTS} 次`,
        )
      }
    }
    return yield* evaluateFinalResponse(response, monitor, elapsed)
  }).pipe(
    Effect.timeoutOption(Duration.millis(monitor.timeoutMs)),
    Effect.flatMap(
      Option.match({
        onNone: () =>
          Effect.map(elapsed, (durationMs) =>
            failureOutcome("timeout", durationMs, Option.none(), "请求超时"),
          ),
        onSome: (outcome) => Effect.succeed(outcome),
      }),
    ),
    Effect.catch((error) =>
      Effect.map(elapsed, (durationMs) => {
        const classified = classifyProbeError(error)
        return failureOutcome(classified.reason, durationMs, Option.none(), classified.message)
      }),
    ),
  )
})

const sweepDueUptime = Effect.fn("uptime.sweep")(function* () {
  const store = yield* UptimeMonitorStore
  for (let batch = 0; batch < MAX_BATCHES_PER_SWEEP; batch++) {
    const due = yield* store.claim({ kind: "due", limit: PROBE_CONCURRENCY })
    if (due.length === 0) return

    yield* Effect.forEach(
      due,
      (monitor) =>
        Effect.gen(function* () {
          const outcome = yield* probeUptime(monitor)
          const checkedAt = yield* nowEpochSeconds
          const recorded = yield* store.recordCheckResult({
            monitorId: monitor.id,
            token: monitor.token,
            checkedAt,
            ...outcome,
          })
          if (!recorded) return
          yield* Metric.update(
            uptimeChecks,
            outcome.status === "success"
              ? "success"
              : Option.getOrElse(outcome.reason, () => "unknown"),
          )
          yield* Metric.update(uptimeDuration, outcome.durationMs)
        }).pipe(
          Effect.catchCauseIf(
            (cause) => !Cause.hasInterrupts(cause),
            (cause) =>
              Effect.logError("单次 Uptime 拨测记录失败", { monitorId: monitor.id, cause }),
          ),
        ),
      { concurrency: PROBE_CONCURRENCY, discard: true },
    )
    if (due.length < PROBE_CONCURRENCY) return
  }
})

export const uptimeChecker = Layer.effectDiscard(
  periodicTask(POLL_INTERVAL, "Uptime 周期拨测失败", sweepDueUptime()),
)
