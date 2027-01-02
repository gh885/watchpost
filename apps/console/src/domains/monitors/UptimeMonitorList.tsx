import { Link } from "@tanstack/react-router"
import type { UptimeMonitor } from "@watchpost/contract"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

import { formatDurationMs } from "#/shared/format.ts"
import { Badge } from "@/components/ui/badge.tsx"
import { TableCell, TableRow } from "@/components/ui/table.tsx"

import { uptimeHealthStatusLabel, uptimeIntervalLabel } from "./labels.ts"
import {
  monitorHealthVariant,
  MonitorRowActionsCell,
  MonitorTable,
  MonitorTimeCell,
} from "./MonitorTables.tsx"

export function UptimeMonitorList({
  monitors,
  canWrite,
  onEdit,
  onDelete,
}: {
  readonly monitors: readonly UptimeMonitor[]
  readonly canWrite: boolean
  readonly onEdit: (monitor: UptimeMonitor) => void
  readonly onDelete: (monitor: UptimeMonitor) => void
}) {
  const { t } = useTranslation("monitors")

  return (
    <MonitorTable
      headers={[
        t("uptime.table.targetUrl"),
        t("uptime.table.health"),
        t("uptime.table.interval"),
        t("uptime.table.lastResult"),
        t("uptime.table.lastCheck"),
      ]}
      actions
    >
      {monitors.map((monitor) => (
        <TableRow key={monitor.id}>
          <TableCell>
            <div className="flex flex-col gap-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <Link
                  to="/monitors/uptime/$monitorId"
                  params={{ monitorId: monitor.id }}
                  search={{ projectId: monitor.project_id }}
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
            <Badge variant={monitorHealthVariant(monitor.uptime_status)}>
              {uptimeHealthStatusLabel(t, monitor.uptime_status)}
            </Badge>
          </TableCell>
          <TableCell>
            <div className="flex flex-col gap-0.5">
              <span className="text-xs">{uptimeIntervalLabel(t, monitor.interval_seconds)}</span>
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
            onEdit={() => {
              onEdit(monitor)
            }}
            onDelete={() => {
              onDelete(monitor)
            }}
          />
        </TableRow>
      ))}
    </MonitorTable>
  )
}
