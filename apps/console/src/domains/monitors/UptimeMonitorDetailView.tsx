import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import {
  UPTIME_CHECK_STATUS_VALUES,
  type ProjectId,
  type UptimeCheck,
  type UptimeCheckStatus,
  type UptimeMonitor,
} from "@watchpost/contract"
import { Option } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { formatDurationMs, formatTime } from "#/shared/format.ts"
import { QueryFallback, RefetchErrorBanner } from "#/shared/query/QueryFeedback.tsx"
import { Badge } from "@/components/ui/badge.tsx"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card.tsx"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select.tsx"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table.tsx"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs.tsx"

import { uptimeCheckStatusLabel, uptimeFailureReasonLabel, uptimeIntervalLabel } from "./labels.ts"
import {
  MonitorDeliveriesTable,
  MonitorHistory,
  MonitorIncidentsTable,
  RecentMonitorTimeline,
} from "./MonitorTables.tsx"
import { monitorQueries } from "./queries.ts"

function SummaryCards({
  monitor,
  checks,
}: {
  readonly monitor: UptimeMonitor
  readonly checks: readonly UptimeCheck[]
}) {
  const { t, i18n } = useTranslation("monitors")
  const total = checks.length
  const succeeded = checks.filter((item) => item.status === "success").length
  const availability = total > 0 ? `${((succeeded / total) * 100).toFixed(1)}%` : "—"
  const avgLatency =
    total > 0
      ? formatDurationMs(
          Math.round(checks.reduce((sum, item) => sum + item.duration_ms, 0) / total),
        )
      : "—"

  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <Card>
        <CardHeader>
          <CardTitle>{t("uptime.detail.availability")}</CardTitle>
        </CardHeader>
        <CardContent>
          <span className="font-mono text-lg font-medium">{availability}</span>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t("uptime.detail.avgLatency")}</CardTitle>
        </CardHeader>
        <CardContent>
          <span className="font-mono text-lg font-medium">{avgLatency}</span>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t("uptime.detail.lastLatency")}</CardTitle>
        </CardHeader>
        <CardContent>
          <span className="font-mono text-lg font-medium">
            {Option.match(monitor.last_duration_ms, {
              onNone: () => "—",
              onSome: formatDurationMs,
            })}
          </span>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t("uptime.detail.nextCheck")}</CardTitle>
        </CardHeader>
        <CardContent>
          <span className="text-sm text-foreground">
            {Option.match(monitor.next_check_at, {
              onNone: () => "—",
              onSome: (ts) => formatTime(ts, i18n.language),
            })}
          </span>
        </CardContent>
      </Card>
    </div>
  )
}

function RecentChecksTimeline({ checks }: { readonly checks: readonly UptimeCheck[] }) {
  const { t, i18n } = useTranslation("monitors")
  return (
    <RecentMonitorTimeline
      title={t("uptime.detail.recentTimeline")}
      bars={checks
        .slice(0, 30)
        .toReversed()
        .map((item) => {
          const codeText = Option.match(item.http_status_code, {
            onNone: () => "",
            onSome: (code) => ` · ${code}`,
          })
          return {
            id: item.id,
            summary: `${uptimeCheckStatusLabel(t, item.status)}${codeText} · ${formatDurationMs(item.duration_ms)} · ${formatTime(item.checked_at, i18n.language)}`,
            toneClass: item.status === "success" ? "bg-success" : "bg-destructive",
          }
        })}
    />
  )
}

