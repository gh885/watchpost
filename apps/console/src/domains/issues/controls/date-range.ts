import { epochSecondsToDate, parseRelativeRange } from "@watchpost/contract"
import { format, getUnixTime, startOfDay } from "date-fns"
import type { TFunction } from "i18next"

import type { IssuesSearch } from "#/domains/issues/search/params.ts"
import { dateFormat } from "#/shared/format.ts"

export type RelativeRangeOption = readonly [value: string, label: string]

export function toDateParts(date: Date) {
  return {
    date: startOfDay(date),
    time: format(date, "HH:mm"),
  }
}

export function toSeconds(date: Date, time: string, utc: boolean): number {
  const [hours = 0, minutes = 0] = time
    .split(":")
    .map((part) => (Number.isFinite(Number(part)) ? Number(part) : 0))
  const year = date.getFullYear()
  const month = date.getMonth()
  const day = date.getDate()
  return getUnixTime(
    utc
      ? new Date(Date.UTC(year, month, day, hours, minutes))
      : new Date(year, month, day, hours, minutes),
  )
}

export function parseRelativeRangeInput(
  query: string,
  t: TFunction<"issues">,
): RelativeRangeOption | undefined {
  const parsed = parseRelativeRange(query)
  if (parsed === undefined) return undefined
  const { count, unit } = parsed
  const label =
    unit === "h"
      ? t("range.lastHours", { count })
      : unit === "d"
        ? t("range.lastDays", { count })
        : t("range.lastWeeks", { count })
  return [`${count}${unit}`, label]
}

export function filterRelativeRangeOptions(
  query: string,
  relativeOption: RelativeRangeOption | undefined,
  t: TFunction<"issues">,
): readonly RelativeRangeOption[] {
  const relative = query.trim().toLowerCase()
  const options: readonly RelativeRangeOption[] = [
    ["1h", t("range.lastHour")],
    ["24h", t("range.last24Hours")],
    ["7d", t("range.last7Days")],
    ["14d", t("range.last14Days")],
    ["30d", t("range.last30Days")],
  ]
  return [
    ...(relativeOption ? [relativeOption] : []),
    ...options.filter(
      ([value, text]) =>
        query === "" || text.toLowerCase().includes(relative) || value === relative,
    ),
  ]
}

export function formatRangeTriggerLabel(search: IssuesSearch, language: string): string {
  const selectedRange = search.range ?? "7d"
  if (search.range === "custom" && search.start !== undefined && search.end !== undefined) {
    const fmt = dateFormat(language, { month: "short", day: "numeric", timeZone: "UTC" })
    return `${fmt.format(epochSecondsToDate(search.start))} – ${fmt.format(epochSecondsToDate(search.end))}`
  }
  return selectedRange.toUpperCase()
}
