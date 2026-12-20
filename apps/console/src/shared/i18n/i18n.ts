import { stringifySetCookie } from "cookie"
import { createInstance, type i18n as I18nInstance } from "i18next"
import { initReactI18next } from "react-i18next"

import {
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
    fallbackLng: "en-US",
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

const detectBrowserLocale = (): AppLocale =>
  resolveLocale([
    readCookie(document.cookie, LOCALE_COOKIE),
    ...navigator.languages,
    navigator.language,
  ])

let browserI18n: I18nInstance | undefined

export function getI18n(): I18nInstance {
  return (browserI18n ??= createI18n(detectBrowserLocale()))
}

export function setLocale(instance: I18nInstance, locale: AppLocale): void {
  document.cookie = stringifySetCookie({
    name: LOCALE_COOKIE,
    value: locale,
    path: "/",
    maxAge: 31536000,
    sameSite: "lax",
  })
  document.documentElement.lang = locale
  void instance.changeLanguage(locale)
}
