import { useTranslation } from "react-i18next"

import { dateFormat } from "#/shared/lib/intl.ts"
import { formatRelativeTime } from "#/shared/lib/time.ts"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/index.ts"

export function IssueTime({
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
  const timeZone = dateFormat(i18n.language, { timeZone: "UTC", timeZoneName: "short" })
    .formatToParts(date)
    .find((part) => part.type === "timeZoneName")?.value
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
            <span>{timeZone}</span>
            <span>
              {dateFormat(i18n.language, {
                year: "numeric",
                month: "short",
                day: "numeric",
                timeZone: "UTC",
              }).format(date)}
            </span>
            <span>
              {dateFormat(i18n.language, {
                hour: "2-digit",
                minute: "2-digit",
                hourCycle: "h23",
                timeZone: "UTC",
              }).format(date)}
            </span>
          </div>
        </div>
      </TooltipContent>
    </Tooltip>
  )
}
