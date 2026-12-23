import { IconDelete } from "@sentry/icons/delete"
import { Link } from "@tanstack/react-router"
import {
  MAX_MONITOR_NAME_LENGTH,
  type MonitorDeliveryRecord,
  type ProjectId,
} from "@watchpost/contract"
import { Option } from "effect"
import { useState, type ComponentProps, type ComponentType, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { formatRelativeTime, formatTime } from "#/shared/format.ts"
import { mutationToast } from "#/shared/query/mutations.ts"
import { AsyncBoundary, LoadMoreButton } from "#/shared/query/QueryFeedback.tsx"
import { ConfirmDialog } from "#/shared/ui/ConfirmDialog.tsx"
import { PageHeader } from "#/shared/ui/PageHeader.tsx"
import { AppForm, withFieldGroup } from "@/components/form/form.tsx"
import { Badge } from "@/components/ui/badge.tsx"
import { Button } from "@/components/ui/button.tsx"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog.tsx"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"
import { Input } from "@/components/ui/input.tsx"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table.tsx"

import { deliveryEventLabel, deliveryStateLabel, monitorErrorLabel } from "./labels.ts"
import {
  validateMonitorEmails,
  validateMonitorName,
  validateMonitorWebhook,
  type MonitorFieldError,
} from "./validation.ts"

export function MonitorDeliveriesTable({
  items,
}: {
  readonly items: readonly MonitorDeliveryRecord[]
}) {
  const { t, i18n } = useTranslation("monitors")

  if (items.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>{t("empty.deliveries")}</EmptyTitle>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <div className="overflow-x-auto rounded-md border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("table.event")}</TableHead>
            <TableHead>{t("table.status")}</TableHead>
            <TableHead>{t("table.target")}</TableHead>
            <TableHead>{t("table.attempts")}</TableHead>
            <TableHead>{t("table.time")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => (
            <TableRow key={item.id}>
              <TableCell>
                <Badge variant={item.event === "incident_resolved" ? "secondary" : "destructive"}>
                  {deliveryEventLabel(t, item.event)}
                </Badge>
              </TableCell>
              <TableCell>
                <Badge variant={item.state === "failed" ? "destructive" : "outline"}>
                  {deliveryStateLabel(t, item.state)}
                </Badge>
              </TableCell>
              <TableCell>
                <div className="flex flex-col gap-0.5">
                  <span className="font-mono text-xs">
                    {item.target.type === "webhook" ? item.target.url : item.target.to}
                  </span>
                  {Option.isSome(item.lastError) && (
                    <span className="text-xs text-destructive">{item.lastError.value}</span>
                  )}
                </div>
              </TableCell>
              <TableCell>
                <span className="text-xs text-muted-foreground">{item.attempts}</span>
              </TableCell>
              <TableCell>
                <span className="text-xs text-muted-foreground">
                  {formatTime(item.createdAt, i18n.language)}
                </span>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

export type MonitorIncidentRow = {
  readonly id: string
  readonly starting_timestamp: number
  readonly resolved_at: Option.Option<number>
  readonly last_successful_timestamp: Option.Option<number>
  readonly environment?: string
}

export function MonitorIncidentsTable({
  items,
  showEnvironment = false,
  hasNextPage,
  isFetchingNextPage,
  onLoadMore,
}: {
  readonly items: readonly MonitorIncidentRow[]
  readonly showEnvironment?: boolean
  readonly hasNextPage: boolean
  readonly isFetchingNextPage: boolean
  readonly onLoadMore: () => void
}) {
  const { t, i18n } = useTranslation("monitors")

  if (items.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>{t("empty.incidents")}</EmptyTitle>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-x-auto rounded-md border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("table.status")}</TableHead>
              {showEnvironment && <TableHead>{t("table.environment")}</TableHead>}
              <TableHead>{t("table.startedAt")}</TableHead>
              <TableHead>{t("table.resolvedAt")}</TableHead>
              <TableHead>{t("table.lastOk")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => {
              const isResolved = Option.isSome(item.resolved_at)
              return (
                <TableRow key={item.id}>
                  <TableCell>
                    <Badge variant={isResolved ? "secondary" : "destructive"}>
                      {isResolved ? t("status.resolved") : t("status.open")}
                    </Badge>
                  </TableCell>
                  {showEnvironment && (
                    <TableCell>
                      <span className="text-xs">{item.environment ?? "—"}</span>
                    </TableCell>
                  )}
                  <TableCell>
                    <span className="text-xs text-muted-foreground">
                      {formatTime(item.starting_timestamp, i18n.language)}
                    </span>
                  </TableCell>
                  <TableCell>
                    <span className="text-xs text-muted-foreground">
                      {Option.match(item.resolved_at, {
                        onNone: () => "—",
                        onSome: (ts) => formatTime(ts, i18n.language),
                      })}
                    </span>
                  </TableCell>
                  <TableCell>
                    <span className="text-xs text-muted-foreground">
                      {Option.match(item.last_successful_timestamp, {
                        onNone: () => "—",
                        onSome: (ts) => formatTime(ts, i18n.language),
                      })}
                    </span>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>
      <LoadMoreButton
        query={{ hasNextPage, isFetchingNextPage, fetchNextPage: onLoadMore }}
        label={t("actions.loadMore")}
      />
    </div>
  )
}

export function MonitorTimeCell({
  timestamp,
  mode,
}: {
  readonly timestamp: Option.Option<number>
  readonly mode: "relative" | "absolute"
}) {
  const { i18n } = useTranslation("monitors")
  return (
    <TableCell>
      <span className="text-xs text-muted-foreground">
        {Option.match(timestamp, {
          onNone: () => "—",
          onSome: (ts) =>
            mode === "relative"
              ? formatRelativeTime(ts, i18n.language)
              : formatTime(ts, i18n.language),
        })}
      </span>
    </TableCell>
  )
}

export function MonitorRowActionsCell({
  canWrite,
  busy,
  onEdit,
  onDelete,
}: {
  readonly canWrite: boolean
  readonly busy: boolean
  readonly onEdit: () => void
  readonly onDelete: () => void
}) {
  const { t } = useTranslation("monitors")
  return (
    <TableCell>
      <div className="flex items-center justify-end gap-1">
        <Button variant="outline" size="sm" disabled={!canWrite || busy} onClick={onEdit}>
          {t("actions.edit")}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("actions.delete")}
          disabled={!canWrite || busy}
          onClick={onDelete}
        >
          <IconDelete aria-hidden="true" />
        </Button>
      </div>
    </TableCell>
  )
}

export function MonitorListShell<T extends { readonly id: string; readonly name: string }>({
  items,
  matchesSearch,
  emptyTitle,
  emptyDescription,
  filteredEmptyTitle,
  searchPlaceholder,
  deleteConfirmTitle,
  deleteConfirmDescription,
  busy,
  onDelete,
  renderTable,
}: {
  readonly items: readonly T[]
  readonly matchesSearch: (item: T, query: string) => boolean
  readonly emptyTitle: string
  readonly emptyDescription: string
  readonly filteredEmptyTitle: string
  readonly searchPlaceholder: string
  readonly deleteConfirmTitle: string
  readonly deleteConfirmDescription: (name: string) => string
  readonly busy: boolean
  readonly onDelete: (item: T) => void
  readonly renderTable: (filtered: readonly T[], requestDelete: (item: T) => void) => ReactNode
}) {
  const { t } = useTranslation("monitors")
  const [search, setSearch] = useState("")
  const [pendingDelete, setPendingDelete] = useState<T | undefined>(undefined)

  const query = search.trim().toLowerCase()
  const filtered = query.length === 0 ? items : items.filter((item) => matchesSearch(item, query))

  if (items.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>{emptyTitle}</EmptyTitle>
          <EmptyDescription>{emptyDescription}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Input
          value={search}
          onChange={(event) => {
            setSearch(event.target.value)
          }}
          placeholder={searchPlaceholder}
          className="max-w-xs"
        />
      </div>

      {filtered.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{filteredEmptyTitle}</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="overflow-x-auto rounded-md border bg-card">
          {renderTable(filtered, setPendingDelete)}
        </div>
      )}

      <ConfirmDialog
        open={pendingDelete !== undefined}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(undefined)
        }}
        title={deleteConfirmTitle}
        description={deleteConfirmDescription(pendingDelete?.name ?? "")}
        confirmLabel={t("actions.delete")}
        destructive
        pending={busy}
        onConfirm={() => {
          if (pendingDelete !== undefined) onDelete(pendingDelete)
          setPendingDelete(undefined)
        }}
      />
    </div>
  )
}

export function MonitorDialogShell({
  title,
  description,
  form,
  onClose,
  children,
}: {
  readonly title: string
  readonly description: string
  readonly form: ComponentProps<typeof AppForm>["form"] & {
    readonly SubmitButton: ComponentType<{ readonly children?: ReactNode }>
  }
  readonly onClose: () => void
  readonly children: ReactNode
}) {
  const { t: tc } = useTranslation("common")
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent className="max-h-screen overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <AppForm form={form} className="flex flex-col gap-4">
          {children}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {tc("actions.cancel")}
            </Button>
            <form.SubmitButton>{tc("actions.save")}</form.SubmitButton>
          </DialogFooter>
        </AppForm>
      </DialogContent>
    </Dialog>
  )
}

export const MonitorNameField = withFieldGroup({
  defaultValues: { name: "" },
  render: function Render({ group }) {
    const { t } = useTranslation("monitors")
    return (
      <group.AppField
        name="name"
        validators={{
          onDynamic: ({ value }) => monitorErrorLabel(t, validateMonitorName(value)),
        }}
      >
        {(field) => (
          <field.TextField label={t("dialog.name")} maxLength={MAX_MONITOR_NAME_LENGTH} required />
        )}
      </group.AppField>
    )
  },
})

const defaultValidate = (_value: string): MonitorFieldError | undefined => undefined

export const MonitorThresholdFields = withFieldGroup({
  defaultValues: { failure: "", recovery: "" },
  props: {
    validate: defaultValidate,
  },
  render: function Render({ group, validate }) {
    const { t } = useTranslation("monitors")
    return (
      <>
        <group.AppField
          name="failure"
          validators={{
            onDynamic: ({ value }) => monitorErrorLabel(t, validate(value)),
          }}
        >
          {(field) => (
            <field.TextField label={t("dialog.failureThreshold")} inputMode="numeric" required />
          )}
        </group.AppField>
        <group.AppField
          name="recovery"
          validators={{
            onDynamic: ({ value }) => monitorErrorLabel(t, validate(value)),
          }}
        >
          {(field) => (
            <field.TextField label={t("dialog.recoveryThreshold")} inputMode="numeric" required />
          )}
        </group.AppField>
      </>
    )
  },
})

export const MonitorNotificationFields = withFieldGroup({
  defaultValues: { webhook: "", emails: "", enabled: true, muted: false },
  props: {
    webhookPlaceholder: "",
  },
  render: function Render({ group, webhookPlaceholder, children }) {
    const { t } = useTranslation("monitors")
    return (
      <>
        <group.AppField
          name="webhook"
          validators={{
            onDynamic: ({ value }) => monitorErrorLabel(t, validateMonitorWebhook(value)),
          }}
        >
          {(field) => (
            <field.TextField
              label={t("dialog.webhook")}
              placeholder={webhookPlaceholder}
              spellCheck={false}
            />
          )}
        </group.AppField>
        <group.AppField
          name="emails"
          validators={{
            onDynamic: ({ value }) => monitorErrorLabel(t, validateMonitorEmails(value)),
          }}
        >
          {(field) => (
            <field.TextField
              label={t("dialog.emails")}
              description={t("dialog.emailsHint")}
              spellCheck={false}
            />
          )}
        </group.AppField>
        <div className="flex flex-wrap items-center gap-6">
          {children}
          <group.AppField name="enabled">
            {(field) => <field.SwitchField label={t("dialog.enabled")} />}
          </group.AppField>
          <group.AppField name="muted">
            {(field) => <field.SwitchField label={t("dialog.muted")} />}
          </group.AppField>
        </div>
      </>
    )
  },
})

export type MonitorDialogState<T> =
  | { readonly kind: "idle" }
  | { readonly kind: "create" }
  | { readonly kind: "edit"; readonly monitor: T }

export const submitMonitorDialog = async <T extends { readonly id: Id }, Id, P>(options: {
  readonly dialog: MonitorDialogState<T>
  readonly payload: P
  readonly editError: string
  readonly createError: string
  readonly onUpdate: (
    input: { readonly monitorId: Id; readonly payload: P },
    callbacks: ReturnType<typeof mutationToast>,
  ) => Promise<unknown>
  readonly onCreate: (payload: P, callbacks: ReturnType<typeof mutationToast>) => Promise<unknown>
  readonly onDone: () => void
}): Promise<void> => {
  if (options.dialog.kind === "edit") {
    await options.onUpdate(
      { monitorId: options.dialog.monitor.id, payload: options.payload },
      mutationToast({ error: options.editError }),
    )
  } else {
    await options.onCreate(options.payload, mutationToast({ error: options.createError }))
  }
  options.onDone()
}

export function MonitorListScreen({
  title,
  description,
  createLabel,
  canWrite,
  onCreate,
  children,
  dialog,
}: {
  readonly title: string
  readonly description: string
  readonly createLabel: string
  readonly canWrite: boolean
  readonly onCreate: () => void
  readonly children: ReactNode
  readonly dialog: ReactNode
}) {
  return (
    <>
      <PageHeader
        title={title}
        actions={
          <Button size="sm" disabled={!canWrite} onClick={onCreate}>
            {createLabel}
          </Button>
        }
      />
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        <p className="text-sm text-muted-foreground">{description}</p>
        <AsyncBoundary>{children}</AsyncBoundary>
      </div>
      {dialog}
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
  readonly status: "active" | "disabled"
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
