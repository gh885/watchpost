import { useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import type { ProjectId, UptimeMonitor } from "@watchpost/contract"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import {
  MonitorListScreen,
  submitMonitorDialog,
  type MonitorDialogState,
} from "#/domains/monitors/MonitorShared.tsx"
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
  const [dialog, setDialog] = useState<MonitorDialogState<UptimeMonitor>>({ kind: "idle" })
  const create = useCreateUptimeMonitor(projectId)
  const update = useUpdateUptimeMonitor(projectId)

  return (
    <MonitorListScreen
      title={t("uptime.page.title")}
      description={t("uptime.page.description")}
      createLabel={t("uptime.actions.create")}
      canWrite={canWrite}
      onCreate={() => {
        setDialog({ kind: "create" })
      }}
      dialog={
        dialog.kind !== "idle" && (
          <UptimeMonitorDialog
            existing={dialog.kind === "edit" ? dialog.monitor : undefined}
            onClose={() => {
              setDialog({ kind: "idle" })
            }}
            onSubmit={(payload) =>
              submitMonitorDialog({
                dialog,
                payload,
                editError: t("uptime.dialog.editTitle"),
                createError: t("uptime.dialog.createTitle"),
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
      <UptimeMonitorsContent
        projectId={projectId}
        canWrite={canWrite}
        onEdit={(monitor) => {
          setDialog({ kind: "edit", monitor })
        }}
      />
    </MonitorListScreen>
  )
}

function UptimeMonitorsRoute() {
  const { projectId } = Route.useSearch()
  const project = useProjects(projectId).project
  if (project === undefined) return null
  return <UptimeMonitorsScreen projectId={project.projectId} canWrite={project.canAdmin} />
}
