import { Duration, Option } from "effect"

import type { TraceBreakdown, WebVitalKey } from "./model.ts"

const MINUTE_SECONDS = Duration.toSeconds(Duration.minutes(1))
const HOUR_SECONDS = Duration.toSeconds(Duration.hours(1))
const DAY_SECONDS = Duration.toSeconds(Duration.days(1))

export const NON_FAILURE_STATUSES = ["ok", "cancelled", "unknown"] as const
export const DEFAULT_APDEX_THRESHOLD_MS = 300
export const MISERY_ALPHA = 5.8875
export const MISERY_BETA = 111.8625
const INGESTION_DELAY_SECONDS = 90
export const DEFAULT_BREAKDOWN_SLICES = 40

export const VITAL_SPECS: readonly {
  readonly key: WebVitalKey
  readonly meh: number
  readonly poor: number
}[] = [
  { key: "lcp", meh: 2500, poor: 4000 },
  { key: "fcp", meh: 1800, poor: 3000 },
  { key: "cls", meh: 0.1, poor: 0.25 },
  { key: "inp", meh: 200, poor: 500 },
  { key: "ttfb", meh: 800, poor: 1800 },
]

const ROOT_CANDIDATE_OPS = new Set(["pageload", "navigation"])

export const computeApdex = (satisfied: number, tolerated: number, total: number): number =>
  total <= 0 ? 0 : (satisfied + tolerated / 2) / total

export const computeUserMisery = (miserableUsers: number, totalUsers: number): number =>
  totalUsers <= 0 ? 0 : (miserableUsers + MISERY_ALPHA) / (totalUsers + MISERY_ALPHA + MISERY_BETA)

export const computeTpm = (count: number, windowSeconds: number): number =>
  count <= 0 ? 0 : count / (Math.max(1, windowSeconds) / 60)

export const computeFailureRate = (failureCount: number, total: number): number =>
  total <= 0 ? 0 : failureCount / total

export const defaultIntervalSeconds = (windowSeconds: number): number => {
  if (windowSeconds >= 60 * DAY_SECONDS) return DAY_SECONDS
  if (windowSeconds >= 30 * DAY_SECONDS) return 4 * HOUR_SECONDS
  if (windowSeconds > DAY_SECONDS) return HOUR_SECONDS
  if (windowSeconds > HOUR_SECONDS) return 5 * MINUTE_SECONDS
  return MINUTE_SECONDS
}

export const isBucketIncomplete = (
  bucketStart: number,
  step: number,
  start: number,
  end: number,
  now: number,
): boolean => {
  const bucketEnd = bucketStart + step
  return bucketStart < start || bucketEnd > end || bucketEnd > now - INGESTION_DELAY_SECONDS
}

export type TraceSpanLite = {
  readonly projectId: string
  readonly spanId: string
  readonly parentSpanId: Option.Option<string>
  readonly isTransaction: boolean
  readonly op: Option.Option<string>
  readonly description: Option.Option<string>
  readonly status: Option.Option<string>
  readonly startTimestamp: number
  readonly endTimestamp: number
  readonly release: Option.Option<string>
  readonly environment: Option.Option<string>
}

export const selectRootSpan = (spans: readonly TraceSpanLite[]): Option.Option<TraceSpanLite> => {
  const topTransaction = spans.find(
    (span) => span.isTransaction && Option.isNone(span.parentSpanId),
  )
  if (topTransaction !== undefined) return Option.some(topTransaction)
  const spanIds = new Set(spans.map((span) => span.spanId))
  const orphanTransaction = spans.find(
    (span) =>
      span.isTransaction && Option.exists(span.parentSpanId, (parentId) => !spanIds.has(parentId)),
  )
  if (orphanTransaction !== undefined) return Option.some(orphanTransaction)
  const candidate = spans.find((span) =>
    Option.exists(span.op, (value) => ROOT_CANDIDATE_OPS.has(value)),
  )
  if (candidate !== undefined) return Option.some(candidate)
  return Option.fromUndefinedOr(spans[0])
}

