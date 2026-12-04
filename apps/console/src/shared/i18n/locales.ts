const modules = import.meta.glob<Record<string, string>>("../../locales/*/*.json", {
  eager: true,
  import: "default",
})

export const LOCALE_FILE_PATTERN = /\/locales\/(?<locale>[^/]+)\/(?<namespace>[^/]+)\.json$/

export const DEFAULT_LOCALE = "zh-Hans-CN"

function discoveredLocales(): ReadonlyArray<string> {
  const locales = Object.keys(modules)
    .map((path) => LOCALE_FILE_PATTERN.exec(path)?.groups?.locale)
    .filter((locale): locale is string => locale !== undefined)

  return [...new Set(locales)]
}

export const SUPPORTED_LOCALES = discoveredLocales().toSorted((a, b) => {
  if (a === DEFAULT_LOCALE) return -1
  if (b === DEFAULT_LOCALE) return 1
  return a.localeCompare(b)
})

if (!SUPPORTED_LOCALES.includes(DEFAULT_LOCALE)) {
  // x18n-ignore
  throw new Error(`Missing locale resources for ${DEFAULT_LOCALE}`)
}

export type AppLocale = (typeof SUPPORTED_LOCALES)[number]

export const LOCALE_MODULES = modules
