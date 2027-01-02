import type { PerformanceProblemEvidenceData, PerformanceProblemType } from "@watchpost/events"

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
  readonly repeatingSpan: RawSpan
  readonly numRepeatingSpans: number
  readonly slowSpanDuration: number
  readonly transactionDuration: number
  readonly fcp?: number
}): DetectedPerformanceProblem => {
  const subtitle = truncateEvidence(input.subtitle)
  const { op, description } = input.repeatingSpan
  const evidenceData: PerformanceProblemEvidenceData = {
    op: input.op,
    transaction_name: input.transactionName,
    parent_span_ids: input.parentSpanIds ?? [],
    cause_span_ids: input.causeSpanIds ?? [],
    offender_span_ids: input.offenderSpanIds,
    repeating_spans: formatSpanEvidence(op, description),
    repeating_spans_compact: truncateEvidence(description),
    num_repeating_spans: input.numRepeatingSpans,
    slow_span_duration: input.slowSpanDuration,
    transaction_duration: input.transactionDuration,
  }
  return {
    type: input.type,
    title: PERFORMANCE_PROBLEM_TITLES[input.type],
    subtitle,
    fingerprint: input.fingerprint,
    op: input.op,
    evidenceData: input.fcp === undefined ? evidenceData : { ...evidenceData, fcp: input.fcp },
    evidenceDisplay: [
      {
        name: "Offending Spans",
        value: formatSpanEvidence(input.op, subtitle),
        important: true,
      },
    ],
  }
}
