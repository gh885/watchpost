import { useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import type { ProjectId } from "@watchpost/contract"

import { MonitorListScreen } from "#/domains/monitors/MonitorScreens.tsx"
import { monitorQueries } from "#/domains/monitors/queries.ts"
import { useProjects } from "#/domains/projects/queries.ts"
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

function UptimeMonitors({
  projectId,
  canWrite,
}: {
  readonly projectId: ProjectId
  readonly canWrite: boolean
}) {
  const query = useQuery(monitorQueries.uptimes(projectId))
  return <MonitorListScreen kind="uptime" projectId={projectId} canWrite={canWrite} query={query} />
}

function UptimeMonitorsRoute() {
  const { projectId } = Route.useSearch()
  const project = useProjects(projectId).project
  if (project === undefined) return null
  return (
    <UptimeMonitors
      key={project.projectId}
      projectId={project.projectId}
      canWrite={project.canAdmin}
    />
  )
}
