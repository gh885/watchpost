import { createFileRoute } from "@tanstack/react-router"

import {
  UptimeMonitorDetailRouteView,
  UptimeMonitorNotFound,
} from "#/domains/monitors/MonitorRouteViews.tsx"
import { monitorQueries } from "#/domains/monitors/queries.ts"
import { parseUptimeMonitorIdParam } from "#/shared/api/ids.ts"
import { pageHead, queryOrNotFound } from "#/shared/router/route.ts"

export const Route = createFileRoute("/_app/_project/monitors/uptime/$monitorId")({
  params: { parse: ({ monitorId }) => parseUptimeMonitorIdParam(monitorId) },
  staticData: { section: "monitors" },
  loader: async ({ context, params }) => {
    if (context.project === undefined) return
    await queryOrNotFound(
      context.queryClient.query(monitorQueries.uptime(context.project.projectId, params.monitorId)),
    )
  },
  head: pageHead("monitors:uptime.page.title"),
  notFoundComponent: UptimeMonitorNotFound,
  component: UptimeMonitorDetailRoute,
})

function UptimeMonitorDetailRoute() {
  const { monitorId } = Route.useParams()
  const { projectId } = Route.useSearch()
  return <UptimeMonitorDetailRouteView monitorId={monitorId} projectId={projectId} />
}
