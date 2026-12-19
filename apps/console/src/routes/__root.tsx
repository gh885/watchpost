import type { QueryClient } from "@tanstack/react-query"
import {
  createRootRouteWithContext,
  HeadContent,
  Outlet,
  type ErrorComponentProps,
} from "@tanstack/react-router"
import type { i18n as I18nInstance } from "i18next"

import { RouteError, RouteNotFound } from "#/layout/RouteFeedback.tsx"

export const Route = createRootRouteWithContext<{
  queryClient: QueryClient
  i18n: I18nInstance
}>()({
  head: ({ match }) => {
    const { t } = match.context.i18n
    return {
      meta: [{ title: t("app:title") }, { name: "description", content: t("app:description") }],
    }
  },
  component: RootLayout,
  notFoundComponent: RootNotFoundFallback,
  errorComponent: RootErrorFallback,
})

function RootLayout() {
  return (
    <>
      <HeadContent />
      <Outlet />
    </>
  )
}

function RootErrorFallback({ reset }: ErrorComponentProps) {
  return <RouteError reset={reset} fullScreen />
}

function RootNotFoundFallback() {
  return <RouteNotFound fullScreen />
}
