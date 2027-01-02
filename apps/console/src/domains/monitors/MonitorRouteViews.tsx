import { useQuery, useSuspenseQuery } from "@tanstack/react-query"
import type { CronMonitorId, ProjectId, UptimeMonitorId } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { useProjects } from "#/domains/projects/queries.ts"
import { AsyncBoundary } from "#/shared/query/QueryFeedback.tsx"

import { CronMonitorDetailView } from "./CronMonitorDetailView.tsx"
import { MonitorDetailScreen, MonitorListScreen, MonitorNotFound } from "./MonitorScreens.tsx"
import { monitorQueries } from "./queries.ts"
import { UptimeMonitorDetailView } from "./UptimeMonitorDetailView.tsx"

function useProjectScope(projectId?: ProjectId) {
  return useProjects(projectId).project
}

type ProjectScope = { readonly projectId: ProjectId; readonly canWrite: boolean }

export function MonitorListRouteView({
  kind,
  projectId,
}: {
  readonly kind: "cron" | "uptime"
  readonly projectId: ProjectId | undefined
}) {
  const project = useProjectScope(projectId)
  if (project === undefined) return null
  const scope: ProjectScope = { projectId: project.projectId, canWrite: project.canAdmin }
  return kind === "cron" ? (
    <CronMonitorListContent key={scope.projectId} {...scope} />
  ) : (
    <UptimeMonitorListContent key={scope.projectId} {...scope} />
  )
}

function CronMonitorListContent({ projectId, canWrite }: ProjectScope) {
  const query = useQuery(monitorQueries.crons(projectId))
  return <MonitorListScreen kind="cron" projectId={projectId} canWrite={canWrite} query={query} />
}

function UptimeMonitorListContent({ projectId, canWrite }: ProjectScope) {
  const query = useQuery(monitorQueries.uptimes(projectId))
  return <MonitorListScreen kind="uptime" projectId={projectId} canWrite={canWrite} query={query} />
}

export function CronMonitorDetailRouteView({
  projectId,
  monitorId,
}: {
  readonly projectId: ProjectId | undefined
  readonly monitorId: CronMonitorId
}) {
  const project = useProjectScope(projectId)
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

function CronMonitorDetailContent({
  projectId,
  monitorId,
  canWrite,
}: ProjectScope & { readonly monitorId: CronMonitorId }) {
  const query = useSuspenseQuery(monitorQueries.cron(projectId, monitorId))
  return (
    <MonitorDetailScreen query={query} canWrite={canWrite}>
      <CronMonitorDetailView projectId={projectId} monitor={query.data} canWrite={canWrite} />
    </MonitorDetailScreen>
  )
}

export function UptimeMonitorDetailRouteView({
  projectId,
  monitorId,
}: {
  readonly projectId: ProjectId | undefined
  readonly monitorId: UptimeMonitorId
}) {
  const project = useProjectScope(projectId)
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

function UptimeMonitorDetailContent({
  projectId,
  monitorId,
  canWrite,
}: ProjectScope & { readonly monitorId: UptimeMonitorId }) {
  const query = useSuspenseQuery(monitorQueries.uptime(projectId, monitorId))
  return (
    <MonitorDetailScreen query={query} canWrite={canWrite}>
      <UptimeMonitorDetailView projectId={projectId} monitor={query.data} />
    </MonitorDetailScreen>
  )
}

export function CronMonitorNotFound() {
  const { t } = useTranslation("monitors")
  return <MonitorNotFound pageTitle={t("page.title")} notFoundTitle={t("detail.notFound")} />
}

export function UptimeMonitorNotFound() {
  const { t } = useTranslation("monitors")
  return (
    <MonitorNotFound
      pageTitle={t("uptime.page.title")}
      notFoundTitle={t("uptime.detail.notFound")}
    />
  )
}
