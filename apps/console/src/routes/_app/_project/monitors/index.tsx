import { useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import type { CronMonitor, ProjectId } from "@watchpost/contract"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { CronMonitorDialog } from "#/domains/monitors/CronMonitorDialog.tsx"
import { CronMonitorList } from "#/domains/monitors/CronMonitorList.tsx"
import {
  monitorQueries,
  useCreateCronMonitor,
  useDeleteCronMonitor,
  useUpdateCronMonitor,
} from "#/domains/monitors/queries.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { mutationToast } from "#/shared/query/mutations.ts"
import { prefetch } from "#/shared/query/queries.ts"
import { AsyncBoundary } from "#/shared/query/QueryFeedback.tsx"
import { pageHead } from "#/shared/router/route.ts"
import { Button } from "@/index.ts"

export const Route = createFileRoute("/_app/_project/monitors/")({
  staticData: { section: "monitors" },
  loader: ({ context }) => {
    if (context.project === undefined) return
    prefetch(context.queryClient.query(monitorQueries.crons(context.project.projectId)))
  },
  head: pageHead("monitors:page.title"),
  component: CronMonitorsRoute,
})

type DialogState =
  | { readonly kind: "idle" }
  | { readonly kind: "create" }
  | { readonly kind: "edit"; readonly monitor: CronMonitor }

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
  const [dialog, setDialog] = useState<DialogState>({ kind: "idle" })
  const create = useCreateCronMonitor(projectId)
  const update = useUpdateCronMonitor(projectId)

  return (
    <>
      <PageHeader
        title={t("page.title")}
        actions={
          <Button
            size="sm"
            disabled={!canWrite}
            onClick={() => {
              setDialog({ kind: "create" })
            }}
          >
            {t("actions.create")}
          </Button>
        }
      />
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        <p className="text-sm text-muted-foreground">{t("page.description")}</p>
        <AsyncBoundary>
          <CronMonitorsContent
            projectId={projectId}
            canWrite={canWrite}
            onEdit={(monitor) => {
              setDialog({ kind: "edit", monitor })
            }}
          />
        </AsyncBoundary>
      </div>
      {dialog.kind !== "idle" && (
        <CronMonitorDialog
          existing={dialog.kind === "edit" ? dialog.monitor : undefined}
          onClose={() => {
            setDialog({ kind: "idle" })
          }}
          onSubmit={async (payload) => {
            if (dialog.kind === "edit") {
              await update.mutateAsync(
                { monitorId: dialog.monitor.id, payload },
                mutationToast({ error: t("dialog.editTitle") }),
              )
            } else {
              await create.mutateAsync(payload, mutationToast({ error: t("dialog.createTitle") }))
            }
            setDialog({ kind: "idle" })
          }}
        />
      )}
    </>
  )
}

function CronMonitorsRoute() {
  const { projectId } = Route.useSearch()
  const project = useProjects(projectId).project
  if (project === undefined) return null
  return <CronMonitorsScreen projectId={project.projectId} canWrite={project.canAdmin} />
}
