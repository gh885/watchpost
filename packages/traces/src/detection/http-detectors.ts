import { buildProblem } from "./evidence.ts"
import { extractHost, extractPathname, extractUrlFromSpan, parameterizeUrl } from "./fingerprint.ts"
import type { DetectedPerformanceProblem, PreparedTransaction, RawSpan } from "./model.ts"
import {
  durationBetweenMs,
  maxDurationMs,
  spanBooleanData,
  spanDurationMs,
  spanNumericData,
  spansOverlap,
  totalDurationMs,
} from "./span.ts"

const N_PLUS_ONE_API_OPS = new Set(["navigation", "pageload", "ui.load", "ui.action"])
const N_PLUS_ONE_API_COUNT = 5
const N_PLUS_ONE_API_CONCURRENCY_MS = 15
const N_PLUS_ONE_API_TOTAL_DURATION_MS = 300
const ASSET_EXTENSIONS = new Set([".js", ".css", ".svg", ".png", ".mp3", ".jpg", ".jpeg"])
const CONSECUTIVE_HTTP_COUNT = 3
const CONSECUTIVE_HTTP_SPAN_DURATION_MS = 500
const CONSECUTIVE_HTTP_MAX_GAP_MS = 500
const CONSECUTIVE_HTTP_MIN_TIME_SAVED_MS = 2000
const LARGE_HTTP_PAYLOAD_MIN_DURATION_MS = 100
const LARGE_HTTP_PAYLOAD_SIZE_BYTES = 300_000
const EXTENSION_REGEX = /\.([a-zA-Z0-9]+)\/?(?:\?.*)?$/u

const isEligibleApiCallSpan = (span: RawSpan): boolean => {
  if (span.op !== "http.client" || span.parentSpanId === undefined) return false
  if (!span.description.slice(0, 3).toUpperCase().startsWith("GET")) return false
  if (spanBooleanData(span, ["http.request.prefetch"])) return false
  const url = extractUrlFromSpan(span)
  if (url === "") return false
  if (
    url.includes("graphql") ||
    url.includes("_next/data") ||
    url.includes("__nextjs_original-stack-frame") ||
    url.includes("https://app.launchdarkly.com/sdk/")
  ) {
    return false
  }
  const pathname = extractPathname(url).toLowerCase()
  const dot = pathname.lastIndexOf(".")
  if (dot >= 0 && ASSET_EXTENSIONS.has(pathname.slice(dot))) return false
  return true
}

const areApiCallsSimilar = (a: RawSpan, b: RawSpan): boolean => {
  if (a.parentSpanId !== b.parentSpanId) return false
  return parameterizeUrl(extractUrlFromSpan(a)) === parameterizeUrl(extractUrlFromSpan(b))
}

const areApiCallsConcurrent = (prev: RawSpan, next: RawSpan): boolean =>
  spansOverlap(prev, next) || durationBetweenMs(prev, next) <= N_PLUS_ONE_API_CONCURRENCY_MS

export const detectNPlusOneApiCalls = (
  tx: PreparedTransaction,
): readonly DetectedPerformanceProblem[] => {
  if (tx.transactionOp !== undefined && !N_PLUS_ONE_API_OPS.has(tx.transactionOp)) return []
  const found = new Map<string, DetectedPerformanceProblem>()
  let batch: RawSpan[] = []

  const flush = () => {
    if (batch.length < N_PLUS_ONE_API_COUNT) return
    const total = totalDurationMs(batch)
    if (total < N_PLUS_ONE_API_TOTAL_DURATION_MS) return
    const first = batch[0]
    if (first === undefined) return
    const normalizedPath = parameterizeUrl(extractUrlFromSpan(first))
    const fingerprint = `n_plus_one_api:${first.hash}`
    if (found.has(fingerprint)) return
    found.set(
      fingerprint,
      buildProblem({
        type: "performance_n_plus_one_api_calls",
        fingerprint,
        op: "http.client",
        subtitle: normalizedPath,
        transactionName: tx.transactionName,
        parentSpanIds: first.parentSpanId === undefined ? [] : [first.parentSpanId],
        offenderSpanIds: batch.map((span) => span.spanId),
        repeatingSpan: first,
        numRepeatingSpans: batch.length,
        slowSpanDuration: total,
        transactionDuration: tx.transactionDurationMs,
      }),
    )
  }

  for (const span of tx.spans) {
    if (!isEligibleApiCallSpan(span)) continue
    const prev = batch.at(-1)
    if (prev === undefined) {
      batch = [span]
    } else if (areApiCallsConcurrent(prev, span) && areApiCallsSimilar(prev, span)) {
      batch.push(span)
    } else {
      flush()
      batch = [span]
    }
  }
  flush()
  return [...found.values()]
}

