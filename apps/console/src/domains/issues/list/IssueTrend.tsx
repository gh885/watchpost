import { epochSecondsToDate } from "@watchpost/contract"
import { useState, type PointerEvent } from "react"
import { useTranslation } from "react-i18next"

import { dateFormat, numberFormat } from "#/shared/format.ts"

const COMPACT_NUMBER_OPTIONS: Intl.NumberFormatOptions = { notation: "compact" }

const UTC_TREND_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "UTC",
  timeZoneName: "short",
}

const VIEW_WIDTH = 159
const VIEW_HEIGHT = 36
const PEAK_GUTTER = 30
const BAR_GAP_RATIO = 0.2

function buildBarsPath(
  trend: readonly number[],
  step: number,
  barWidth: number,
  barOffset: number,
  domainMax: number,
): string {
  const segments: string[] = []
  for (let index = 0; index < trend.length; index += 1) {
    const value = trend[index]
    if (value === undefined || value <= 0) continue
    const height = Math.max(1, (value / domainMax) * VIEW_HEIGHT)
    const x = index * step + barOffset
    const y = VIEW_HEIGHT - height
    segments.push(`M${x},${VIEW_HEIGHT}V${y}h${barWidth}V${VIEW_HEIGHT}Z`)
  }
  return segments.join("")
}

export function IssueTrend({
  trend,
  events,
  start,
  interval,
  status,
}: {
  readonly trend: readonly number[]
  readonly events: number
  readonly start: number | undefined
  readonly interval: number | undefined
  readonly status: string
}) {
  const { t, i18n } = useTranslation("issues")
  const [hovered, setHovered] = useState<number | null>(null)
  const count = trend.length
  const peak = count === 0 ? 0 : Math.max(0, ...trend)
  const plotWidth = peak > 0 ? VIEW_WIDTH - PEAK_GUTTER : VIEW_WIDTH
  const step = count > 0 ? plotWidth / count : 0
  const barWidth = Math.max(1, step * (1 - BAR_GAP_RATIO))
  const barOffset = (step - barWidth) / 2
  const domainMax = peak > 0 ? peak * 1.6 : 1
  const peakY = peak > 0 ? VIEW_HEIGHT - (peak / domainMax) * VIEW_HEIGHT : VIEW_HEIGHT
  const barsPath = buildBarsPath(trend, step, barWidth, barOffset, domainMax)

  const onMove = (event: PointerEvent<HTMLDivElement>) => {
    if (count === 0) return
    const rect = event.currentTarget.getBoundingClientRect()
    if (rect.width <= 0) return
    const x = ((event.clientX - rect.left) / rect.width) * VIEW_WIDTH
    if (x < 0 || x >= plotWidth) {
      setHovered(null)
      return
    }
    const index = Math.min(count - 1, Math.max(0, Math.floor(x / step)))
    setHovered((prev) => (prev === index ? prev : index))
  }

  const hoveredValue = hovered === null ? undefined : trend[hovered]
  const hoveredDate =
    hovered !== null && start !== undefined && interval !== undefined
      ? dateFormat(i18n.language, UTC_TREND_DATE_OPTIONS).format(
          epochSecondsToDate(start + hovered * interval),
        )
      : undefined

  return (
    <div data-slot="issue-trend" className="flex flex-col text-xs text-muted-foreground">
      <div
        data-slot="issue-trend-plot"
        role="img"
        className="relative z-1 block h-9 w-full"
        aria-label={t("feed.trendLabel", { count: events })}
        onPointerMove={onMove}
        onPointerLeave={() => {
          setHovered(null)
        }}
      >
        <svg
          viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
          preserveAspectRatio="none"
          className="block size-full overflow-visible"
          aria-hidden="true"
        >
          {peak > 0 && (
            <line
              x1={0}
              x2={plotWidth}
              y1={peakY}
              y2={peakY}
              stroke="var(--color-border)"
              strokeOpacity={0.6}
              strokeDasharray="4 3"
              vectorEffect="non-scaling-stroke"
            />
          )}
          {hovered !== null && (
            <rect
              x={hovered * step}
              y={0}
              width={step}
              height={VIEW_HEIGHT}
              fill="var(--color-neutral-muted)"
            />
          )}
          {barsPath !== "" && <path d={barsPath} fill="var(--color-chart-1)" />}
        </svg>
        {hoveredValue !== undefined && (
          <div
            data-slot="issue-trend-tooltip"
            className="pointer-events-none absolute right-0 bottom-full z-20 mb-1 flex flex-col gap-2 rounded-lg border bg-overlay px-3 py-2 text-xs whitespace-nowrap text-foreground shadow-popup"
          >
            <div className="flex justify-between gap-8">
              <span>{t("columns.eventCount")}</span>
              <strong>{hoveredValue}</strong>
            </div>
            {hoveredDate !== undefined && <span>{hoveredDate}</span>}
          </div>
        )}
        {peak > 0 && (
          <span
            data-slot="issue-trend-peak"
            className="pointer-events-none absolute top-0 right-0 text-micro leading-none text-muted-foreground"
          >
            {numberFormat(i18n.language, COMPACT_NUMBER_OPTIONS).format(peak)}
          </span>
        )}
      </div>
      <span>{status}</span>
    </div>
  )
}
