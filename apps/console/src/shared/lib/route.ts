import type { i18n as I18nInstance } from "i18next"

export function pageTitle(i18n: I18nInstance, page: string): string {
  return i18n.t("app:pageTitle", { app: i18n.t("app:title"), page: i18n.t(page) })
}