type SliceInterval = {
  op: Option.Option<string>
  isRoot: boolean
  sliceStart: number
  sliceEnd: number
  startTimestamp: number
  endTimestamp: number
}

const quantizeSpan = (
  span: TraceSpanLite,
  traceStart: number,
  totalDuration: number,
  slices: number,
  isRoot: boolean,
): SliceInterval => {
  if (totalDuration <= 0) {
    return {
      op: span.op,
      isRoot,
      sliceStart: 0,
      sliceEnd: slices,
      startTimestamp: span.startTimestamp,
      endTimestamp: span.endTimestamp,
    }
  }
  const traceEnd = traceStart + totalDuration
  const clampedStart = Math.max(traceStart, Math.min(traceEnd, span.startTimestamp))
  const clampedEnd = Math.max(clampedStart, Math.min(traceEnd, span.endTimestamp))
  const rawStart = Math.floor(((clampedStart - traceStart) / totalDuration) * slices)
  const rawEnd = Math.ceil(((clampedEnd - traceStart) / totalDuration) * slices)
  const sliceStart = Math.max(0, Math.min(slices - 1, rawStart))
  const sliceEnd = Math.max(sliceStart + 1, Math.min(slices, rawEnd))
  return {
    op: span.op,
    isRoot,
    sliceStart,
    sliceEnd,
    startTimestamp: clampedStart,
    endTimestamp: clampedEnd,
  }
}

const mergeIntervals = (intervals: readonly SliceInterval[]): SliceInterval[] => {
  const sorted = intervals.toSorted(
    (left, right) => left.sliceStart - right.sliceStart || left.sliceEnd - right.sliceEnd,
  )
  const merged: SliceInterval[] = []
  for (const current of sorted) {
    const previous = merged[merged.length - 1]
    if (previous !== undefined && current.sliceStart <= previous.sliceEnd) {
      previous.sliceEnd = Math.max(previous.sliceEnd, current.sliceEnd)
      previous.startTimestamp = Math.min(previous.startTimestamp, current.startTimestamp)
      previous.endTimestamp = Math.max(previous.endTimestamp, current.endTimestamp)
    } else {
      merged.push({ ...current })
    }
  }
  return merged
}

export const buildTraceBreakdowns = (
  spans: readonly TraceSpanLite[],
  traceStart: number,
  traceEnd: number,
  slices: number,
  rootSpanId: Option.Option<string>,
): readonly TraceBreakdown[] => {
  if (spans.length === 0) return []
  const totalDuration = Math.max(0, traceEnd - traceStart)
  const roots: SliceInterval[] = []
  const others: SliceInterval[] = []

  for (const span of spans) {
    const isRoot = Option.exists(rootSpanId, (id) => id === span.spanId)
    const interval = quantizeSpan(span, traceStart, totalDuration, slices, isRoot)
    if (isRoot) {
      roots.push(interval)
    } else {
      others.push(interval)
    }
  }

  const combined: SliceInterval[] = [...roots]
  const grouped = Map.groupBy(others, (interval) => Option.getOrElse(interval.op, () => ""))
  for (const list of grouped.values()) {
    combined.push(...mergeIntervals(list))
  }

  const ordered = combined.toSorted(
    (left, right) =>
      Number(right.isRoot) - Number(left.isRoot) ||
      left.sliceStart - right.sliceStart ||
      left.sliceEnd - right.sliceEnd,
  )

  return ordered.map((item) => ({
    op: item.op,
    is_root: item.isRoot,
    slice_start: item.sliceStart,
    slice_end: item.sliceEnd,
    slice_width: item.sliceEnd - item.sliceStart,
    duration_ms: Math.max(0, (item.endTimestamp - item.startTimestamp) * 1000),
  }))
}
