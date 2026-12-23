import { validateWebhookUrl } from "@watchpost/alerts/service"
import {
  MAX_UPTIME_ERROR_MESSAGE_LENGTH,
  MAX_UPTIME_REDIRECTS,
  MAX_UPTIME_RESPONSE_CAPTURE_BYTES,
  isExpectedUptimeStatus,
  type UptimeCheckStatus,
  type UptimeFailureReason,
} from "@watchpost/monitors"
import { UptimeMonitorStore, type DueUptimeMonitor } from "@watchpost/monitors/service"
import { nowEpochSeconds } from "@watchpost/runtime/runtime"
import { Duration, Effect, Layer, Option, Predicate } from "effect"

import { periodicTask } from "../polling.ts"
import { assertResolvedHostPublic } from "../webhook-http.ts"

const POLL_INTERVAL = Duration.seconds(5)
const CLAIM_BATCH_SIZE = 20
const PROBE_CONCURRENCY = 5
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308])
const SENSITIVE_REDIRECT_HEADERS = new Set(["authorization", "cookie", "proxy-authorization"])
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

type ProbeOutcome = {
  readonly status: UptimeCheckStatus
  readonly reason: Option.Option<UptimeFailureReason>
  readonly httpStatusCode: Option.Option<number>
  readonly durationMs: number
  readonly errorMessage: Option.Option<string>
}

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
  error: unknown,
  timedOut: boolean,
): { readonly reason: UptimeFailureReason; readonly message: string } => {
  if (timedOut || (error instanceof Error && error.name === "AbortError")) {
    return { reason: "timeout", message: "请求超时" }
  }
  const code = errorCodeOf(error)
  const message = errorMessageOf(error)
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
  if (
    message.includes("blocked private webhook address") ||
    message.includes("resolved to private address")
  ) {
    return { reason: "ssrf_blocked", message }
  }
  if (message.includes("did not resolve")) return { reason: "dns_error", message }
  return { reason: "unknown", message }
}

const readBoundedText = async (response: Response, maxBytes: number): Promise<string> => {
  const reader = response.body?.getReader()
  if (reader === undefined) return ""
  const chunks: Uint8Array[] = []
  let total = 0
  const pump = async (): Promise<void> => {
    const result = await reader.read()
    if (result.done) return
    const remaining = maxBytes - total
    if (remaining <= 0) {
      await reader.cancel().catch(() => undefined)
      return
    }
    if (result.value.byteLength > remaining) {
      chunks.push(result.value.subarray(0, remaining))
      total += remaining
      await reader.cancel().catch(() => undefined)
      return
    }
    chunks.push(result.value)
    total += result.value.byteLength
    await pump()
  }
  try {
    await pump()
  } finally {
    reader.releaseLock()
  }
  const merged = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(merged)
}

const buildRequestHeaders = (monitor: DueUptimeMonitor): Headers => {
  const headers = new Headers()
  let hasUserAgent = false
  for (const [name, value] of monitor.headers) {
    if (name.toLowerCase() === "user-agent") hasUserAgent = true
    headers.set(name, value)
  }
  if (!hasUserAgent) headers.set("user-agent", "Watchpost-Uptime/1.0")
  return headers
}

const cancelBody = async (response: Response): Promise<void> => {
  await response.body?.cancel().catch(() => undefined)
}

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

type RedirectState = {
  readonly url: string
  readonly method: DueUptimeMonitor["method"]
  readonly body: string | undefined
}

const evaluateFinalResponse = async (
  response: Response,
  monitor: DueUptimeMonitor,
  durationMs: number,
): Promise<ProbeOutcome> => {
  if (!isExpectedUptimeStatus(response.status, monitor.expectedStatus)) {
    await cancelBody(response)
    const expectedLabel = Option.match(monitor.expectedStatus, {
      onNone: () => "2xx",
      onSome: (code) => String(code),
    })
    return failureOutcome(
      "status_mismatch",
      durationMs,
      Option.some(response.status),
      `预期状态码 ${expectedLabel}，实际返回 ${response.status}`,
    )
  }

  if (Option.isSome(monitor.bodyContains)) {
    const text = await readBoundedText(response, MAX_UPTIME_RESPONSE_CAPTURE_BYTES)
    if (!text.includes(monitor.bodyContains.value)) {
      return failureOutcome(
        "body_mismatch",
        durationMs,
        Option.some(response.status),
        "响应正文未包含预期关键字",
      )
    }
  } else {
    await cancelBody(response)
  }

  return {
    status: "success",
    reason: Option.none(),
    httpStatusCode: Option.some(response.status),
    durationMs,
    errorMessage: Option.none(),
  }
}

