const modules = import.meta.glob<Record<string, string>>("../../locales/*/*.json", {
  eager: true,
  import: "default",
})

const LOCALE_FILE_PATTERN = /\/locales\/(?<locale>[^/]+)\/(?<namespace>[^/]+)\.json$/u

export const DEFAULT_LOCALE = "zh-Hans-CN"

function discoveredLocales(): readonly string[] {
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

export type Catalog = Record<AppLocale, Record<string, Record<string, string>>>

function emptyCatalog(): Catalog {
  return Object.fromEntries(SUPPORTED_LOCALES.map((locale) => [locale, {}]))
}

export const RESOURCES: Catalog = Object.entries(modules).reduce<Catalog>(
  (catalog, [path, messages]) => {
    const matched = LOCALE_FILE_PATTERN.exec(path)
    const locale = matched?.groups?.locale
    const namespace = matched?.groups?.namespace

    if (locale === undefined || namespace === undefined) return catalog

    catalog[locale] = { ...catalog[locale], [namespace]: messages }

    return catalog
  },
  emptyCatalog(),
)

export const NAMESPACES = [
  ...new Set(
    Object.keys(modules)
      .map((path) => LOCALE_FILE_PATTERN.exec(path)?.groups?.namespace)
      .filter((namespace): namespace is string => namespace !== undefined),
  ),
].toSorted()
