import { useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import type { ProjectId } from "@watchpost/contract"

import { MonitorListScreen } from "#/domains/monitors/MonitorScreens.tsx"
import { monitorQueries } from "#/domains/monitors/queries.ts"
import { useProjects } from "#/domains/projects/queries.ts"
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

function CronMonitors({
  projectId,
  canWrite,
}: {
  readonly projectId: ProjectId
  readonly canWrite: boolean
}) {
  const query = useQuery(monitorQueries.crons(projectId))
  return <MonitorListScreen kind="cron" projectId={projectId} canWrite={canWrite} query={query} />
}

function CronMonitorsRoute() {
  const { projectId } = Route.useSearch()
  const project = useProjects(projectId).project
  if (project === undefined) return null
  return (
    <CronMonitors
      key={project.projectId}
      projectId={project.projectId}
      canWrite={project.canAdmin}
    />
  )
}
