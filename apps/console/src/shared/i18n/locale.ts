import { Option } from "effect"

import { DEFAULT_LOCALE, SUPPORTED_LOCALES, type AppLocale } from "./locales.ts"

export { DEFAULT_LOCALE, SUPPORTED_LOCALES }
export type { AppLocale }

export const LOCALE_COOKIE = "watchpost.locale"

const asIntlLocale = Option.liftThrowable((tag: string) => new Intl.Locale(tag))

function isAppLocale(value: unknown): value is AppLocale {
  return SUPPORTED_LOCALES.some((locale) => locale === value)
}

export function normalizeLocale(value: Option.Option<string>): Option.Option<AppLocale> {
  return Option.flatMap(value, (raw) => {
    const input = raw.trim().replaceAll("_", "-")
    if (input.length === 0) return Option.none()

    return Option.flatMap(asIntlLocale(input), (requested) => {
      if (isAppLocale(requested.baseName)) return Option.some(requested.baseName)

      const match = SUPPORTED_LOCALES.find((locale) => {
        const supported = new Intl.Locale(locale)
        if (supported.language !== requested.language) return false
        if (requested.script !== undefined && supported.script !== undefined) {
          return requested.script === supported.script
        }
        return true
      })

      return Option.fromUndefinedOr(match)
    })
  })
}

function acceptLanguageTags(header: string): readonly string[] {
  return header
    .split(",")
    .map((part) => {
      const [tag = "", ...params] = part.trim().split(";")
      const quality = params.map((param) => param.trim()).find((param) => param.startsWith("q="))
      const parsed = quality === undefined ? 1 : Number(quality.slice(2))

      return { tag: tag.trim(), quality: Number.isFinite(parsed) ? parsed : 0 }
    })
    .filter((item) => item.tag.length > 0 && item.quality > 0 && item.quality <= 1)
    .toSorted((a, b) => b.quality - a.quality)
    .map((item) => item.tag)
}

export function resolveLocale(candidates: readonly Option.Option<string>[]): AppLocale {
  for (const candidate of candidates) {
    for (const tag of Option.match(candidate, {
      onNone: () => [],
      onSome: (value) => acceptLanguageTags(value),
    })) {
      const locale = normalizeLocale(Option.some(tag))
      if (Option.isSome(locale)) return locale.value
    }
  }

  return DEFAULT_LOCALE
}

export function readCookie(cookie: Option.Option<string>, name: string): Option.Option<string> {
  return Option.flatMap(cookie, (raw) => {
    for (const part of raw.split(";")) {
      const [key = "", ...value] = part.trim().split("=")
      if (key === name) return Option.some(value.join("="))
    }
    return Option.none()
  })
}
