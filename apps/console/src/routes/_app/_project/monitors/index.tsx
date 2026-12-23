import { useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import type {
  CronMonitor,
  CronMonitorId,
  ProjectId,
  UpdateCronMonitorInput,
} from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { CronMonitorDialog } from "#/domains/monitors/CronMonitorDialog.tsx"
import { CronMonitorList } from "#/domains/monitors/CronMonitorList.tsx"
import { MonitorListScreen } from "#/domains/monitors/MonitorScreens.tsx"
import {
  monitorQueries,
  useCreateCronMonitor,
  useDeleteCronMonitor,
  useUpdateCronMonitor,
} from "#/domains/monitors/queries.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import { mutationToast } from "#/shared/query/mutations.ts"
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

function CronMonitorsContent({
  projectId,
  canWrite,
  onEdit,
}: {
  readonly projectId: ProjectId
  readonly canWrite: boolean
  readonly onEdit: (monitor: CronMonitor) => void
}) {
  const { t } = useTranslation("monitors")
  const monitors = useSuspenseQuery(monitorQueries.crons(projectId))
  const remove = useDeleteCronMonitor(projectId)

  return (
    <CronMonitorList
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

function CronMonitorsScreen({
  projectId,
  canWrite,
}: {
  readonly projectId: ProjectId
  readonly canWrite: boolean
}) {
  const { t } = useTranslation("monitors")
  const create = useCreateCronMonitor(projectId)
  const update = useUpdateCronMonitor(projectId)

  return (
    <MonitorListScreen<CronMonitor, CronMonitorId, UpdateCronMonitorInput>
      title={t("page.title")}
      description={t("page.description")}
      createLabel={t("actions.create")}
      editError={t("dialog.editTitle")}
      createError={t("dialog.createTitle")}
      canWrite={canWrite}
      onCreate={create.mutateAsync}
      onUpdate={update.mutateAsync}
      renderList={(onEdit) => (
        <CronMonitorsContent projectId={projectId} canWrite={canWrite} onEdit={onEdit} />
      )}
      renderDialog={({ existing, onClose, onSubmit }) => (
        <CronMonitorDialog existing={existing} onClose={onClose} onSubmit={onSubmit} />
      )}
    />
  )
}

function CronMonitorsRoute() {
  const { projectId } = Route.useSearch()
  const project = useProjects(projectId).project
  if (project === undefined) return null
  return <CronMonitorsScreen projectId={project.projectId} canWrite={project.canAdmin} />
}
