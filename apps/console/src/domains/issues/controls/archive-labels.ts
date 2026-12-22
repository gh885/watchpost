import type { TFunction } from "i18next"

export const IGNORE_DURATIONS = [30, 120, 360, 1440, 10080] as const
export const IGNORE_COUNTS = [1, 10, 100, 1000, 10000, 100000] as const
export const IGNORE_WINDOWS = [60, 1440, 10080] as const

export function archiveDurationLabel(t: TFunction<"issues">, minutes: number): string {
  if (minutes % 1440 === 0) return t("feed.archive.days", { count: minutes / 1440 })
  if (minutes % 60 === 0) return t("feed.archive.hours", { count: minutes / 60 })
  return t("feed.archive.minutes", { count: minutes })
}

export function archiveWindowLabel(t: TFunction<"issues">, minutes: number): string {
  if (minutes === 60) return t("feed.archive.perHour")
  if (minutes === 1440) return t("feed.archive.perDay")
  return t("feed.archive.perWeek")
}