const advanceRedirect = (
  state: RedirectState,
  parsedOrigin: string,
  responseStatus: number,
  location: string,
  headers: Headers,
): RedirectState | undefined => {
  const nextUrl = URL.parse(location, state.url)
  if (nextUrl === null) return undefined
  if (nextUrl.origin !== parsedOrigin) {
    for (const key of SENSITIVE_REDIRECT_HEADERS) headers.delete(key)
  }
  const downgradeToGet = responseStatus === 301 || responseStatus === 302 || responseStatus === 303
  return {
    url: nextUrl.toString(),
    method: downgradeToGet ? "GET" : state.method,
    body: downgradeToGet ? undefined : state.body,
  }
}

const runSingleProbe = async (
  monitor: DueUptimeMonitor,
  allowPrivateTargets: boolean,
): Promise<ProbeOutcome> => {
  const startedAt = performance.now()
  const elapsed = () => Math.max(0, Math.round(performance.now() - startedAt))
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, monitor.timeoutMs)

  const headers = buildRequestHeaders(monitor)
  const probeHop = async (state: RedirectState, hops: number): Promise<ProbeOutcome> => {
    const parsed = await Effect.runPromise(
      validateWebhookUrl(state.url, { allowPrivateTargets }).pipe(Effect.option),
    )
    if (Option.isNone(parsed)) {
      return failureOutcome("ssrf_blocked", elapsed(), Option.none(), "目标 URL 被安全策略拒绝")
    }
    if (!allowPrivateTargets) {
      await assertResolvedHostPublic(parsed.value.hostname)
    }

    const response = await globalThis.fetch(state.url, {
      method: state.method,
      headers,
      ...(state.body !== undefined && state.method !== "GET" && state.method !== "HEAD"
        ? { body: state.body }
        : {}),
      redirect: "manual",
      signal: controller.signal,
    })

    if (monitor.followRedirects && REDIRECT_STATUSES.has(response.status)) {
      const location = response.headers.get("location")
      if (location !== null) {
        await cancelBody(response)
        if (hops >= MAX_UPTIME_REDIRECTS) {
          return failureOutcome(
            "redirect_limit",
            elapsed(),
            Option.some(response.status),
            `重定向超过上限 ${MAX_UPTIME_REDIRECTS} 次`,
          )
        }
        const next = advanceRedirect(state, parsed.value.origin, response.status, location, headers)
        if (next === undefined) {
          return failureOutcome(
            "unknown",
            elapsed(),
            Option.some(response.status),
            "重定向 Location 地址无效",
          )
        }
        return probeHop(next, hops + 1)
      }
    }

    return evaluateFinalResponse(response, monitor, elapsed())
  }

  try {
    return await probeHop(
      {
        url: monitor.url,
        method: monitor.method,
        body: Option.getOrUndefined(monitor.body),
      },
      0,
    )
  } catch (error) {
    const classified = classifyProbeError(error, timedOut)
    return failureOutcome(classified.reason, elapsed(), Option.none(), classified.message)
  } finally {
    clearTimeout(timer)
  }
}

const sweepDueUptime = Effect.fn("uptime.sweep")(function* (allowPrivateTargets: boolean) {
  const store = yield* UptimeMonitorStore
  const nowSeconds = yield* nowEpochSeconds
  const due = yield* store.claimDue(nowSeconds, CLAIM_BATCH_SIZE)
  if (due.length === 0) return

  yield* Effect.forEach(
    due,
    (monitor) =>
      Effect.gen(function* () {
        const outcome = yield* Effect.promise(() => runSingleProbe(monitor, allowPrivateTargets))
        const checkedAt = yield* nowEpochSeconds
        yield* store.recordCheckResult({
          monitorId: monitor.id,
          status: outcome.status,
          reason: outcome.reason,
          httpStatusCode: outcome.httpStatusCode,
          durationMs: outcome.durationMs,
          errorMessage: outcome.errorMessage,
          checkedAt,
        })
      }).pipe(
        Effect.catchCause((cause) =>
          Effect.logError("单次 Uptime 拨测记录失败", { monitorId: monitor.id, cause }),
        ),
      ),
    { concurrency: PROBE_CONCURRENCY, discard: true },
  )
})

export const uptimeChecker = (options?: { readonly allowPrivateTargets?: boolean }) =>
  Layer.effectDiscard(
    periodicTask(
      POLL_INTERVAL,
      "Uptime 周期拨测失败",
      sweepDueUptime(options?.allowPrivateTargets ?? false),
    ),
  )