function ChecksTab({
  projectId,
  monitor,
  status,
  onStatusChange,
}: {
  readonly projectId: ProjectId
  readonly monitor: UptimeMonitor
  readonly status: UptimeCheckStatus | undefined
  readonly onStatusChange: (value: UptimeCheckStatus | undefined) => void
}) {
  const { t, i18n } = useTranslation("monitors")
  const query = useInfiniteQuery({
    ...monitorQueries.uptimeChecks(projectId, monitor.id, status),
    select: ({ pages }) => pages.flatMap((page) => page.checks),
  })
  const items = query.data

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Select<UptimeCheckStatus>
          value={status ?? null}
          onValueChange={(value) => {
            onStatusChange(value ?? undefined)
          }}
        >
          <SelectTrigger className="w-40">
            <SelectValue placeholder={t("filter.allStatuses")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={null}>{t("filter.allStatuses")}</SelectItem>
            {UPTIME_CHECK_STATUS_VALUES.map((item) => (
              <SelectItem key={item} value={item}>
                {uptimeCheckStatusLabel(t, item)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <MonitorHistory query={query} emptyTitle={t("uptime.empty.checks")}>
        {items !== undefined && <RecentChecksTimeline checks={items} />}
        <div className="overflow-x-auto rounded-md border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("table.status")}</TableHead>
                <TableHead>{t("uptime.table.httpCode")}</TableHead>
                <TableHead>{t("table.duration")}</TableHead>
                <TableHead>{t("uptime.table.reason")}</TableHead>
                <TableHead>{t("uptime.table.checkedAt")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items?.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>
                    <Badge variant={item.status === "success" ? "secondary" : "destructive"}>
                      {uptimeCheckStatusLabel(t, item.status)}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <span className="font-mono text-xs text-muted-foreground">
                      {Option.match(item.http_status_code, {
                        onNone: () => "—",
                        onSome: (code) => String(code),
                      })}
                    </span>
                  </TableCell>
                  <TableCell>
                    <span className="font-mono text-xs text-muted-foreground">
                      {formatDurationMs(item.duration_ms)}
                    </span>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col gap-0.5">
                      {Option.isSome(item.reason) && (
                        <span className="text-xs text-destructive">
                          {uptimeFailureReasonLabel(t, item.reason.value)}
                        </span>
                      )}
                      {Option.isSome(item.error_message) && (
                        <span className="max-w-md truncate text-xs text-muted-foreground">
                          {item.error_message.value}
                        </span>
                      )}
                      {Option.isNone(item.reason) && Option.isNone(item.error_message) && (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <span className="text-xs text-muted-foreground">
                      {formatTime(item.checked_at, i18n.language)}
                    </span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </MonitorHistory>
    </div>
  )
}

function UptimeIncidentsTab({
  projectId,
  monitor,
}: {
  readonly projectId: ProjectId
  readonly monitor: UptimeMonitor
}) {
  const query = useInfiniteQuery(monitorQueries.uptimeIncidents(projectId, monitor.id))
  return <MonitorIncidentsTable query={query} />
}

function UptimeDeliveriesTab({
  projectId,
  monitor,
}: {
  readonly projectId: ProjectId
  readonly monitor: UptimeMonitor
}) {
  const query = useQuery(monitorQueries.uptimeDeliveries(projectId, monitor.id))
  return <MonitorDeliveriesTable query={query} />
}

export function UptimeMonitorDetailView({
  projectId,
  monitor,
}: {
  readonly projectId: ProjectId
  readonly monitor: UptimeMonitor
}) {
  const { t } = useTranslation("monitors")
  const [status, setStatus] = useState<UptimeCheckStatus | undefined>(undefined)
  const summaryQuery = useInfiniteQuery({
    ...monitorQueries.uptimeChecks(projectId, monitor.id),
    select: ({ pages }) => pages[0]?.checks ?? [],
  })

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Badge variant="outline">{monitor.method}</Badge>
        <span className="font-mono text-foreground">{monitor.url}</span>
        <span>·</span>
        <span>{monitor.environment}</span>
        <span>·</span>
        <span>
          {Option.match(monitor.expected_status, {
            onNone: () => t("uptime.detail.expected2xx"),
            onSome: (code) => t("uptime.detail.expectedCode", { code }),
          })}
        </span>
        <span>·</span>
        <span>
          {t("uptime.detail.configSummary", {
            interval: uptimeIntervalLabel(t, monitor.interval_seconds),
            timeout: monitor.timeout_ms,
            fail: monitor.downtime_threshold,
            recover: monitor.recovery_threshold,
          })}
        </span>
      </div>

      {summaryQuery.isRefetchError && <RefetchErrorBanner onRetry={() => summaryQuery.refetch()} />}
      {summaryQuery.data === undefined ? (
        <QueryFallback query={summaryQuery} />
      ) : (
        <SummaryCards monitor={monitor} checks={summaryQuery.data} />
      )}

      <Tabs defaultValue="checks">
        <TabsList>
          <TabsTrigger value="checks">{t("uptime.detail.tabs.checks")}</TabsTrigger>
          <TabsTrigger value="incidents">{t("detail.tabs.incidents")}</TabsTrigger>
          <TabsTrigger value="deliveries">{t("detail.tabs.deliveries")}</TabsTrigger>
        </TabsList>
        <TabsContent value="checks">
          <ChecksTab
            projectId={projectId}
            monitor={monitor}
            status={status}
            onStatusChange={setStatus}
          />
        </TabsContent>
        <TabsContent value="incidents">
          <UptimeIncidentsTab projectId={projectId} monitor={monitor} />
        </TabsContent>
        <TabsContent value="deliveries">
          <UptimeDeliveriesTab projectId={projectId} monitor={monitor} />
        </TabsContent>
      </Tabs>
    </div>
  )
}
