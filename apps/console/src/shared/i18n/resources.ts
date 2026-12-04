import {
  LOCALE_FILE_PATTERN,
  LOCALE_MODULES,
  SUPPORTED_LOCALES,
  type AppLocale,
} from "./locales.ts"

type Catalog = Record<AppLocale, Record<string, Record<string, string>>>

function emptyCatalog(): Catalog {
  return Object.fromEntries(SUPPORTED_LOCALES.map((locale) => [locale, {}])) as unknown as Catalog
}

export const RESOURCES: Catalog = Object.entries(LOCALE_MODULES).reduce<Catalog>(
  (catalog, [path, messages]) => {
    const matched = LOCALE_FILE_PATTERN.exec(path)
    const locale = matched?.groups?.locale
    const namespace = matched?.groups?.namespace

    if (locale === undefined || namespace === undefined) return catalog

    const appLocale = locale as AppLocale
    catalog[appLocale] = { ...catalog[appLocale], [namespace]: messages }

    return catalog
  },
  emptyCatalog(),
)

export const NAMESPACES = Object.keys(LOCALE_MODULES)
  .map((path) => LOCALE_FILE_PATTERN.exec(path)?.groups?.namespace)
  .filter((namespace): namespace is string => namespace !== undefined)
  .filter((namespace, index, all) => all.indexOf(namespace) === index)
  .toSorted()
