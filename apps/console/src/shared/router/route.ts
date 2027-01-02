import { notFound } from "@tanstack/react-router"
import { Predicate } from "effect"
import type { i18n as I18nInstance } from "i18next"

const hasNotFoundShape = (value: unknown): boolean =>
  Predicate.isObject(value) && (value._tag === "NotFoundError" || value.status === 404)

const isNotFoundError = (error: unknown): boolean =>
  hasNotFoundShape(error) || (Predicate.isObject(error) && hasNotFoundShape(error.cause))

function pageTitle(i18n: I18nInstance, page: string): string {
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

export const pageHeadTitle = (i18n: I18nInstance, page: string) => ({
  meta: [{ title: pageTitle(i18n, page) }],
})

export function pageHead(key: string) {
  return ({ match }: { readonly match: { readonly context: { readonly i18n: I18nInstance } } }) =>
    pageHeadTitle(match.context.i18n, match.context.i18n.t(key))
}
