import { Link } from "@tanstack/react-router"
import type { MonitorStatus, ProjectId } from "@watchpost/contract"
import { useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { mutationToast } from "#/shared/query/mutations.ts"
import { AsyncBoundary } from "#/shared/query/QueryFeedback.tsx"
import { ConfirmDialog } from "#/shared/ui/ConfirmDialog.tsx"
import { PageHeader } from "#/shared/ui/PageHeader.tsx"
import { Button } from "@/components/ui/button.tsx"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"

export type MonitorDialogState<T> =
  | { readonly kind: "idle" }
  | { readonly kind: "create" }
  | { readonly kind: "edit"; readonly monitor: T }

export function MonitorListScreen<T extends { readonly id: Id }, Id, P>({
  title,
  description,
  createLabel,
  editError,
  createError,
  canWrite,
  onCreate,
  onUpdate,
  renderList,
  renderDialog,
}: {
  readonly title: string
  readonly description: string
  readonly createLabel: string
  readonly editError: string
  readonly createError: string
  readonly canWrite: boolean
  readonly onCreate: (payload: P, callbacks: ReturnType<typeof mutationToast>) => Promise<unknown>
  readonly onUpdate: (
    input: { readonly monitorId: Id; readonly payload: P },
    callbacks: ReturnType<typeof mutationToast>,
  ) => Promise<unknown>
  readonly renderList: (onEdit: (monitor: T) => void) => ReactNode
  readonly renderDialog: (options: {
    readonly existing: T | undefined
    readonly onClose: () => void
    readonly onSubmit: (payload: P) => Promise<void>
  }) => ReactNode
}) {
  const [dialog, setDialog] = useState<MonitorDialogState<T>>({ kind: "idle" })
  const close = () => {
    setDialog({ kind: "idle" })
  }

  return (
    <>
      <PageHeader
        title={title}
        actions={
          <Button
            size="sm"
            disabled={!canWrite}
            onClick={() => {
              setDialog({ kind: "create" })
            }}
          >
            {createLabel}
          </Button>
        }
      />
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        <p className="text-sm text-muted-foreground">{description}</p>
        <AsyncBoundary>
          {renderList((monitor) => {
            setDialog({ kind: "edit", monitor })
          })}
        </AsyncBoundary>
      </div>
      {dialog.kind !== "idle" &&
        renderDialog({
          existing: dialog.kind === "edit" ? dialog.monitor : undefined,
          onClose: close,
          onSubmit: async (payload) => {
            if (dialog.kind === "edit") {
              await onUpdate(
                { monitorId: dialog.monitor.id, payload },
                mutationToast({ error: editError }),
              )
            } else {
              await onCreate(payload, mutationToast({ error: createError }))
            }
            close()
          },
        })}
    </>
  )
}

export function MonitorDetailScreen({
  crumb,
  title,
  status,
  backTo,
  backLabel,
  projectId,
  canWrite,
  updatePending,
  removePending,
  deleteConfirmTitle,
  deleteConfirmDescription,
  onToggleStatus,
  onDelete,
  renderEditDialog,
  children,
}: {
  readonly crumb: string
  readonly title: ReactNode
  readonly status: MonitorStatus
  readonly backTo: "/monitors" | "/monitors/uptime"
  readonly backLabel: string
  readonly projectId: ProjectId
  readonly canWrite: boolean
  readonly updatePending: boolean
  readonly removePending: boolean
  readonly deleteConfirmTitle: string
  readonly deleteConfirmDescription: string
  readonly onToggleStatus: () => void
  readonly onDelete: (close: () => void) => void
  readonly renderEditDialog: (close: () => void) => ReactNode
  readonly children: ReactNode
}) {
  const { t } = useTranslation("monitors")
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)

  return (
    <>
      <PageHeader
        crumbs={[crumb]}
        title={title}
        actions={
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant="outline"
              disabled={!canWrite || updatePending}
              onClick={onToggleStatus}
            >
              {status === "active" ? t("actions.disable") : t("actions.enable")}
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
              disabled={!canWrite || removePending}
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
            to={backTo}
            search={{ projectId }}
            className="text-xs text-muted-foreground hover:underline"
          >
            {backLabel}
          </Link>
        </div>
        {children}
      </div>

      {editing &&
        renderEditDialog(() => {
          setEditing(false)
        })}

      <ConfirmDialog
        open={deleting}
        onOpenChange={(open) => {
          if (!open) setDeleting(false)
        }}
        title={deleteConfirmTitle}
        description={deleteConfirmDescription}
        confirmLabel={t("actions.delete")}
        destructive
        pending={removePending}
        onConfirm={() => {
          onDelete(() => {
            setDeleting(false)
          })
        }}
      />
    </>
  )
}

export const parseMonitorId = <Id,>(
  parse: (value: string) => Id | false,
  monitorId: string,
): { monitorId: Id } | false => {
  const parsed = parse(monitorId)
  return parsed === false ? false : { monitorId: parsed }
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
