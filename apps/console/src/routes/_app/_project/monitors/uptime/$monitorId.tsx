import { useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import type { ProjectId, UptimeMonitorId } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { MonitorDetailScreen, MonitorNotFound } from "#/domains/monitors/MonitorScreens.tsx"
import { monitorQueries } from "#/domains/monitors/queries.ts"
import { UptimeMonitorDetailView } from "#/domains/monitors/UptimeMonitorDetailView.tsx"
import { useProjects } from "#/domains/projects/queries.ts"
import { parseUptimeMonitorIdParam } from "#/shared/api/ids.ts"
import { AsyncBoundary } from "#/shared/query/QueryFeedback.tsx"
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

function UptimeMonitorNotFound() {
  const { t } = useTranslation("monitors")
  return (
    <MonitorNotFound
      pageTitle={t("uptime.page.title")}
      notFoundTitle={t("uptime.detail.notFound")}
    />
  )
}

function UptimeMonitorDetailContent({
  projectId,
  monitorId,
  canWrite,
}: {
  readonly projectId: ProjectId
  readonly monitorId: UptimeMonitorId
  readonly canWrite: boolean
}) {
  const query = useSuspenseQuery(monitorQueries.uptime(projectId, monitorId))
  return (
    <MonitorDetailScreen query={query} canWrite={canWrite}>
      <UptimeMonitorDetailView projectId={projectId} monitor={query.data} />
    </MonitorDetailScreen>
  )
}

function UptimeMonitorDetailRoute() {
  const { monitorId } = Route.useParams()
  const { projectId } = Route.useSearch()
  const project = useProjects(projectId).project
  if (project === undefined) return null

  return (
    <AsyncBoundary resetKey={monitorId}>
      <UptimeMonitorDetailContent
        key={monitorId}
        projectId={project.projectId}
        monitorId={monitorId}
        canWrite={project.canAdmin}
      />
    </AsyncBoundary>
  )
}
