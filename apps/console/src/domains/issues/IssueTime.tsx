import { useTranslation } from "react-i18next"
import { Tooltip, TooltipContent, TooltipTrigger } from "@watchpost/ui"

function relativeTime(seconds: number, language: string) {
  const elapsed = Math.max(0, Date.now() / 1000 - seconds)
  const [value, unit] =
    elapsed < 60
      ? [Math.floor(elapsed), "second" as const]
      : elapsed < 3600
        ? [Math.floor(elapsed / 60), "minute" as const]
        : elapsed < 86400
          ? [Math.floor(elapsed / 3600), "hour" as const]
          : elapsed < 2592000
            ? [Math.floor(elapsed / 86400), "day" as const]
            : elapsed < 31536000
              ? [Math.floor(elapsed / 2592000), "month" as const]
              : [Math.floor(elapsed / 31536000), "year" as const]
  return new Intl.NumberFormat(language, {
    style: "unit",
    unit,
    unitDisplay: "narrow",
    maximumFractionDigits: 0,
  }).format(value)
}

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
  const distance = relativeTime(seconds, i18n.language)
  const relative = first ? distance : t("feed.timeAgo", { time: distance })
  const timeZone = new Intl.DateTimeFormat(i18n.language, {
    timeZone: "UTC",
    timeZoneName: "short",
  })
    .formatToParts(date)
    .find((part) => part.type === "timeZoneName")?.value
  const dateText = new Intl.DateTimeFormat(i18n.language, {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(date)
  const timeText = new Intl.DateTimeFormat(i18n.language, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "UTC",
  }).format(date)
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <time
            data-slot="issue-time"
            dateTime={date.toISOString()}
            tabIndex={0}
            aria-label={label}
          />
        }
      >
        {relative}
      </TooltipTrigger>
      <TooltipContent>
        <div data-slot="issue-time-tooltip">
          <div>
            {label} <strong>{relative}</strong>
          </div>
          <div>
            <span>{timeZone}</span>
            <span>{dateText}</span>
            <span>{timeText}</span>
          </div>
        </div>
      </TooltipContent>
    </Tooltip>
  )
}
