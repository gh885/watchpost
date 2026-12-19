import { notFound } from "@tanstack/react-router"
import type { i18n as I18nInstance } from "i18next"

import { isNotFoundError } from "#/shared/api/client.ts"

export function pageTitle(i18n: I18nInstance, page: string): string {
  return i18n.t("app:pageTitle", { app: i18n.t("app:title"), page })
}

export async function queryOrNotFound<T>(promise: Promise<T>): Promise<T> {
  try {
    return await promise
  } catch (error) {
    if (isNotFoundError(error)) throw notFound()
    throw error
  }
}
