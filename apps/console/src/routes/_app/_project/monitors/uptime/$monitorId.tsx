import { createFileRoute } from "@tanstack/react-router"

import {
  UptimeMonitorDetailRouteView,
  UptimeMonitorNotFound,
} from "#/domains/monitors/MonitorRouteViews.tsx"
import { monitorQueries } from "#/domains/monitors/queries.ts"
import {
  monitorDetailLoader,
  monitorLoaderDeps,
  monitorRemountDeps,
  monitorSectionStaticData,
} from "#/routes/_app/_project/monitors/-monitor-shared.ts"
import { parseUptimeMonitorIdParam } from "#/shared/api/ids.ts"
import { pageHead } from "#/shared/router/route.ts"

export const Route = createFileRoute("/_app/_project/monitors/uptime/$monitorId")({
  params: { parse: ({ monitorId }) => parseUptimeMonitorIdParam(monitorId) },
  staticData: monitorSectionStaticData,
  loaderDeps: monitorLoaderDeps,
  loader: ({ context, params }) =>
    monitorDetailLoader(context, params.monitorId, (queryClient, projectId, monitorId) =>
      queryClient.query(monitorQueries.uptime(projectId, monitorId)),
    ),
  remountDeps: monitorRemountDeps,
  head: pageHead("monitors:uptime.page.title"),
  notFoundComponent: UptimeMonitorNotFound,
  component: UptimeMonitorDetailRoute,
})

function UptimeMonitorDetailRoute() {
  const { monitorId } = Route.useParams()
  const { projectId } = Route.useSearch()
  return <UptimeMonitorDetailRouteView monitorId={monitorId} projectId={projectId} />
}
