import type { UseQueryResult, UseSuspenseQueryResult } from "@tanstack/react-query"
import { Link, useNavigate } from "@tanstack/react-router"
import {
  UpdateCronMonitorInputSchema,
  UpdateUptimeMonitorInputSchema,
  type CronMonitor,
  type ProjectId,
  type UptimeMonitor,
} from "@watchpost/contract"
import { Struct } from "effect"
import { useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { mutationToast } from "#/shared/query/mutations.ts"
import { QueryFallback, RefetchErrorBanner } from "#/shared/query/QueryFeedback.tsx"
import { ConfirmDialog } from "@/components/confirm-dialog.tsx"
import { PageHeader } from "@/components/page-header.tsx"
import { SearchInput } from "@/components/search-input.tsx"
import { Badge } from "@/components/ui/badge.tsx"
import { Button } from "@/components/ui/button.tsx"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"

import { CronMonitorDialog } from "./CronMonitorDialog.tsx"
import { CronMonitorList } from "./CronMonitorList.tsx"
import { cronStatusLabel, uptimeHealthStatusLabel } from "./labels.ts"
import { monitorHealthVariant } from "./MonitorTables.tsx"
import { useDeleteMonitor, useSaveMonitor } from "./queries.ts"
import { UptimeMonitorDialog } from "./UptimeMonitorDialog.tsx"
import { UptimeMonitorList } from "./UptimeMonitorList.tsx"

export type Monitor = CronMonitor | UptimeMonitor

type MonitorDialogState =
  | { readonly kind: "cron"; readonly existing?: CronMonitor }
  | { readonly kind: "uptime"; readonly existing?: UptimeMonitor }
  | { readonly kind: "delete"; readonly monitor: Monitor }

const editDialog = (monitor: Monitor): MonitorDialogState =>
  "slug" in monitor ? { kind: "cron", existing: monitor } : { kind: "uptime", existing: monitor }

function MonitorDialog({
  projectId,
  dialog,
  onClose,
  onDeleted,
}: {
  readonly projectId: ProjectId
  readonly dialog: MonitorDialogState
  readonly onClose: () => void
  readonly onDeleted?: () => void
}) {
  const { t } = useTranslation("monitors")
  const save = useSaveMonitor(projectId)
  const remove = useDeleteMonitor(projectId)
  if (dialog.kind === "delete") {
    const { monitor } = dialog
    const cron = "slug" in monitor
    const name = monitor.name
    return (
      <ConfirmDialog
        open
        onOpenChange={(open) => {
          if (!open) onClose()
        }}
        title={cron ? t("actions.deleteConfirmTitle") : t("uptime.actions.deleteConfirmTitle")}
        description={
          cron
            ? t("actions.deleteConfirmDescription", { name })
            : t("uptime.actions.deleteConfirmDescription", { name })
        }
        confirmLabel={t("actions.delete")}
        destructive
        pending={remove.isPending}
        onConfirm={() => {
          remove.mutate(
            monitor,
            mutationToast({
              error: t("actions.delete"),
              onSuccess: () => {
                onClose()
                onDeleted?.()
              },
            }),
          )
        }}
      />
    )
  }
  if (dialog.kind === "cron") {
    const monitorId = dialog.existing?.id
    return (
      <CronMonitorDialog
        existing={dialog.existing}
        onClose={onClose}
        onSubmit={async (payload) => {
          await save.mutateAsync(
            { kind: "cron", monitorId, payload },
            mutationToast({
              error: monitorId === undefined ? t("dialog.createTitle") : t("dialog.editTitle"),
              onSuccess: onClose,
            }),
          )
        }}
      />
    )
  }
  const monitorId = dialog.existing?.id
  return (
    <UptimeMonitorDialog
      existing={dialog.existing}
      onClose={onClose}
      onSubmit={async (payload) => {
        await save.mutateAsync(
          { kind: "uptime", monitorId, payload },
          mutationToast({
            error:
              monitorId === undefined
                ? t("uptime.dialog.createTitle")
                : t("uptime.dialog.editTitle"),
            onSuccess: onClose,
          }),
        )
      }}
    />
  )
}

export type MonitorListSource =
  | { readonly kind: "cron"; readonly query: UseQueryResult<readonly CronMonitor[], unknown> }
  | { readonly kind: "uptime"; readonly query: UseQueryResult<readonly UptimeMonitor[], unknown> }

export function MonitorListScreen({
  kind,
  query,
  projectId,
  canWrite,
}: MonitorListSource & {
  readonly projectId: ProjectId
  readonly canWrite: boolean
}) {
  const { t } = useTranslation("monitors")
  const [search, setSearch] = useState("")
  const [dialog, setDialog] = useState<MonitorDialogState>()
  const cron = kind === "cron"
  const text = search.trim().toLowerCase()
  const matches = (item: Monitor) =>
    item.name.toLowerCase().includes(text) ||
    ("slug" in item ? item.slug : item.url).toLowerCase().includes(text)
  const onEdit = (monitor: Monitor) => {
    setDialog(editDialog(monitor))
  }
  const onDelete = (monitor: Monitor) => {
    setDialog({ kind: "delete", monitor })
  }
  let content
  if (query.data === undefined) {
    content = <QueryFallback query={query} />
  } else if (query.data.length === 0) {
    content = (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>{cron ? t("empty.title") : t("uptime.empty.title")}</EmptyTitle>
          <EmptyDescription>
            {cron ? t("empty.description") : t("uptime.empty.description")}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  } else {
    const actions = { canWrite, onEdit, onDelete }
    let rows
    if (kind === "cron") {
      const items = query.data.filter(matches)
      if (items.length > 0) rows = <CronMonitorList monitors={items} {...actions} />
    } else {
      const items = query.data.filter(matches)
      if (items.length > 0) rows = <UptimeMonitorList monitors={items} {...actions} />
    }
    content = (
      <div className="flex flex-col gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder={cron ? t("filter.searchPlaceholder") : t("uptime.filter.searchPlaceholder")}
          className="max-w-xs"
        />
        {rows === undefined ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{cron ? t("empty.filtered") : t("uptime.empty.filtered")}</EmptyTitle>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="overflow-x-auto rounded-md border bg-card">{rows}</div>
        )}
      </div>
    )
  }
  return (
    <>
      <PageHeader
        title={cron ? t("page.title") : t("uptime.page.title")}
        actions={
          <Button
            size="sm"
            disabled={!canWrite}
            onClick={() => {
              setDialog({ kind })
            }}
          >
            {cron ? t("actions.create") : t("uptime.actions.create")}
          </Button>
        }
      />
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        <p className="text-sm text-muted-foreground">
          {cron ? t("page.description") : t("uptime.page.description")}
        </p>
        {query.isRefetchError && <RefetchErrorBanner onRetry={() => query.refetch()} />}
        {content}
      </div>
      {dialog !== undefined && (
        <MonitorDialog
          projectId={projectId}
          dialog={dialog}
          onClose={() => {
            setDialog(undefined)
          }}
        />
      )}
    </>
  )
}

export function MonitorDetailScreen({
  query,
  canWrite,
  children,
}: {
  readonly query: UseSuspenseQueryResult<Monitor, unknown>
  readonly canWrite: boolean
  readonly children: ReactNode
}) {
  const { t } = useTranslation("monitors")
  const navigate = useNavigate()
  const [dialog, setDialog] = useState<MonitorDialogState>()
  const monitor = query.data
  const projectId = monitor.project_id
  const save = useSaveMonitor(projectId)
  const cron = "slug" in monitor
  const backTo = cron ? "/monitors" : "/monitors/uptime"
  const toggleStatus = () => {
    const status = monitor.status === "active" ? "disabled" : "active"
    if (cron) {
      const fields = Struct.pick(monitor, Struct.keys(UpdateCronMonitorInputSchema.fields))
      save.mutate(
        { kind: "cron", monitorId: monitor.id, payload: { ...fields, status } },
        mutationToast({ error: t("dialog.editTitle") }),
      )
    } else {
      const fields = Struct.pick(monitor, Struct.keys(UpdateUptimeMonitorInputSchema.fields))
      save.mutate(
        { kind: "uptime", monitorId: monitor.id, payload: { ...fields, status } },
        mutationToast({ error: t("uptime.dialog.editTitle") }),
      )
    }
  }
  return (
    <>
      <PageHeader
        crumbs={[cron ? t("page.title") : t("uptime.page.title")]}
        title={
          <span className="flex items-center gap-2">
            <span>{monitor.name}</span>
            {!cron && (
              <Badge variant={monitorHealthVariant(monitor.uptime_status)}>
                {uptimeHealthStatusLabel(t, monitor.uptime_status)}
              </Badge>
            )}
            {(cron || monitor.status === "disabled") && (
              <Badge variant={monitor.status === "disabled" ? "outline" : "secondary"}>
                {cronStatusLabel(t, monitor.status)}
              </Badge>
            )}
            {monitor.is_muted && <Badge variant="outline">{t("status.muted")}</Badge>}
          </span>
        }
        actions={
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant="outline"
              disabled={!canWrite || save.isPending}
              onClick={toggleStatus}
            >
              {monitor.status === "active" ? t("actions.disable") : t("actions.enable")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!canWrite || save.isPending}
              onClick={() => {
                setDialog(editDialog(monitor))
              }}
            >
              {t("actions.edit")}
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={!canWrite || save.isPending}
              onClick={() => {
                setDialog({ kind: "delete", monitor })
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
            to={backTo}
            search={{ projectId }}
            className="text-xs text-muted-foreground hover:underline"
          >
            {cron ? t("actions.backToList") : t("uptime.actions.backToList")}
          </Link>
        </div>
        {query.isRefetchError && <RefetchErrorBanner onRetry={() => query.refetch()} />}
        {children}
      </div>
      {dialog !== undefined && (
        <MonitorDialog
          projectId={projectId}
          dialog={dialog}
          onClose={() => {
            setDialog(undefined)
          }}
          onDeleted={() => void navigate({ to: backTo, search: { projectId } })}
        />
      )}
    </>
  )
}

export function MonitorNotFound({
  pageTitle,
  notFoundTitle,
}: {
  readonly pageTitle: string
  readonly notFoundTitle: string
}) {
  return (
    <>
      <PageHeader title={pageTitle} />
      <Empty>
        <EmptyHeader>
          <EmptyTitle>{notFoundTitle}</EmptyTitle>
        </EmptyHeader>
      </Empty>
    </>
  )
}
