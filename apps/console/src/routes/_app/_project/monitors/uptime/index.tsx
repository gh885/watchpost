import { useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import type {
  ProjectId,
  UpdateUptimeMonitorInput,
  UptimeMonitor,
  UptimeMonitorId,
} from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { MonitorListScreen } from "#/domains/monitors/MonitorScreens.tsx"
import {
  monitorQueries,
  useCreateUptimeMonitor,
  useDeleteUptimeMonitor,
  useUpdateUptimeMonitor,
} from "#/domains/monitors/queries.ts"
import { UptimeMonitorDialog } from "#/domains/monitors/UptimeMonitorDialog.tsx"
import { UptimeMonitorList } from "#/domains/monitors/UptimeMonitorList.tsx"
import { useProjects } from "#/domains/projects/queries.ts"
import { mutationToast } from "#/shared/query/mutations.ts"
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

function UptimeMonitorsContent({
  projectId,
  canWrite,
  onEdit,
}: {
  readonly projectId: ProjectId
  readonly canWrite: boolean
  readonly onEdit: (monitor: UptimeMonitor) => void
}) {
  const { t } = useTranslation("monitors")
  const monitors = useSuspenseQuery(monitorQueries.uptimes(projectId))
  const remove = useDeleteUptimeMonitor(projectId)

  return (
    <UptimeMonitorList
      projectId={projectId}
      monitors={monitors.data}
      canWrite={canWrite}
      busy={remove.isPending}
      onEdit={onEdit}
      onDelete={(monitor) => {
        remove.mutate(monitor.id, mutationToast({ error: t("actions.delete") }))
      }}
    />
  )
}

function UptimeMonitorsScreen({
  projectId,
  canWrite,
}: {
  readonly projectId: ProjectId
  readonly canWrite: boolean
}) {
  const { t } = useTranslation("monitors")
  const create = useCreateUptimeMonitor(projectId)
  const update = useUpdateUptimeMonitor(projectId)

  return (
    <MonitorListScreen<UptimeMonitor, UptimeMonitorId, UpdateUptimeMonitorInput>
      title={t("uptime.page.title")}
      description={t("uptime.page.description")}
      createLabel={t("uptime.actions.create")}
      editError={t("uptime.dialog.editTitle")}
      createError={t("uptime.dialog.createTitle")}
      canWrite={canWrite}
      onCreate={create.mutateAsync}
      onUpdate={update.mutateAsync}
      renderList={(onEdit) => (
        <UptimeMonitorsContent projectId={projectId} canWrite={canWrite} onEdit={onEdit} />
      )}
      renderDialog={({ existing, onClose, onSubmit }) => (
        <UptimeMonitorDialog existing={existing} onClose={onClose} onSubmit={onSubmit} />
      )}
    />
  )
}

function UptimeMonitorsRoute() {
  const { projectId } = Route.useSearch()
  const project = useProjects(projectId).project
  if (project === undefined) return null
  return <UptimeMonitorsScreen projectId={project.projectId} canWrite={project.canAdmin} />
}
