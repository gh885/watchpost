import { DEFAULT_LOCALE, SUPPORTED_LOCALES, type AppLocale } from "./locales.ts"

export { DEFAULT_LOCALE, SUPPORTED_LOCALES }
export type { AppLocale }

export const LOCALE_COOKIE = "watchpost.locale"

function parseIntlLocale(tag: string): Intl.Locale | undefined {
  try {
    return new Intl.Locale(tag)
  } catch {
    return undefined
  }
}

function isAppLocale(value: unknown): value is AppLocale {
  return SUPPORTED_LOCALES.some((locale) => locale === value)
}

export function normalizeLocale(value?: string): AppLocale | undefined {
  if (value === undefined) return undefined
  const input = value.trim().replaceAll("_", "-")
  if (input.length === 0) return undefined

  const requested = parseIntlLocale(input)
  if (requested === undefined) return undefined
  if (isAppLocale(requested.baseName)) return requested.baseName

  return SUPPORTED_LOCALES.find((locale) => {
    const supported = new Intl.Locale(locale)
    if (supported.language !== requested.language) return false
    if (requested.script !== undefined && supported.script !== undefined) {
      return requested.script === supported.script
    }
    return true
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

export function resolveLocale(candidates: readonly (string | null | undefined)[]): AppLocale {
  for (const candidate of candidates) {
    if (candidate === null || candidate === undefined) continue
    for (const tag of acceptLanguageTags(candidate)) {
      const locale = normalizeLocale(tag)
      if (locale !== undefined) return locale
    }
  }

  return DEFAULT_LOCALE
}

export function readCookie(cookie: string | null | undefined, name: string): string | undefined {
  if (cookie === null || cookie === undefined) return undefined
  for (const part of cookie.split(";")) {
    const [key = "", ...value] = part.trim().split("=")
    if (key === name) return value.join("=")
  }
  return undefined
}
