import { useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute, useNavigate } from "@tanstack/react-router"
import type { CronMonitorId, ProjectId } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { CronMonitorDetailView } from "#/domains/monitors/CronMonitorDetailView.tsx"
import { CronMonitorDialog } from "#/domains/monitors/CronMonitorDialog.tsx"
import { cronStatusLabel } from "#/domains/monitors/labels.ts"
import { MonitorDetailScreen, MonitorNotFound } from "#/domains/monitors/MonitorShared.tsx"
import {
  monitorQueries,
  useDeleteCronMonitor,
  useUpdateCronMonitor,
} from "#/domains/monitors/queries.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import { parseCronMonitorId } from "#/shared/api/ids.ts"
import { mutationToast } from "#/shared/query/mutations.ts"
import { prefetch } from "#/shared/query/queries.ts"
import { AsyncBoundary } from "#/shared/query/QueryFeedback.tsx"
import { pageHead } from "#/shared/router/route.ts"
import { Badge } from "@/components/ui/badge.tsx"

export const Route = createFileRoute("/_app/_project/monitors/$monitorId")({
  staticData: { section: "monitors" },
  loader: ({ context, params }) => {
    const parsedId = parseCronMonitorId(params.monitorId)
    if (context.project === undefined || parsedId === false) return
    prefetch(context.queryClient.query(monitorQueries.cron(context.project.projectId, parsedId)))
  },
  head: pageHead("monitors:page.title"),
  component: CronMonitorDetailRoute,
})

function CronMonitorDetailContent({
  projectId,
  monitorId,
  canWrite,
}: {
  readonly projectId: ProjectId
  readonly monitorId: CronMonitorId
  readonly canWrite: boolean
}) {
  const { t } = useTranslation("monitors")
  const navigate = useNavigate()
  const { data: monitor } = useSuspenseQuery(monitorQueries.cron(projectId, monitorId))
  const update = useUpdateCronMonitor(projectId)
  const remove = useDeleteCronMonitor(projectId)

  return (
    <MonitorDetailScreen
      crumb={t("page.title")}
      title={
        <span className="flex items-center gap-2">
          <span>{monitor.name}</span>
          <Badge variant={monitor.status === "disabled" ? "outline" : "secondary"}>
            {cronStatusLabel(t, monitor.status)}
          </Badge>
          {monitor.is_muted && <Badge variant="outline">{t("status.muted")}</Badge>}
        </span>
      }
      status={monitor.status}
      backTo="/monitors"
      backLabel={t("actions.backToList")}
      projectId={projectId}
      canWrite={canWrite}
      updatePending={update.isPending}
      removePending={remove.isPending}
      deleteConfirmTitle={t("actions.deleteConfirmTitle")}
      deleteConfirmDescription={t("actions.deleteConfirmDescription", { name: monitor.name })}
      onToggleStatus={() => {
        update.mutate(
          {
            monitorId: monitor.id,
            payload: {
              name: monitor.name,
              slug: monitor.slug,
              status: monitor.status === "active" ? "disabled" : "active",
              is_muted: monitor.is_muted,
              config: monitor.config,
              alert_actions: monitor.alert_actions,
            },
          },
          mutationToast({ error: t("dialog.editTitle") }),
        )
      }}
      onDelete={(close) => {
        remove.mutate(
          monitor.id,
          mutationToast({
            error: t("actions.delete"),
            onSuccess: () => {
              close()
              void navigate({ to: "/monitors", search: { projectId } })
            },
          }),
        )
      }}
      renderEditDialog={(close) => (
        <CronMonitorDialog
          existing={monitor}
          onClose={close}
          onSubmit={async (payload) => {
            await update.mutateAsync(
              { monitorId: monitor.id, payload },
              mutationToast({ error: t("dialog.editTitle") }),
            )
            close()
          }}
        />
      )}
    >
      <CronMonitorDetailView projectId={projectId} monitor={monitor} canWrite={canWrite} />
    </MonitorDetailScreen>
  )
}

function CronMonitorDetailRoute() {
  const { monitorId } = Route.useParams()
  const { projectId } = Route.useSearch()
  const { t } = useTranslation("monitors")
  const project = useProjects(projectId).project
  const parsedId = parseCronMonitorId(monitorId)

  if (project === undefined) return null
  if (parsedId === false) {
    return <MonitorNotFound pageTitle={t("page.title")} notFoundTitle={t("detail.notFound")} />
  }

  return (
    <AsyncBoundary>
      <CronMonitorDetailContent
        projectId={project.projectId}
        monitorId={parsedId}
        canWrite={project.canAdmin}
      />
    </AsyncBoundary>
  )
}
