import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import {
  UPTIME_CHECK_STATUS_VALUES,
  UptimeCheckStatusSchema,
  type ProjectId,
  type UptimeCheck,
  type UptimeCheckStatus,
  type UptimeMonitor,
} from "@watchpost/contract"
import { cn } from "cn"
import { Option, Schema } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { formatTime } from "#/shared/format.ts"
import { LoadMoreButton } from "#/shared/query/QueryFeedback.tsx"
import { Badge } from "@/components/ui/badge.tsx"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card.tsx"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"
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
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip.tsx"

import {
  formatDurationMs,
  uptimeCheckStatusLabel,
  uptimeFailureReasonLabel,
  uptimeIntervalLabel,
} from "./labels.ts"
import { MonitorDeliveriesTable, MonitorIncidentsTable } from "./MonitorShared.tsx"
import { monitorQueries } from "./queries.ts"

const ALL_VALUE = "__all__"
const isCheckStatus = Schema.is(UptimeCheckStatusSchema)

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
  if (checks.length === 0) return null
  const ordered = checks.slice(0, 30).toReversed()
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("uptime.detail.recentTimeline")}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex h-8 items-end gap-1">
          {ordered.map((item) => {
            const codeText = Option.match(item.http_status_code, {
              onNone: () => "",
              onSome: (code) => ` · ${code}`,
            })
            const summary = `${uptimeCheckStatusLabel(t, item.status)}${codeText} · ${formatDurationMs(item.duration_ms)} · ${formatTime(item.checked_at, i18n.language)}`
            return (
              <Tooltip key={item.id}>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      aria-label={summary}
                      className={cn(
                        "h-full min-w-2 flex-1 rounded-xs border-0 p-0 focus-visible:outline-2 focus-visible:outline-ring",
                        item.status === "success" ? "bg-success" : "bg-destructive",
                      )}
                    />
                  }
                />
                <TooltipContent>{summary}</TooltipContent>
              </Tooltip>
            )
          })}
        </div>
      </CardContent>
    </Card>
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
  readonly status?: UptimeCheckStatus
  readonly onStatusChange: (value: UptimeCheckStatus | undefined) => void
}) {
  const { t, i18n } = useTranslation("monitors")
  const query = useInfiniteQuery(monitorQueries.uptimeChecks(projectId, monitor.id, status))
  const items = query.data?.pages.flatMap((page) => page.checks) ?? []

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={status ?? ALL_VALUE}
          onValueChange={(value) => {
            onStatusChange(value !== null && isCheckStatus(value) ? value : undefined)
          }}
        >
          <SelectTrigger className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_VALUE}>{t("filter.allStatuses")}</SelectItem>
            {UPTIME_CHECK_STATUS_VALUES.map((item) => (
              <SelectItem key={item} value={item}>
                {uptimeCheckStatusLabel(t, item)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <RecentChecksTimeline checks={items} />

      {items.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{t("uptime.empty.checks")}</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : (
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
              {items.map((item) => (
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
      )}

      <LoadMoreButton query={query} label={t("actions.loadMore")} />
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
  const items = query.data?.pages.flatMap((page) => page.incidents) ?? []
  return (
    <MonitorIncidentsTable
      items={items}
      hasNextPage={query.hasNextPage}
      isFetchingNextPage={query.isFetchingNextPage}
      onLoadMore={() => {
        void query.fetchNextPage()
      }}
    />
  )
}

function UptimeDeliveriesTab({
  projectId,
  monitor,
}: {
  readonly projectId: ProjectId
  readonly monitor: UptimeMonitor
}) {
  const query = useQuery(monitorQueries.uptimeDeliveries(projectId, monitor.id))
  return <MonitorDeliveriesTable items={query.data ?? []} />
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
  const summaryQuery = useInfiniteQuery(monitorQueries.uptimeChecks(projectId, monitor.id))
  const summaryChecks = summaryQuery.data?.pages.flatMap((page) => page.checks) ?? []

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

      <SummaryCards monitor={monitor} checks={summaryChecks} />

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
            {...(status !== undefined ? { status } : {})}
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
