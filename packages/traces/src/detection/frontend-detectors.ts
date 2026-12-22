import { buildProblem } from "./evidence.ts"
import { extractPathname, extractUrlFromSpan } from "./fingerprint.ts"
import type { DetectedPerformanceProblem, PreparedTransaction, RawSpan } from "./model.ts"
import { spanDurationMs, spanNumericData } from "./span.ts"

const RENDER_BLOCKING_OPS = new Set(["resource.link", "resource.script"])
const RENDER_BLOCKING_FCP_MIN_MS = 2000
const RENDER_BLOCKING_FCP_MAX_MS = 10_000
const RENDER_BLOCKING_FCP_RATIO = 0.33
const RENDER_BLOCKING_MIN_SIZE_BYTES = 500_000
const RENDER_BLOCKING_MAX_SIZE_BYTES = 1_000_000_000

const UNCOMPRESSED_OPS = new Set(["resource.css", "resource.script"])
const UNCOMPRESSED_MIN_SIZE_BYTES = 512 * 1024
const UNCOMPRESSED_MIN_DURATION_MS = 300
const UNCOMPRESSED_ALLOWED_EXTENSIONS = new Set(["CSS", "JSON", "JS"])
const EXTENSION_REGEX = /\.([a-zA-Z0-9]+)\/?(?:\?.*)?$/u

const isRenderBlockingSpan = (
  span: RawSpan,
  tx: PreparedTransaction,
  fcpMs: number,
  fcpTimestamp: number,
): boolean => {
  if (span.startTimestamp >= fcpTimestamp) return false
  if (span.timestamp > fcpTimestamp + 0.05) return false
  const transferSize = spanNumericData(span, ["http.response_transfer_size", "Transfer Size"])
  const encodedSize = spanNumericData(span, ["http.response_content_length", "Encoded Body Size"])
  if (transferSize !== undefined && transferSize <= 0) return false
  const size = encodedSize ?? transferSize
  if (size !== undefined && size >= RENDER_BLOCKING_MAX_SIZE_BYTES) return false
  const duration = spanDurationMs(span)
  const exceedsSize = size !== undefined && size >= RENDER_BLOCKING_MIN_SIZE_BYTES
  const exceedsRatio = fcpMs > 0 && duration / fcpMs >= RENDER_BLOCKING_FCP_RATIO
  return exceedsSize || exceedsRatio
}

export const detectRenderBlockingAssets = (
  tx: PreparedTransaction,
): readonly DetectedPerformanceProblem[] => {
  const fcpMs = tx.fcpMs
  if (
    fcpMs === undefined ||
    fcpMs < RENDER_BLOCKING_FCP_MIN_MS ||
    fcpMs >= RENDER_BLOCKING_FCP_MAX_MS
  ) {
    return []
  }
  const fcpTimestamp = tx.transactionStart + fcpMs / 1000
  const found = new Map<string, DetectedPerformanceProblem>()
  for (const span of tx.spans) {
    if (span.startTimestamp >= fcpTimestamp) continue
    if (!RENDER_BLOCKING_OPS.has(span.op) || span.description === "") continue
    if (!isRenderBlockingSpan(span, tx, fcpMs, fcpTimestamp)) continue
    const fingerprint = `render_blocking_asset:${span.hash}`
    if (found.has(fingerprint)) continue
    found.set(
      fingerprint,
      buildProblem({
        type: "performance_render_blocking_asset_span",
        fingerprint,
        op: span.op,
        subtitle: span.description,
        transactionName: tx.transactionName,
        offenderSpanIds: [span.spanId],
        repeatingSpan: span,
        numRepeatingSpans: 1,
        slowSpanDuration: spanDurationMs(span),
        transactionDuration: tx.transactionDurationMs,
        fcp: fcpMs,
      }),
    )
  }
  return [...found.values()]
}

export const detectUncompressedAssets = (
  tx: PreparedTransaction,
): readonly DetectedPerformanceProblem[] => {
  const found = new Map<string, DetectedPerformanceProblem>()
  for (const span of tx.spans) {
    if (!UNCOMPRESSED_OPS.has(span.op) || span.description === "") continue
    const transferSize = spanNumericData(span, ["http.response_transfer_size", "Transfer Size"])
    const encodedSize = spanNumericData(span, ["http.response_content_length", "Encoded Body Size"])
    const decodedSize = spanNumericData(span, [
      "http.decoded_response_content_length",
      "Decoded Body Size",
    ])
    if (transferSize === undefined || encodedSize === undefined || decodedSize === undefined) {
      continue
    }
    if (transferSize <= 0 || transferSize < encodedSize) continue
    if (encodedSize !== decodedSize) continue
    if (encodedSize < UNCOMPRESSED_MIN_SIZE_BYTES) continue
    const pathname = extractPathname(extractUrlFromSpan(span))
    const ext = EXTENSION_REGEX.exec(pathname)?.[1]?.toUpperCase()
    if (ext !== undefined && !UNCOMPRESSED_ALLOWED_EXTENSIONS.has(ext)) continue
    const duration = spanDurationMs(span)
    if (duration <= UNCOMPRESSED_MIN_DURATION_MS) continue
    const fingerprint = `uncompressed_asset:${span.hash}`
    if (found.has(fingerprint)) continue
    found.set(
      fingerprint,
      buildProblem({
        type: "performance_uncompressed_assets",
        fingerprint,
        op: span.op,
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
