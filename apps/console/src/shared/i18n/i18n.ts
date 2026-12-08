import { createIsomorphicFn } from "@tanstack/react-start"
import { getRequestHeaders } from "@tanstack/react-start/server"
import { createInstance, type i18n as I18nInstance } from "i18next"
import { Option } from "effect"
import { initReactI18next } from "react-i18next"

import {
  DEFAULT_LOCALE,
  LOCALE_COOKIE,
  readCookie,
  resolveLocale,
  SUPPORTED_LOCALES,
  type AppLocale,
} from "./locale.ts"
import { NAMESPACES, RESOURCES } from "./resources.ts"

function createI18n(locale: AppLocale): I18nInstance {
  const instance = createInstance()

  void instance.use(initReactI18next).init({
    lng: locale,
    fallbackLng: DEFAULT_LOCALE,
    supportedLngs: SUPPORTED_LOCALES,
    resources: RESOURCES,
    ns: NAMESPACES,
    defaultNS: "app",
    keySeparator: false,
    nsSeparator: ":",
    interpolation: { escapeValue: false },
    initAsync: false,
  })

  return instance
}

const requestLocale = createIsomorphicFn()
  .server((): AppLocale => {
    try {
      const headers = getRequestHeaders()

      return resolveLocale([
        readCookie(Option.fromNullOr(headers.get("cookie")), LOCALE_COOKIE),
        Option.fromNullOr(headers.get("accept-language")),
      ])
    } catch {
      return DEFAULT_LOCALE
    }
  })
  .client((): AppLocale =>
    resolveLocale([
      readCookie(Option.some(document.cookie), LOCALE_COOKIE),
      ...navigator.languages.map((language) => Option.some(language)),
      Option.some(navigator.language),
    ]),
  )

let browserI18n: I18nInstance | undefined

export const getI18n = createIsomorphicFn()
  .server((): I18nInstance => createI18n(requestLocale()))
  .client((): I18nInstance => (browserI18n ??= createI18n(requestLocale())))

export function setLocale(instance: I18nInstance, locale: AppLocale): void {
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax`
  document.documentElement.lang = locale
  void instance.changeLanguage(locale)
}
