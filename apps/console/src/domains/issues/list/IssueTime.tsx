import { memo } from "react"
import { useTranslation } from "react-i18next"

import { utcDateFormat, utcHourMinuteFormat, utcTimeZoneLabel } from "#/shared/lib/intl.ts"
import { formatRelativeTime } from "#/shared/lib/time.ts"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/index.ts"

export const IssueTime = memo(function IssueTime({
  seconds,
  first = false,
}: {
  readonly seconds: number
  readonly first?: boolean
}) {
  const { t, i18n } = useTranslation("issues")
  const date = new Date(seconds * 1000)
  const label = first ? t("detail.firstSeen") : t("columns.lastSeen")
  const distance = formatRelativeTime(seconds, i18n.language, "narrow")
  const relative = first ? distance : t("feed.timeAgo", { time: distance })

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            data-slot="issue-time"
            className="relative z-1 cursor-default border-0 bg-transparent p-0 text-xs text-foreground underline decoration-muted-foreground decoration-dotted underline-offset-2 tabular-nums"
            aria-label={`${label}: ${relative}`}
          />
        }
      >
        <time dateTime={date.toISOString()}>{relative}</time>
      </TooltipTrigger>
      <TooltipContent>
        <div data-slot="issue-time-tooltip" className="flex flex-col gap-2">
          <div className="flex justify-center gap-2">
            {label} <strong className="font-medium">{relative}</strong>
          </div>
          <div className="flex justify-center gap-2">
            <span>{utcTimeZoneLabel(i18n.language)}</span>
            <span>{utcDateFormat(i18n.language).format(date)}</span>
            <span>{utcHourMinuteFormat(i18n.language).format(date)}</span>
          </div>
        </div>
      </TooltipContent>
    </Tooltip>
  )
})
