import { parseCookie } from "cookie"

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

export function resolveLocale(candidates: readonly (string | null | undefined)[]): AppLocale {
  for (const candidate of candidates) {
    if (candidate === null || candidate === undefined) continue
    const locale = normalizeLocale(candidate)
    if (locale !== undefined) return locale
  }

  return DEFAULT_LOCALE
}

export function readCookie(cookie: string | null | undefined, name: string): string | undefined {
  if (cookie === null || cookie === undefined) return undefined
  return parseCookie(cookie)[name]
}
