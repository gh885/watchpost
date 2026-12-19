import {
  createFileRoute,
  Outlet,
  retainSearchParams,
  type ErrorComponentProps,
} from "@tanstack/react-router"

import { ensureConsoleContext } from "#/app/context.ts"
import { parseProjectSearch } from "#/domains/projects/search.ts"
import { ConsoleLayout } from "#/layout/ConsoleLayout.tsx"
import { ConsolePending, RouteError, RouteNotFound } from "#/layout/RouteFeedback.tsx"

export const Route = createFileRoute("/_app")({
  validateSearch: parseProjectSearch,
  search: { middlewares: [retainSearchParams(["projectId"])] },
  beforeLoad: async ({ context }) => {
    const { userId, organizationId, projects } = await ensureConsoleContext(context.queryClient)
    return { userId, organizationId, projects }
  },
  pendingComponent: ConsolePending,
  errorComponent: AppErrorFallback,
  notFoundComponent: AppNotFoundFallback,
  component: AppLayoutRoute,
})

function AppErrorFallback({ reset }: ErrorComponentProps) {
  return <RouteError reset={reset} fullScreen />
}

function AppNotFoundFallback() {
  return <RouteNotFound />
}

function AppLayoutRoute() {
  return (
    <ConsoleLayout>
      <Outlet />
    </ConsoleLayout>
  )
}
