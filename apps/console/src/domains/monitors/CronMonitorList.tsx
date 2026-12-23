import { IconDelete } from "@sentry/icons/delete"
import { Link } from "@tanstack/react-router"
import type { CronEnvStatus, CronMonitor, ProjectId } from "@watchpost/contract"
import { Option } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { formatRelativeTime, formatTime } from "#/shared/lib/format.ts"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Badge,
  Button,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
  Input,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/index.ts"

import { cronEnvStatusLabel, scheduleSummary } from "./labels.ts"

const envBadgeVariant = (status: CronEnvStatus): "destructive" | "secondary" | "outline" => {
  if (status === "error") return "destructive"
  if (status === "ok") return "secondary"
  return "outline"
}

const latestTimestamp = (values: readonly Option.Option<number>[]): Option.Option<number> => {
  let best: number | undefined
  for (const item of values) {
    if (Option.isSome(item) && (best === undefined || item.value > best)) {
      best = item.value
    }
  }
  return Option.fromUndefinedOr(best)
}

const earliestTimestamp = (values: readonly Option.Option<number>[]): Option.Option<number> => {
  let best: number | undefined
  for (const item of values) {
    if (Option.isSome(item) && (best === undefined || item.value < best)) {
      best = item.value
    }
  }
  return Option.fromUndefinedOr(best)
}

export function CronMonitorList({
  projectId,
  monitors,
  canWrite,
  busy,
  onEdit,
  onDelete,
}: {
  readonly projectId: ProjectId
  readonly monitors: readonly CronMonitor[]
  readonly canWrite: boolean
  readonly busy: boolean
  readonly onEdit: (monitor: CronMonitor) => void
  readonly onDelete: (monitor: CronMonitor) => void
}) {
  const { t, i18n } = useTranslation("monitors")
  const { t: tc } = useTranslation("common")
  const [search, setSearch] = useState("")
  const [pendingDelete, setPendingDelete] = useState<CronMonitor | undefined>(undefined)

  const query = search.trim().toLowerCase()
  const filtered =
    query.length === 0
      ? monitors
      : monitors.filter(
          (item) =>
            item.name.toLowerCase().includes(query) || item.slug.toLowerCase().includes(query),
        )

  if (monitors.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>{t("empty.title")}</EmptyTitle>
          <EmptyDescription>{t("empty.description")}</EmptyDescription>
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
          placeholder={t("filter.searchPlaceholder")}
          className="max-w-xs"
        />
      </div>

      {filtered.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{t("empty.filtered")}</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="overflow-x-auto rounded-md border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("table.monitor")}</TableHead>
                <TableHead>{t("table.schedule")}</TableHead>
                <TableHead>{t("table.environments")}</TableHead>
                <TableHead>{t("table.lastCheckin")}</TableHead>
                <TableHead>{t("table.nextCheckin")}</TableHead>
                <TableHead className="w-28" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((monitor) => {
                const lastCheckin = latestTimestamp(monitor.environments.map((e) => e.last_checkin))
                const nextCheckin = earliestTimestamp(
                  monitor.environments.map((e) => e.next_checkin),
                )
                return (
                  <TableRow key={monitor.id}>
                    <TableCell>
                      <div className="flex flex-col gap-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Link
                            to="/monitors/$monitorId"
                            params={{ monitorId: monitor.id }}
                            search={{ projectId }}
                            className="font-medium hover:underline"
                          >
                            {monitor.name}
                          </Link>
                          {monitor.status === "disabled" && (
                            <Badge variant="outline">{t("status.disabled")}</Badge>
                          )}
                          {monitor.is_muted && <Badge variant="outline">{t("status.muted")}</Badge>}
                          {monitor.is_upserting && (
                            <Badge variant="default">{t("status.upserting")}</Badge>
                          )}
                        </div>
                        <span className="font-mono text-xs text-muted-foreground">
                          {monitor.slug}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col gap-0.5">
                        <span className="font-mono text-xs">
                          {scheduleSummary(t, monitor.config.schedule)}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {monitor.config.timezone}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      {monitor.environments.length === 0 ? (
                        <Badge variant="outline">{t("status.active")}</Badge>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {monitor.environments.map((env) => (
                            <Badge key={env.id} variant={envBadgeVariant(env.status)}>
                              {env.environment}: {cronEnvStatusLabel(t, env.status)}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      <span className="text-xs text-muted-foreground">
                        {Option.match(lastCheckin, {
                          onNone: () => "—",
                          onSome: (ts) => formatRelativeTime(ts, i18n.language),
                        })}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span className="text-xs text-muted-foreground">
                        {Option.match(nextCheckin, {
                          onNone: () => "—",
                          onSome: (ts) => formatTime(ts, i18n.language),
                        })}
                      </span>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={!canWrite || busy}
                          onClick={() => {
                            onEdit(monitor)
                          }}
                        >
                          {t("actions.edit")}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={t("actions.delete")}
                          disabled={!canWrite || busy}
                          onClick={() => {
                            setPendingDelete(monitor)
                          }}
                        >
                          <IconDelete aria-hidden="true" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <AlertDialog
        open={pendingDelete !== undefined}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(undefined)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("actions.deleteConfirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("actions.deleteConfirmDescription", { name: pendingDelete?.name ?? "" })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tc("actions.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pendingDelete !== undefined) onDelete(pendingDelete)
                setPendingDelete(undefined)
              }}
            >
              {t("actions.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
