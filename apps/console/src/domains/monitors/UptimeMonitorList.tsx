import { Link } from "@tanstack/react-router"
import type { ProjectId, UptimeHealthStatus, UptimeMonitor } from "@watchpost/contract"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

import { Badge } from "@/components/ui/badge.tsx"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table.tsx"

import { formatDurationMs, uptimeHealthStatusLabel, uptimeIntervalLabel } from "./labels.ts"
import { MonitorListShell, MonitorRowActionsCell, MonitorTimeCell } from "./MonitorShared.tsx"

const healthBadgeVariant = (
  status: UptimeHealthStatus,
): "destructive" | "secondary" | "outline" => {
  if (status === "failed") return "destructive"
  if (status === "ok") return "secondary"
  return "outline"
}

export function UptimeMonitorList({
  projectId,
  monitors,
  canWrite,
  busy,
  onEdit,
  onDelete,
}: {
  readonly projectId: ProjectId
  readonly monitors: readonly UptimeMonitor[]
  readonly canWrite: boolean
  readonly busy: boolean
  readonly onEdit: (monitor: UptimeMonitor) => void
  readonly onDelete: (monitor: UptimeMonitor) => void
}) {
  const { t } = useTranslation("monitors")

  return (
    <MonitorListShell
      items={monitors}
      matchesSearch={(item, query) =>
        item.name.toLowerCase().includes(query) || item.url.toLowerCase().includes(query)
      }
      emptyTitle={t("uptime.empty.title")}
      emptyDescription={t("uptime.empty.description")}
      filteredEmptyTitle={t("uptime.empty.filtered")}
      searchPlaceholder={t("uptime.filter.searchPlaceholder")}
      deleteConfirmTitle={t("uptime.actions.deleteConfirmTitle")}
      deleteConfirmDescription={(name) => t("uptime.actions.deleteConfirmDescription", { name })}
      busy={busy}
      onDelete={onDelete}
      renderTable={(filtered, requestDelete) => (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("uptime.table.targetUrl")}</TableHead>
              <TableHead>{t("uptime.table.health")}</TableHead>
              <TableHead>{t("uptime.table.interval")}</TableHead>
              <TableHead>{t("uptime.table.lastResult")}</TableHead>
              <TableHead>{t("uptime.table.lastCheck")}</TableHead>
              <TableHead className="w-28" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((monitor) => (
              <TableRow key={monitor.id}>
                <TableCell>
                  <div className="flex flex-col gap-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Link
                        to="/monitors/uptime/$monitorId"
                        params={{ monitorId: monitor.id }}
                        search={{ projectId }}
                        className="font-medium hover:underline"
                      >
                        {monitor.name}
                      </Link>
                      <Badge variant="outline">{monitor.method}</Badge>
                      {monitor.status === "disabled" && (
                        <Badge variant="outline">{t("status.disabled")}</Badge>
                      )}
                      {monitor.is_muted && <Badge variant="outline">{t("status.muted")}</Badge>}
                    </div>
                    <span className="max-w-md truncate font-mono text-xs text-muted-foreground">
                      {monitor.url}
                    </span>
                  </div>
                </TableCell>
                <TableCell>
                  <Badge variant={healthBadgeVariant(monitor.uptime_status)}>
                    {uptimeHealthStatusLabel(t, monitor.uptime_status)}
                  </Badge>
                </TableCell>
                <TableCell>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs">
                      {uptimeIntervalLabel(t, monitor.interval_seconds)}
                    </span>
                    <span className="font-mono text-xs text-muted-foreground">
                      {formatDurationMs(monitor.timeout_ms)}
                    </span>
                  </div>
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
                    <span>
                      {Option.match(monitor.last_status_code, {
                        onNone: () => "—",
                        onSome: (code) => `HTTP ${code}`,
                      })}
                    </span>
                    {Option.isSome(monitor.last_duration_ms) && (
                      <span>· {formatDurationMs(monitor.last_duration_ms.value)}</span>
                    )}
                  </div>
                </TableCell>
                <MonitorTimeCell timestamp={monitor.last_check_at} mode="relative" />
                <MonitorRowActionsCell
                  canWrite={canWrite}
                  busy={busy}
                  onEdit={() => {
                    onEdit(monitor)
                  }}
                  onDelete={() => {
                    requestDelete(monitor)
                  }}
                />
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    />
  )
}
