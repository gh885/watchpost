import { useTranslation } from "react-i18next"

import { numberFormat } from "#/shared/lib/intl.ts"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/index.ts"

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
    numberFormat(i18n.language, {
      notation: count >= 1000 ? "compact" : "standard",
      maximumFractionDigits: 1,
    }).format(count)
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            data-slot="issue-count"
            className="relative z-1 cursor-default tabular-nums"
            aria-label={format(value)}
          />
        }
      >
        {format(value)}
      </TooltipTrigger>
      <TooltipContent>
        <div
          data-slot="issue-count-tooltip"
          className="grid items-center gap-x-6 gap-y-2 text-left text-sm"
        >
          <strong className="col-span-full text-micro font-medium text-muted-foreground uppercase">
            {users ? t("feed.affectedUsers") : t("columns.eventCount")}
          </strong>
          <span>{t("feed.totalInPeriod", { period })}</span>
          <span className="text-right">{format(value)}</span>
          <span>{t("feed.sinceIssueBegan")}</span>
          <span className="text-right">{format(lifetime)}</span>
        </div>
      </TooltipContent>
    </Tooltip>
  )
}
