import { createFileRoute } from "@tanstack/react-router"

import {
  CronMonitorDetailRouteView,
  CronMonitorNotFound,
} from "#/domains/monitors/MonitorRouteViews.tsx"
import { monitorQueries } from "#/domains/monitors/queries.ts"
import {
  monitorDetailLoader,
  monitorLoaderDeps,
  monitorRemountDeps,
  monitorSectionStaticData,
} from "#/routes/_app/_project/monitors/-monitor-shared.ts"
import { parseCronMonitorIdParam } from "#/shared/api/ids.ts"
import { pageHead } from "#/shared/router/route.ts"

export const Route = createFileRoute("/_app/_project/monitors/$monitorId")({
  params: { parse: ({ monitorId }) => parseCronMonitorIdParam(monitorId) },
  staticData: monitorSectionStaticData,
  loaderDeps: monitorLoaderDeps,
  loader: ({ context, params }) =>
    monitorDetailLoader(context, params.monitorId, (queryClient, projectId, monitorId) =>
      queryClient.query(monitorQueries.cron(projectId, monitorId)),
    ),
  remountDeps: monitorRemountDeps,
  head: pageHead("monitors:page.title"),
  notFoundComponent: CronMonitorNotFound,
  component: CronMonitorDetailRoute,
})

function CronMonitorDetailRoute() {
  const { monitorId } = Route.useParams()
  const { projectId } = Route.useSearch()
  return <CronMonitorDetailRouteView monitorId={monitorId} projectId={projectId} />
}
