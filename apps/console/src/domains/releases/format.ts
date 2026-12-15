import type { ReleaseCommit } from "@watchpost/contract"
import { Option } from "effect"

import { dateFormat, numberFormat } from "#/shared/lib/intl.ts"

export function relativeTime(seconds: number, language: string): string {
  const elapsed = Math.max(0, Math.floor(Date.now() / 1000) - seconds)
  const [value, unit] =
    elapsed < 60
      ? [elapsed, "second" as const]
      : elapsed < 3600
        ? [Math.floor(elapsed / 60), "minute" as const]
        : elapsed < 86400
          ? [Math.floor(elapsed / 3600), "hour" as const]
          : elapsed < 2592000
            ? [Math.floor(elapsed / 86400), "day" as const]
            : elapsed < 31536000
              ? [Math.floor(elapsed / 2592000), "month" as const]
              : [Math.floor(elapsed / 31536000), "year" as const]
  return numberFormat(language, {
    style: "unit",
    unit,
    unitDisplay: "short",
    maximumFractionDigits: 0,
  }).format(value)
}

export function shortDate(seconds: number, locale: string): string {
  return dateFormat(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(seconds * 1000))
}

export function semver(version: string): boolean {
  return /^\d+\.\d+\.\d+(?:[-+].*)?$/u.test(version)
}

export function firstLine(message: string | null, fallback: string): string {
  if (message === null) return fallback
  const [title] = message.split("\n")
  return title === undefined || title === "" ? fallback : title
}

export function commitTitle(commit: ReleaseCommit): string {
  return firstLine(Option.getOrNull(commit.message), commit.id)
}

export function commitBody(commit: ReleaseCommit): string {
  const message = Option.getOrNull(commit.message)
  if (message === null) return ""
  return message.split("\n").slice(1).join(" ").trim()
}

export function commitAuthor(commit: ReleaseCommit): string {
  return [Option.getOrNull(commit.author_name), Option.getOrNull(commit.author_email)]
    .filter((part): part is string => part !== null && part !== "")
    .join(" ")
}
