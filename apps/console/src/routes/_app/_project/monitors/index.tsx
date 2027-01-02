import { createFileRoute } from "@tanstack/react-router"

import { MonitorListRouteView } from "#/domains/monitors/MonitorRouteViews.tsx"
import { monitorQueries } from "#/domains/monitors/queries.ts"
import { prefetch } from "#/shared/query/queries.ts"
import { pageHead } from "#/shared/router/route.ts"

export const Route = createFileRoute("/_app/_project/monitors/")({
  staticData: { section: "monitors" },
  loader: ({ context }) => {
    if (context.project === undefined) return
    prefetch(context.queryClient.query(monitorQueries.crons(context.project.projectId)))
  },
  head: pageHead("monitors:page.title"),
  component: CronMonitorsRoute,
})

function CronMonitorsRoute() {
  const { projectId } = Route.useSearch()
  return <MonitorListRouteView kind="cron" projectId={projectId} />
}
