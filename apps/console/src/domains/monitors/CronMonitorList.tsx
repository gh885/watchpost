import { Link } from "@tanstack/react-router"
import type { CronEnvStatus, CronMonitor, ProjectId } from "@watchpost/contract"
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

import { cronEnvStatusLabel, scheduleSummary } from "./labels.ts"
import { MonitorListShell, MonitorRowActionsCell, MonitorTimeCell } from "./MonitorShared.tsx"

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
  const { t } = useTranslation("monitors")

  return (
    <MonitorListShell
      items={monitors}
      matchesSearch={(item, query) =>
        item.name.toLowerCase().includes(query) || item.slug.toLowerCase().includes(query)
      }
      emptyTitle={t("empty.title")}
      emptyDescription={t("empty.description")}
      filteredEmptyTitle={t("empty.filtered")}
      searchPlaceholder={t("filter.searchPlaceholder")}
      deleteConfirmTitle={t("actions.deleteConfirmTitle")}
      deleteConfirmDescription={(name) => t("actions.deleteConfirmDescription", { name })}
      busy={busy}
      onDelete={onDelete}
      renderTable={(filtered, requestDelete) => (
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
              const nextCheckin = earliestTimestamp(monitor.environments.map((e) => e.next_checkin))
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
                  <MonitorTimeCell timestamp={lastCheckin} mode="relative" />
                  <MonitorTimeCell timestamp={nextCheckin} mode="absolute" />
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
              )
            })}
          </TableBody>
        </Table>
      )}
    />
  )
}
