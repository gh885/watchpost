import { useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import type { CronMonitorId, ProjectId } from "@watchpost/contract"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { CronMonitorDetailView } from "#/domains/monitors/CronMonitorDetailView.tsx"
import { CronMonitorDialog } from "#/domains/monitors/CronMonitorDialog.tsx"
import { cronStatusLabel } from "#/domains/monitors/labels.ts"
import {
  monitorQueries,
  useDeleteCronMonitor,
  useUpdateCronMonitor,
} from "#/domains/monitors/queries.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { parseCronMonitorId } from "#/shared/api/ids.ts"
import { mutationToast } from "#/shared/query/mutations.ts"
import { prefetch } from "#/shared/query/queries.ts"
import { AsyncBoundary } from "#/shared/query/QueryFeedback.tsx"
import { pageHead } from "#/shared/router/route.ts"
import { ConfirmDialog } from "#/shared/ui/ConfirmDialog.tsx"
import { Badge, Button, Empty, EmptyHeader, EmptyTitle } from "@/index.ts"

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
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)

  return (
    <>
      <PageHeader
        crumbs={[t("page.title")]}
        title={
          <span className="flex items-center gap-2">
            <span>{monitor.name}</span>
            <Badge variant={monitor.status === "disabled" ? "outline" : "secondary"}>
              {cronStatusLabel(t, monitor.status)}
            </Badge>
            {monitor.is_muted && <Badge variant="outline">{t("status.muted")}</Badge>}
          </span>
        }
        actions={
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant="outline"
              disabled={!canWrite || update.isPending}
              onClick={() => {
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
            >
              {monitor.status === "active" ? t("actions.disable") : t("actions.enable")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!canWrite}
              onClick={() => {
                setEditing(true)
              }}
            >
              {t("actions.edit")}
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={!canWrite || remove.isPending}
              onClick={() => {
                setDeleting(true)
              }}
            >
              {t("actions.delete")}
            </Button>
          </div>
        }
      />
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        <div>
          <Link
            to="/monitors"
            search={{ projectId }}
            className="text-xs text-muted-foreground hover:underline"
          >
            {t("actions.backToList")}
          </Link>
        </div>
        <CronMonitorDetailView projectId={projectId} monitor={monitor} canWrite={canWrite} />
      </div>

      {editing && (
        <CronMonitorDialog
          existing={monitor}
          onClose={() => {
            setEditing(false)
          }}
          onSubmit={async (payload) => {
            await update.mutateAsync(
              { monitorId: monitor.id, payload },
              mutationToast({ error: t("dialog.editTitle") }),
            )
            setEditing(false)
          }}
        />
      )}

      <ConfirmDialog
        open={deleting}
        onOpenChange={(open) => {
          if (!open) setDeleting(false)
        }}
        title={t("actions.deleteConfirmTitle")}
        description={t("actions.deleteConfirmDescription", { name: monitor.name })}
        confirmLabel={t("actions.delete")}
        destructive
        pending={remove.isPending}
        onConfirm={() => {
          remove.mutate(
            monitor.id,
            mutationToast({
              error: t("actions.delete"),
              onSuccess: () => {
                setDeleting(false)
                void navigate({ to: "/monitors", search: { projectId } })
              },
            }),
          )
        }}
      />
    </>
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
    return (
      <>
        <PageHeader title={t("page.title")} />
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{t("detail.notFound")}</EmptyTitle>
          </EmptyHeader>
        </Empty>
      </>
    )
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
