import { useTranslation } from "react-i18next"
import { Tooltip, TooltipContent, TooltipTrigger } from "@watchpost/ui"

export function IssueCount({
  value,
  lifetime,
  users = false,
  period,
}: {
  readonly value: number
  readonly lifetime: number
  readonly users?: boolean
  readonly period: string
}) {
  const { t, i18n } = useTranslation("issues")
  const format = (count: number) =>
    new Intl.NumberFormat(i18n.language, {
      notation: count >= 1000 ? "compact" : "standard",
      maximumFractionDigits: 1,
    }).format(count)
  return (
    <Tooltip>
      <TooltipTrigger
        render={<button type="button" data-slot="issue-count" aria-label={format(value)} />}
      >
        {format(value)}
      </TooltipTrigger>
      <TooltipContent>
        <div data-slot="issue-count-tooltip">
          <strong>{users ? t("feed.affectedUsers") : t("columns.eventCount")}</strong>
          <span>{t("feed.totalInPeriod", { period })}</span>
          <span>{format(value)}</span>
          <span>{t("feed.sinceIssueBegan")}</span>
          <span>{format(lifetime)}</span>
        </div>
      </TooltipContent>
    </Tooltip>
  )
}
