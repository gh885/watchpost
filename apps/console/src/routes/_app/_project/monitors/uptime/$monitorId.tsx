import { useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute, useNavigate } from "@tanstack/react-router"
import type { ProjectId, UptimeMonitorId } from "@watchpost/contract"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

import { cronStatusLabel, uptimeHealthStatusLabel } from "#/domains/monitors/labels.ts"
import { MonitorDetailScreen, MonitorNotFound } from "#/domains/monitors/MonitorShared.tsx"
import {
  monitorQueries,
  useDeleteUptimeMonitor,
  useUpdateUptimeMonitor,
} from "#/domains/monitors/queries.ts"
import { UptimeMonitorDetailView } from "#/domains/monitors/UptimeMonitorDetailView.tsx"
import { UptimeMonitorDialog } from "#/domains/monitors/UptimeMonitorDialog.tsx"
import { useProjects } from "#/domains/projects/queries.ts"
import { parseUptimeMonitorId } from "#/shared/api/ids.ts"
import { mutationToast } from "#/shared/query/mutations.ts"
import { prefetch } from "#/shared/query/queries.ts"
import { AsyncBoundary } from "#/shared/query/QueryFeedback.tsx"
import { pageHead } from "#/shared/router/route.ts"
import { Badge } from "@/components/ui/badge.tsx"

export const Route = createFileRoute("/_app/_project/monitors/uptime/$monitorId")({
  staticData: { section: "monitors" },
  loader: ({ context, params }) => {
    const parsedId = parseUptimeMonitorId(params.monitorId)
    if (context.project === undefined || parsedId === false) return
    prefetch(context.queryClient.query(monitorQueries.uptime(context.project.projectId, parsedId)))
  },
  head: pageHead("monitors:uptime.page.title"),
  component: UptimeMonitorDetailRoute,
})

function UptimeMonitorDetailContent({
  projectId,
  monitorId,
  canWrite,
}: {
  readonly projectId: ProjectId
  readonly monitorId: UptimeMonitorId
  readonly canWrite: boolean
}) {
  const { t } = useTranslation("monitors")
  const navigate = useNavigate()
  const { data: monitor } = useSuspenseQuery(monitorQueries.uptime(projectId, monitorId))
  const update = useUpdateUptimeMonitor(projectId)
  const remove = useDeleteUptimeMonitor(projectId)

  return (
    <MonitorDetailScreen
      crumb={t("uptime.page.title")}
      title={
        <span className="flex items-center gap-2">
          <span>{monitor.name}</span>
          <Badge
            variant={
              monitor.uptime_status === "failed"
                ? "destructive"
                : monitor.uptime_status === "ok"
                  ? "secondary"
                  : "outline"
            }
          >
            {uptimeHealthStatusLabel(t, monitor.uptime_status)}
          </Badge>
          {monitor.status === "disabled" && (
            <Badge variant="outline">{cronStatusLabel(t, monitor.status)}</Badge>
          )}
          {monitor.is_muted && <Badge variant="outline">{t("status.muted")}</Badge>}
        </span>
      }
      status={monitor.status}
      backTo="/monitors/uptime"
      backLabel={t("uptime.actions.backToList")}
      projectId={projectId}
      canWrite={canWrite}
      updatePending={update.isPending}
      removePending={remove.isPending}
      deleteConfirmTitle={t("uptime.actions.deleteConfirmTitle")}
      deleteConfirmDescription={t("uptime.actions.deleteConfirmDescription", {
        name: monitor.name,
      })}
      onToggleStatus={() => {
        update.mutate(
          {
            monitorId: monitor.id,
            payload: {
              name: monitor.name,
              url: monitor.url,
              method: monitor.method,
              headers: monitor.headers,
              body: Option.getOrNull(monitor.body),
              interval_seconds: monitor.interval_seconds,
              timeout_ms: monitor.timeout_ms,
              expected_status: Option.getOrNull(monitor.expected_status),
              body_contains: Option.getOrNull(monitor.body_contains),
              follow_redirects: monitor.follow_redirects,
              environment: monitor.environment,
              status: monitor.status === "active" ? "disabled" : "active",
              is_muted: monitor.is_muted,
              downtime_threshold: monitor.downtime_threshold,
              recovery_threshold: monitor.recovery_threshold,
              alert_actions: monitor.alert_actions,
            },
          },
          mutationToast({ error: t("uptime.dialog.editTitle") }),
        )
      }}
      onDelete={(close) => {
        remove.mutate(
          monitor.id,
          mutationToast({
            error: t("actions.delete"),
            onSuccess: () => {
              close()
              void navigate({ to: "/monitors/uptime", search: { projectId } })
            },
          }),
        )
      }}
      renderEditDialog={(close) => (
        <UptimeMonitorDialog
          existing={monitor}
          onClose={close}
          onSubmit={async (payload) => {
            await update.mutateAsync(
              { monitorId: monitor.id, payload },
              mutationToast({ error: t("uptime.dialog.editTitle") }),
            )
            close()
          }}
        />
      )}
    >
      <UptimeMonitorDetailView projectId={projectId} monitor={monitor} />
    </MonitorDetailScreen>
  )
}

function UptimeMonitorDetailRoute() {
  const { monitorId } = Route.useParams()
  const { projectId } = Route.useSearch()
  const { t } = useTranslation("monitors")
  const project = useProjects(projectId).project
  const parsedId = parseUptimeMonitorId(monitorId)

  if (project === undefined) return null
  if (parsedId === false) {
    return (
      <MonitorNotFound
        pageTitle={t("uptime.page.title")}
        notFoundTitle={t("uptime.detail.notFound")}
      />
    )
  }

  return (
    <AsyncBoundary>
      <UptimeMonitorDetailContent
        projectId={project.projectId}
        monitorId={parsedId}
        canWrite={project.canAdmin}
      />
    </AsyncBoundary>
  )
}
