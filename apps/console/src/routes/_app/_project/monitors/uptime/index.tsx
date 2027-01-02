import { createFileRoute } from "@tanstack/react-router"

import { MonitorListRouteView } from "#/domains/monitors/MonitorRouteViews.tsx"
import { monitorQueries } from "#/domains/monitors/queries.ts"
import { prefetch } from "#/shared/query/queries.ts"
import { pageHead } from "#/shared/router/route.ts"

export const Route = createFileRoute("/_app/_project/monitors/uptime/")({
  staticData: { section: "monitors" },
  loader: ({ context }) => {
    if (context.project === undefined) return
    prefetch(context.queryClient.query(monitorQueries.uptimes(context.project.projectId)))
  },
  head: pageHead("monitors:uptime.page.title"),
  component: UptimeMonitorsRoute,
})

function UptimeMonitorsRoute() {
  const { projectId } = Route.useSearch()
  return <MonitorListRouteView kind="uptime" projectId={projectId} />
}
