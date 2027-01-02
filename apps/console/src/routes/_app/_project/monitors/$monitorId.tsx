import { useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import type { CronMonitorId, ProjectId } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { CronMonitorDetailView } from "#/domains/monitors/CronMonitorDetailView.tsx"
import { MonitorDetailScreen, MonitorNotFound } from "#/domains/monitors/MonitorScreens.tsx"
import { monitorQueries } from "#/domains/monitors/queries.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import { parseCronMonitorIdParam } from "#/shared/api/ids.ts"
import { AsyncBoundary } from "#/shared/query/QueryFeedback.tsx"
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

function CronMonitorNotFound() {
  const { t } = useTranslation("monitors")
  return <MonitorNotFound pageTitle={t("page.title")} notFoundTitle={t("detail.notFound")} />
}

function CronMonitorDetailContent({
  projectId,
  monitorId,
  canWrite,
}: {
  readonly projectId: ProjectId
  readonly monitorId: CronMonitorId
  readonly canWrite: boolean
}) {
  const query = useSuspenseQuery(monitorQueries.cron(projectId, monitorId))
  return (
    <MonitorDetailScreen query={query} canWrite={canWrite}>
      <CronMonitorDetailView projectId={projectId} monitor={query.data} canWrite={canWrite} />
    </MonitorDetailScreen>
  )
}

function CronMonitorDetailRoute() {
  const { monitorId } = Route.useParams()
  const { projectId } = Route.useSearch()
  const project = useProjects(projectId).project
  if (project === undefined) return null

  return (
    <AsyncBoundary resetKey={monitorId}>
      <CronMonitorDetailContent
        key={monitorId}
        projectId={project.projectId}
        monitorId={monitorId}
        canWrite={project.canAdmin}
      />
    </AsyncBoundary>
  )
}
