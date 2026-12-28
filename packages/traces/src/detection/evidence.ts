import type {
  PerformanceProblemEvidenceData,
  PerformanceProblemType,
} from "@watchpost/events/interfaces"

import {
  PERFORMANCE_PROBLEM_TITLES,
  type DetectedPerformanceProblem,
  type RawSpan,
} from "./model.ts"

const MAX_EVIDENCE_LENGTH = 2000

const truncateEvidence = (value: string): string =>
  value.length <= MAX_EVIDENCE_LENGTH ? value : value.slice(0, MAX_EVIDENCE_LENGTH)

const formatSpanEvidence = (op: string, description: string): string =>
  truncateEvidence(op === "" ? description : `${op} - ${description}`)

export const buildProblem = (input: {
  readonly type: PerformanceProblemType
  readonly fingerprint: string
  readonly op: string
  readonly subtitle: string
  readonly transactionName: string
  readonly parentSpanIds?: readonly string[]
  readonly causeSpanIds?: readonly string[]
  readonly offenderSpanIds: readonly string[]
  readonly repeatingSpan?: RawSpan
  readonly numRepeatingSpans?: number
  readonly slowSpanDuration?: number
  readonly transactionDuration?: number
  readonly fcp?: number
}): DetectedPerformanceProblem => {
  const subtitle = truncateEvidence(input.subtitle)
  const repeatingCompact =
    input.repeatingSpan !== undefined
      ? truncateEvidence(input.repeatingSpan.description)
      : undefined
  const repeatingFull =
    input.repeatingSpan !== undefined
      ? formatSpanEvidence(input.repeatingSpan.op, input.repeatingSpan.description)
      : undefined
  const evidenceData: PerformanceProblemEvidenceData = {
    op: input.op,
    transaction_name: input.transactionName,
    parent_span_ids: input.parentSpanIds ?? [],
    cause_span_ids: input.causeSpanIds ?? [],
    offender_span_ids: input.offenderSpanIds,
    ...(repeatingFull !== undefined ? { repeating_spans: repeatingFull } : {}),
    ...(repeatingCompact !== undefined ? { repeating_spans_compact: repeatingCompact } : {}),
    ...(input.numRepeatingSpans !== undefined
      ? { num_repeating_spans: input.numRepeatingSpans }
      : {}),
    ...(input.slowSpanDuration !== undefined ? { slow_span_duration: input.slowSpanDuration } : {}),
    ...(input.transactionDuration !== undefined
      ? { transaction_duration: input.transactionDuration }
      : {}),
    ...(input.fcp !== undefined ? { fcp: input.fcp } : {}),
  }
  return {
    type: input.type,
    title: PERFORMANCE_PROBLEM_TITLES[input.type],
    subtitle,
    fingerprint: input.fingerprint,
    op: input.op,
    evidenceData,
    evidenceDisplay: [
      {
        name: "Offending Spans",
        value: formatSpanEvidence(input.op, subtitle),
        important: true,
      },
    ],
  }
}
