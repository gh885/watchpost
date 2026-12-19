import { createRouter } from "@tanstack/react-router"

import { createQueryClient } from "#/app/query-client.ts"
import { getI18n } from "#/shared/i18n/i18n.ts"
import { Skeleton } from "@/index.ts"

import { routeTree } from "./routeTree.gen.ts"

function DefaultPending() {
  return (
    <div className="flex flex-col gap-3 p-8">
      <Skeleton className="h-4 w-1/3" />
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="h-4 w-1/2" />
    </div>
  )
}

export function getRouter() {
  const queryClient = createQueryClient()
  const i18n = getI18n()

  return createRouter({
    routeTree,
    context: { queryClient, i18n },
    scrollRestoration: true,
    defaultPreload: "intent",
    defaultPreloadStaleTime: 30_000,
    defaultPendingMs: 200,
    defaultPendingComponent: DefaultPending,
  })
}

declare module "@tanstack/react-router" {
  interface StaticDataRouteOption {
    readonly layout?: "auth"
  }

  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
