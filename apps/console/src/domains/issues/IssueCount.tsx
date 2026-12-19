import { memo } from "react"
import { useTranslation } from "react-i18next"

import { formatCompactCount } from "#/shared/lib/intl.ts"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/index.ts"

export const IssueCount = memo(function IssueCount({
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
  const formattedValue = formatCompactCount(i18n.language, value)

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            data-slot="issue-count"
            className="relative z-1 cursor-default tabular-nums"
            aria-label={formattedValue}
          />
        }
      >
        {formattedValue}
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
          <span className="text-right">{formattedValue}</span>
          <span>{t("feed.sinceIssueBegan")}</span>
          <span className="text-right">{formatCompactCount(i18n.language, lifetime)}</span>
        </div>
      </TooltipContent>
    </Tooltip>
  )
})
