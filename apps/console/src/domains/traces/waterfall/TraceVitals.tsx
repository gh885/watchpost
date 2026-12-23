import { VITAL_SPECS, type TraceSpan } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { formatTraceDuration } from "#/domains/traces/format.ts"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip.tsx"

export type VitalStatus = "good" | "meh" | "poor" | "none"

export type VitalIndicator = {
  readonly key: string
  readonly label: string
  readonly valueMs: number
  readonly timestamp: number
  readonly status: VitalStatus
}

export type PlacedVital = VitalIndicator & {
  readonly percent: number
}

const VITAL_LABELS = {
  lcp: "LCP",
  fcp: "FCP",
  ttfb: "TTFB",
} as const

type TrackedVitalKey = keyof typeof VITAL_LABELS

const VITALS = VITAL_SPECS.filter(
  (spec): spec is (typeof VITAL_SPECS)[number] & { readonly key: TrackedVitalKey } =>
    spec.key in VITAL_LABELS,
).map((spec) => ({
  key: spec.key,
  meh: spec.meh,
  poor: spec.poor,
  label: VITAL_LABELS[spec.key],
}))

const normalizeMeasurements = (
  measurements: Readonly<Record<string, number>>,
): Readonly<Record<string, number>> => {
  const normalized: Record<string, number> = {}
  for (const [key, value] of Object.entries(measurements)) {
    if (!Number.isFinite(value)) continue
    normalized[key.startsWith("measurements.") ? key.slice("measurements.".length) : key] = value
  }
  return normalized
}

const scoreOf = (
  measurements: Readonly<Record<string, number>>,
  key: string,
): number | undefined => {
  const ratio = measurements[`score.ratio.${key}`]
  if (ratio !== undefined) {
    return ratio > 1 ? Math.min(100, ratio) : Math.round(ratio * 100)
  }
  const score = measurements[`score.${key}`]
  const weight = measurements[`score.weight.${key}`]
  if (score !== undefined && weight !== undefined && weight !== 0) {
    return Math.round((score / weight) * 100)
  }
  return undefined
}

const statusOf = (
  config: (typeof VITALS)[number],
  valueMs: number,
  score: number | undefined,
): VitalStatus => {
  if (valueMs >= config.poor) return "poor"
  if (score !== undefined) {
    if (score >= 90) return "good"
    if (score >= 50) return "meh"
    return "poor"
  }
  if (valueMs < config.meh) return "good"
  return "meh"
}

export function vitalIndicatorsOf(spans: readonly TraceSpan[]): readonly VitalIndicator[] {
  const indicators: VitalIndicator[] = []
  for (const span of spans) {
    if (!span.is_transaction) continue
    const measurements = normalizeMeasurements(span.measurements)
    for (const config of VITALS) {
      if (indicators.some((indicator) => indicator.key === config.key)) continue
      const valueMs = measurements[config.key]
      if (valueMs === undefined || valueMs <= 0) continue
      indicators.push({
        key: config.key,
        label: config.label,
        valueMs,
        timestamp: span.start_timestamp + valueMs / 1000,
        status: statusOf(config, valueMs, scoreOf(measurements, config.key)),
      })
    }
  }
  return indicators.toSorted((left, right) => left.timestamp - right.timestamp)
}

export function TraceVitalLine({
  vital,
  header = false,
}: {
  readonly vital: PlacedVital
  readonly header?: boolean
}) {
  return (
    <span
      className="console-issue-detail-trace-vital-line"
      data-status={vital.status}
      data-header={header || undefined}
      style={{ left: `${vital.percent}%` }}
      aria-hidden="true"
    />
  )
}

export function TraceVitalPill({ vital }: { readonly vital: PlacedVital }) {
  const { t } = useTranslation("issues")
  const name =
    vital.key === "lcp"
      ? t("detail.trace.vital.lcp")
      : vital.key === "fcp"
        ? t("detail.trace.vital.fcp")
        : t("detail.trace.vital.ttfb")
  const label = t("detail.trace.vital.tooltip", {
    name,
    value: formatTraceDuration(vital.valueMs),
  })
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            className="console-issue-detail-trace-vital-pill"
            data-status={vital.status}
            style={{ left: `${Math.min(96, Math.max(4, vital.percent))}%` }}
          />
        }
      >
        {vital.label}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