export const detectConsecutiveHttp = (
  tx: PreparedTransaction,
): readonly DetectedPerformanceProblem[] => {
  if (tx.isBrowser) return []
  const found = new Map<string, DetectedPerformanceProblem>()
  let consecutive: RawSpan[] = []

  const flush = () => {
    if (consecutive.length < CONSECUTIVE_HTTP_COUNT) return
    const timeSaved = totalDurationMs(consecutive) - maxDurationMs(consecutive)
    if (timeSaved < CONSECUTIVE_HTTP_MIN_TIME_SAVED_MS) return
    for (let i = 1; i < consecutive.length; i += 1) {
      const prev = consecutive[i - 1]
      const current = consecutive[i]
      if (prev === undefined || current === undefined) continue
      if (durationBetweenMs(prev, current) >= CONSECUTIVE_HTTP_MAX_GAP_MS) return
    }
    const hosts = new Set(consecutive.map((span) => extractHost(extractUrlFromSpan(span))))
    if (hosts.size >= 3) return
    const first = consecutive[0]
    if (first === undefined) return
    const fingerprint = `consecutive_http:${consecutive.map((span) => span.hash).join(",")}`
    if (found.has(fingerprint)) return
    found.set(
      fingerprint,
      buildProblem({
        type: "performance_consecutive_http",
        fingerprint,
        op: "http",
        subtitle: first.description,
        transactionName: tx.transactionName,
        offenderSpanIds: consecutive.map((span) => span.spanId),
        repeatingSpan: first,
        numRepeatingSpans: consecutive.length,
        slowSpanDuration: timeSaved,
        transactionDuration: tx.transactionDurationMs,
      }),
    )
  }

  for (const span of tx.spans) {
    if (span.op !== "http.client") continue
    if (spanDurationMs(span) < CONSECUTIVE_HTTP_SPAN_DURATION_MS) continue
    const prev = consecutive.at(-1)
    if (
      prev !== undefined &&
      (spansOverlap(prev, span) || durationBetweenMs(prev, span) >= CONSECUTIVE_HTTP_MAX_GAP_MS)
    ) {
      flush()
      consecutive = []
    }
    consecutive.push(span)
  }
  flush()
  return [...found.values()]
}

export const detectLargeHttpPayloads = (
  tx: PreparedTransaction,
): readonly DetectedPerformanceProblem[] => {
  const found = new Map<string, DetectedPerformanceProblem>()
  for (const span of tx.spans) {
    if (!span.op.startsWith("http") || span.description === "") continue
    const duration = spanDurationMs(span)
    if (duration < LARGE_HTTP_PAYLOAD_MIN_DURATION_MS) continue
    const pathname = extractPathname(extractUrlFromSpan(span))
    const ext = EXTENSION_REGEX.exec(pathname)?.[1]?.toUpperCase()
    if (ext !== undefined && ext !== "JSON") continue
    const contentLength = spanNumericData(span, ["http.response_content_length"])
    if (contentLength === undefined || contentLength <= LARGE_HTTP_PAYLOAD_SIZE_BYTES) continue
    const fingerprint = `large_http_payload:${span.hash}`
    if (found.has(fingerprint)) continue
    found.set(
      fingerprint,
      buildProblem({
        type: "performance_large_http_payload",
        fingerprint,
        op: "http",
        subtitle: span.description,
        transactionName: tx.transactionName,
        offenderSpanIds: [span.spanId],
        repeatingSpan: span,
        numRepeatingSpans: 1,
        slowSpanDuration: duration,
        transactionDuration: tx.transactionDurationMs,
      }),
    )
  }
  return [...found.values()]
}
