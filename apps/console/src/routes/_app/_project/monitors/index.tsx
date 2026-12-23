import { useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import type { CronMonitor, ProjectId } from "@watchpost/contract"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { CronMonitorDialog } from "#/domains/monitors/CronMonitorDialog.tsx"
import { CronMonitorList } from "#/domains/monitors/CronMonitorList.tsx"
import {
  MonitorListScreen,
  submitMonitorDialog,
  type MonitorDialogState,
} from "#/domains/monitors/MonitorShared.tsx"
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
  const [dialog, setDialog] = useState<MonitorDialogState<CronMonitor>>({ kind: "idle" })
  const create = useCreateCronMonitor(projectId)
  const update = useUpdateCronMonitor(projectId)

  return (
    <MonitorListScreen
      title={t("page.title")}
      description={t("page.description")}
      createLabel={t("actions.create")}
      canWrite={canWrite}
      onCreate={() => {
        setDialog({ kind: "create" })
      }}
      dialog={
        dialog.kind !== "idle" && (
          <CronMonitorDialog
            existing={dialog.kind === "edit" ? dialog.monitor : undefined}
            onClose={() => {
              setDialog({ kind: "idle" })
            }}
            onSubmit={(payload) =>
              submitMonitorDialog({
                dialog,
                payload,
                editError: t("dialog.editTitle"),
                createError: t("dialog.createTitle"),
                onUpdate: update.mutateAsync,
                onCreate: create.mutateAsync,
                onDone: () => {
                  setDialog({ kind: "idle" })
                },
              })
            }
          />
        )
      }
    >
      <CronMonitorsContent
        projectId={projectId}
        canWrite={canWrite}
        onEdit={(monitor) => {
          setDialog({ kind: "edit", monitor })
        }}
      />
    </MonitorListScreen>
  )
}

function CronMonitorsRoute() {
  const { projectId } = Route.useSearch()
  const project = useProjects(projectId).project
  if (project === undefined) return null
  return <CronMonitorsScreen projectId={project.projectId} canWrite={project.canAdmin} />
}
