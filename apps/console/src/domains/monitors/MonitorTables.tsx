import { IconDelete } from "@sentry/icons/delete"
import {
  AlertActionSchema,
  type CronEnvStatus,
  type CronIncident,
  type UptimeIncident,
  type MonitorDeliveryRecord,
  type UptimeHealthStatus,
} from "@watchpost/contract"
import { cn } from "cn"
import { Option } from "effect"
import { useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { formatRelativeTime, formatTime } from "#/shared/format.ts"
import { LoadMoreButton } from "#/shared/query/QueryFeedback.tsx"
import { ConfirmDialog } from "@/components/confirm-dialog.tsx"
import { SearchInput } from "@/components/search-input.tsx"
import { Badge } from "@/components/ui/badge.tsx"
import { Button } from "@/components/ui/button.tsx"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card.tsx"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table.tsx"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip.tsx"

import { deliveryEventLabel, deliveryStateLabel } from "./labels.ts"

export const monitorHealthVariant = (
  status: CronEnvStatus | UptimeHealthStatus,
): "destructive" | "secondary" | "outline" => {
  if (status === "error" || status === "failed") return "destructive"
  if (status === "ok") return "secondary"
  return "outline"
}

export type TimelineBar = {
  readonly id: string
  readonly summary: string
  readonly toneClass: string
}

export function RecentMonitorTimeline({
  title,
  bars,
}: {
  readonly title: string
  readonly bars: readonly TimelineBar[]
}) {
  if (bars.length === 0) return null
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex h-8 items-end gap-1">
          {bars.map((bar) => (
            <Tooltip key={bar.id}>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    aria-label={bar.summary}
                    className={cn(
                      "h-full min-w-2 flex-1 rounded-xs border-0 p-0 focus-visible:outline-2 focus-visible:outline-ring",
                      bar.toneClass,
                    )}
                  />
                }
              />
              <TooltipContent>{bar.summary}</TooltipContent>
            </Tooltip>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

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
                    {AlertActionSchema.match(item.target, {
                      webhook: ({ url }) => url,
                      email: ({ to }) => to,
                    })}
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

export type MonitorIncidentRow = Pick<
  CronIncident | UptimeIncident,
  "id" | "starting_timestamp" | "resolved_at" | "last_successful_timestamp"
> &
  Partial<Pick<CronIncident, "environment">>

export function MonitorIncidentsTable({
  items,
  showEnvironment = false,
  query,
}: {
  readonly items: readonly MonitorIncidentRow[]
  readonly showEnvironment?: boolean
  readonly query: {
    readonly hasNextPage: boolean
    readonly isFetchingNextPage: boolean
    readonly fetchNextPage: () => unknown
  }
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
      <LoadMoreButton query={query} label={t("actions.loadMore")} />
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
        <SearchInput
          value={search}
          onChange={setSearch}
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
