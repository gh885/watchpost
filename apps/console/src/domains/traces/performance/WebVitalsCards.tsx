import type { WebVitalKey, WebVitalSummary } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { formatDurationColumn, formatRate } from "#/domains/traces/format.ts"
import { numberFormat } from "#/shared/format.ts"
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card.tsx"

const VITAL_LABELS: Readonly<Record<WebVitalKey, string>> = {
  lcp: "LCP",
  fcp: "FCP",
  cls: "CLS",
  inp: "INP",
  ttfb: "TTFB",
}

const formatVitalValue = (key: WebVitalKey, value: number, locale: string): string =>
  key === "cls"
    ? numberFormat(locale, { maximumFractionDigits: 3 }).format(value)
    : formatDurationColumn(value, locale)

function VitalCard({ vital }: { readonly vital: WebVitalSummary }) {
  const { t, i18n } = useTranslation("traces")
  const locale = i18n.language
  const total = vital.good + vital.meh + vital.poor
  const ratio = (count: number) => (total <= 0 ? 0 : count / total)
  const segments = [
    { key: "good", count: vital.good, className: "bg-success" },
    { key: "meh", count: vital.meh, className: "bg-warning" },
    { key: "poor", count: vital.poor, className: "bg-destructive" },
  ] as const
  return (
    <Card size="sm" className="min-w-0">
      <CardHeader className="items-baseline">
        <CardTitle className="font-sans text-sm leading-none">{VITAL_LABELS[vital.key]}</CardTitle>
        <CardAction>
          <span className="text-xs text-muted-foreground">
            {t("vitals.p75", { value: formatVitalValue(vital.key, vital.p75, locale) })}
          </span>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        <div
          className="flex h-1.5 w-full overflow-hidden rounded-full bg-neutral-muted"
          aria-hidden="true"
        >
          {segments.map((segment) =>
            segment.count === 0 ? null : (
              <span
                key={segment.key}
                className={segment.className}
                style={{ width: `${ratio(segment.count) * 100}%` }}
              />
            ),
          )}
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {segments.map((segment) => (
            <span key={segment.key} className="inline-flex items-center gap-1">
              <span className={`size-2 rounded-full ${segment.className}`} aria-hidden="true" />
              {formatRate(ratio(segment.count), locale)}
            </span>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

export function WebVitalsCards({ vitals }: { readonly vitals: readonly WebVitalSummary[] }) {
  const { t } = useTranslation("traces")
  if (vitals.length === 0) return null
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-sm font-medium text-foreground">{t("vitals.title")}</h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {vitals.map((vital) => (
          <VitalCard key={vital.key} vital={vital} />
        ))}
      </div>
    </section>
  )
}
