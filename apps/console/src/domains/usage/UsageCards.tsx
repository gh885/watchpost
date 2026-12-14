import { useTranslation } from "react-i18next"

import { numberFormat } from "#/shared/lib/intl.ts"

import type { UsageTotals } from "./series.ts"

export function UsageCards({ totals }: { readonly totals: UsageTotals }) {
  const { t, i18n } = useTranslation("settings")
  const format = numberFormat(i18n.language)
  const cards = [
    { key: "total", label: t("usage.outcome.total"), value: totals.total },
    { key: "accepted", label: t("usage.outcome.accepted"), value: totals.accepted },
    { key: "rateLimited", label: t("usage.outcome.rateLimited"), value: totals.rateLimited },
    { key: "invalid", label: t("usage.outcome.invalid"), value: totals.invalid },
    {
      key: "clientDiscard",
      label: t("usage.outcome.clientDiscard"),
      value: totals.clientDiscard,
    },
  ] as const
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
      {cards.map((card) => (
        <div key={card.key} className="rounded-md border bg-card px-3 py-2.5">
          <div className="text-xs text-muted-foreground">{card.label}</div>
          <div className="mt-1 text-xl font-medium tabular-nums">{format.format(card.value)}</div>
        </div>
      ))}
    </div>
  )
}
