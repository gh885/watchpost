import { createRouter } from "@tanstack/react-router"
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query"

import { createQueryClient } from "#/app/query-client.ts"
import { getI18n } from "#/shared/i18n/i18n.ts"

import { routeTree } from "./routeTree.gen.ts"

export function getRouter() {
  const queryClient = createQueryClient()
  const i18n = getI18n()

  const router = createRouter({
    routeTree,
    context: { queryClient, i18n },
    scrollRestoration: true,
    defaultPreload: "intent",
    defaultPreloadStaleTime: 30_000,
  })

  setupRouterSsrQueryIntegration({ router, queryClient })

  return router
}

declare module "@tanstack/react-router" {
  interface StaticDataRouteOption {
    readonly layout?: "auth"
  }

  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
