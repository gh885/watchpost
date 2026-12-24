import { Option } from "effect"

import { buildProblem } from "./evidence.ts"
import { containsSqlParameter } from "./fingerprint.ts"
import type { DetectedPerformanceProblem, PreparedTransaction, RawSpan } from "./model.ts"
import {
  isCachedSpan,
  isDbSpan,
  maxDurationMs,
  spanDurationMs,
  spansOverlap,
  totalDurationMs,
} from "./span.ts"

const SLOW_DB_DURATION_MS = 1000
const N_PLUS_ONE_DB_COUNT = 5
const N_PLUS_ONE_DB_DURATION_MS = 50
const CONSECUTIVE_DB_COUNT = 2
const CONSECUTIVE_DB_SPAN_DURATION_MS = 30
const CONSECUTIVE_DB_MIN_TIME_SAVED_MS = 100
const CONSECUTIVE_DB_MIN_TIME_SAVED_RATIO = 0.1

export const detectSlowDbQueries = (
  tx: PreparedTransaction,
): readonly DetectedPerformanceProblem[] => {
  const found = new Map<string, DetectedPerformanceProblem>()
  for (const span of tx.spans) {
    if (!isDbSpan(span) || span.description === "") continue
    if (!span.description.slice(0, 6).toUpperCase().startsWith("SELECT")) continue
    if (span.description.endsWith("...")) continue
    const duration = spanDurationMs(span)
    if (duration < SLOW_DB_DURATION_MS) continue
    const fingerprint = `slow_db_query:${span.hash}`
    if (found.has(fingerprint)) continue
    found.set(
      fingerprint,
      buildProblem({
        type: "performance_slow_db_query",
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

export const detectNPlusOneDbQueries = (
  tx: PreparedTransaction,
): readonly DetectedPerformanceProblem[] => {
  const found = new Map<string, DetectedPerformanceProblem>()
  const potentialParents = new Map<string, RawSpan>()
  if (Option.isSome(tx.rootSpan)) potentialParents.set(tx.rootSpan.value.spanId, tx.rootSpan.value)

  let sourceSpan: RawSpan | undefined
  let previousSpan: RawSpan | undefined
  let nSpans: RawSpan[] = []

  const flush = () => {
    if (sourceSpan === undefined || nSpans.length < N_PLUS_ONE_DB_COUNT) return
    const total = totalDurationMs(nSpans)
    if (total < N_PLUS_ONE_DB_DURATION_MS) return
    const parentId = Option.getOrNull(sourceSpan.parentSpanId)
    const parentSpan = parentId === null ? undefined : potentialParents.get(parentId)
    const sample = nSpans[0]
    if (parentSpan === undefined || sample === undefined) return
    const fingerprint = `n_plus_one_db:${parentSpan.hash}:${sourceSpan.hash}:${sample.hash}`
    if (found.has(fingerprint)) return
    found.set(
      fingerprint,
      buildProblem({
        type: "performance_n_plus_one_db_queries",
        fingerprint,
        op: "db",
        subtitle: sample.description,
        transactionName: tx.transactionName,
        parentSpanIds: [parentSpan.spanId],
        causeSpanIds: [sourceSpan.spanId],
        offenderSpanIds: nSpans.map((span) => span.spanId),
        repeatingSpan: sample,
        numRepeatingSpans: nSpans.length,
        slowSpanDuration: total,
        transactionDuration: tx.transactionDurationMs,
      }),
    )
  }

  const reset = () => {
    sourceSpan = undefined
    previousSpan = undefined
    nSpans = []
  }

  const tryStartSource = (span: RawSpan) => {
    if (Option.isSome(span.parentSpanId) && potentialParents.has(span.parentSpanId.value)) {
      sourceSpan = span
    }
  }

  const continues = (span: RawSpan): boolean => {
    if (sourceSpan === undefined) return false
    if (
      Option.isNone(span.parentSpanId) ||
      Option.getOrNull(span.parentSpanId) !== Option.getOrNull(sourceSpan.parentSpanId)
    ) {
      return false
    }
    if (span.hash === sourceSpan.hash) return false
    if (previousSpan === undefined) {
      previousSpan = span
      return true
    }
    return span.hash === previousSpan.hash && span.op === previousSpan.op
  }

  for (const span of tx.spans) {
    if (!isDbSpan(span)) {
      flush()
      reset()
      if (Option.isSome(span.parentSpanId)) potentialParents.set(span.spanId, span)
      continue
    }
    if (isCachedSpan(span)) continue
    if (sourceSpan === undefined) {
      tryStartSource(span)
      continue
    }
    if (continues(span)) {
      nSpans.push(span)
    } else {
      const lastRepeated = nSpans.at(-1)
      flush()
      reset()
      if (lastRepeated !== undefined) tryStartSource(lastRepeated)
      if (continues(span)) {
        nSpans.push(span)
      } else {
        sourceSpan = undefined
        tryStartSource(span)
      }
    }
  }
  flush()
  return [...found.values()]
}

const pickIndependentDbSpans = (spans: readonly RawSpan[]): readonly RawSpan[] => {
  const independent: RawSpan[] = []
  for (const [index, span] of spans.entries()) {
    if (index === 0 || !containsSqlParameter(span.description)) {
      independent.push(span)
    }
  }
  return independent
}

export const detectConsecutiveDbQueries = (
  tx: PreparedTransaction,
): readonly DetectedPerformanceProblem[] => {
  const found = new Map<string, DetectedPerformanceProblem>()
  let consecutive: RawSpan[] = []

  const flush = () => {
    if (consecutive.length < CONSECUTIVE_DB_COUNT) return
    const independent = pickIndependentDbSpans(consecutive)
    if (independent.length < CONSECUTIVE_DB_COUNT) return
    if (independent.some((span) => spanDurationMs(span) <= CONSECUTIVE_DB_SPAN_DURATION_MS)) return
    const timeSaved = totalDurationMs(independent) - maxDurationMs(independent)
    const total = totalDurationMs(consecutive)
    if (timeSaved < CONSECUTIVE_DB_MIN_TIME_SAVED_MS) return
    if (total <= 0 || timeSaved / total < CONSECUTIVE_DB_MIN_TIME_SAVED_RATIO) return
    const first = independent[0]
    if (first === undefined) return
    const fingerprint = `consecutive_db:${independent.map((span) => span.hash).join(",")}`
    if (found.has(fingerprint)) return
    found.set(
      fingerprint,
      buildProblem({
        type: "performance_consecutive_db_queries",
        fingerprint,
        op: "db",
        subtitle: first.description,
        transactionName: tx.transactionName,
        causeSpanIds: consecutive.map((span) => span.spanId),
        offenderSpanIds: independent.map((span) => span.spanId),
        repeatingSpan: first,
        numRepeatingSpans: independent.length,
        slowSpanDuration: timeSaved,
        transactionDuration: tx.transactionDurationMs,
      }),
    )
  }

  for (const span of tx.spans) {
    const prev = consecutive.at(-1)
    if (!isDbSpan(span) || isCachedSpan(span) || (prev !== undefined && spansOverlap(prev, span))) {
      flush()
      consecutive = []
      if (isDbSpan(span) && !isCachedSpan(span)) consecutive.push(span)
      continue
    }
    consecutive.push(span)
  }
  flush()
  return [...found.values()]
}
