import { createFileRoute } from "@tanstack/react-router"

import {
  CronMonitorDetailRouteView,
  CronMonitorNotFound,
} from "#/domains/monitors/MonitorRouteViews.tsx"
import { monitorQueries } from "#/domains/monitors/queries.ts"
import { parseCronMonitorIdParam } from "#/shared/api/ids.ts"
import { pageHead, queryOrNotFound } from "#/shared/router/route.ts"

export const Route = createFileRoute("/_app/_project/monitors/$monitorId")({
  params: { parse: ({ monitorId }) => parseCronMonitorIdParam(monitorId) },
  staticData: { section: "monitors" },
  loader: async ({ context, params }) => {
    if (context.project === undefined) return
    await queryOrNotFound(
      context.queryClient.query(monitorQueries.cron(context.project.projectId, params.monitorId)),
    )
  },
  head: pageHead("monitors:page.title"),
  notFoundComponent: CronMonitorNotFound,
  component: CronMonitorDetailRoute,
})

function CronMonitorDetailRoute() {
  const { monitorId } = Route.useParams()
  const { projectId } = Route.useSearch()
  return <CronMonitorDetailRouteView monitorId={monitorId} projectId={projectId} />
}
