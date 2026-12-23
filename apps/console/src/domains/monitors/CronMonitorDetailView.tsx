import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import {
  CHECKIN_STATUS_VALUES,
  CheckInStatusSchema,
  type CheckInStatus,
  type CronCheckIn,
  type CronEnvStatus,
  type CronMonitor,
  type ProjectId,
} from "@watchpost/contract"
import { cn } from "cn"
import { Option, Schema } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { formatRelativeTime, formatTime } from "#/shared/lib/format.ts"
import { compact } from "#/shared/lib/object.ts"
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Empty,
  EmptyHeader,
  EmptyTitle,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/index.ts"

import { CronMonitorSetupCard } from "./CronMonitorSetupCard.tsx"
import {
  checkInStatusLabel,
  cronEnvStatusLabel,
  deliveryEventLabel,
  deliveryStateLabel,
  formatDurationMs,
} from "./labels.ts"
import { monitorQueries, useSetCronMonitorEnvMuted } from "./queries.ts"

const ALL_VALUE = "__all__"
const isCheckInStatus = Schema.is(CheckInStatusSchema)

const envVariant = (status: CronEnvStatus): "destructive" | "secondary" | "outline" => {
  if (status === "error") return "destructive"
  if (status === "ok") return "secondary"
  return "outline"
}

const checkInVariant = (
  status: CheckInStatus,
): "destructive" | "secondary" | "default" | "outline" => {
  if (status === "ok") return "secondary"
  if (status === "in_progress") return "default"
  return "destructive"
}

const timelineBarClass = (status: CheckInStatus): string => {
  if (status === "ok") return "bg-emerald-500"
  if (status === "in_progress") return "bg-sky-500"
  return "bg-destructive"
}

function LoadMoreButton({
  hasNextPage,
  isFetchingNextPage,
  onLoadMore,
}: {
  readonly hasNextPage: boolean
  readonly isFetchingNextPage: boolean
  readonly onLoadMore: () => void
}) {
  const { t } = useTranslation("monitors")
  if (!hasNextPage) return null
  return (
    <div className="flex justify-center">
      <Button variant="outline" size="sm" disabled={isFetchingNextPage} onClick={onLoadMore}>
        {t("actions.loadMore")}
      </Button>
    </div>
  )
}

function EnvironmentCards({
  projectId,
  monitor,
  canWrite,
}: {
  readonly projectId: ProjectId
  readonly monitor: CronMonitor
  readonly canWrite: boolean
}) {
  const { t, i18n } = useTranslation("monitors")
  const muteMutation = useSetCronMonitorEnvMuted(projectId, monitor.id)

  if (monitor.environments.length === 0) {
    return (
      <Card>
        <CardContent>
          <p className="py-2 text-sm text-muted-foreground">{t("empty.environments")}</p>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
      {monitor.environments.map((env) => (
        <Card key={env.id}>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle>{env.environment}</CardTitle>
              <Badge variant={envVariant(env.status)}>{cronEnvStatusLabel(t, env.status)}</Badge>
            </div>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-2 text-xs text-muted-foreground">
              <div className="flex items-center justify-between gap-2">
                <span>{t("table.lastCheckin")}</span>
                <span className="text-foreground">
                  {Option.match(env.last_checkin, {
                    onNone: () => "—",
                    onSome: (ts) => formatRelativeTime(ts, i18n.language),
                  })}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>{t("table.nextCheckin")}</span>
                <span className="text-foreground">
                  {Option.match(env.next_checkin, {
                    onNone: () => "—",
                    onSome: (ts) => formatTime(ts, i18n.language),
                  })}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 border-t pt-2">
                <span>{env.is_muted ? t("status.muted") : t("actions.mute")}</span>
                <Switch
                  aria-label={env.is_muted ? t("actions.unmute") : t("actions.mute")}
                  checked={env.is_muted}
                  disabled={!canWrite || muteMutation.isPending}
                  onCheckedChange={(checked) => {
                    muteMutation.mutate({ environment: env.environment, is_muted: checked })
                  }}
                />
              </div>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

function RecentTimeline({ checkIns }: { readonly checkIns: readonly CronCheckIn[] }) {
  const { t, i18n } = useTranslation("monitors")
  if (checkIns.length === 0) return null
  const ordered = checkIns.slice(0, 30).toReversed()
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("detail.recentTimeline")}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex h-8 items-end gap-1">
          {ordered.map((item) => (
            <div
              key={item.id}
              title={`${item.environment} · ${checkInStatusLabel(t, item.status)} · ${formatTime(item.date_added, i18n.language)}`}
              className={cn("h-full min-w-2 flex-1 rounded-xs", timelineBarClass(item.status))}
            />
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

function CheckInsTab({
  projectId,
  monitor,
  environment,
  status,
  onEnvironmentChange,
  onStatusChange,
}: {
  readonly projectId: ProjectId
  readonly monitor: CronMonitor
  readonly environment?: string
  readonly status?: CheckInStatus
  readonly onEnvironmentChange: (value: string | undefined) => void
  readonly onStatusChange: (value: CheckInStatus | undefined) => void
}) {
  const { t, i18n } = useTranslation("monitors")
  const query = useInfiniteQuery(
    monitorQueries.checkIns(projectId, monitor.id, compact({ environment, status })),
  )
  const items = query.data?.pages.flatMap((page) => page.checkins) ?? []

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={environment ?? ALL_VALUE}
          onValueChange={(value) => {
            onEnvironmentChange(value === null || value === ALL_VALUE ? undefined : value)
          }}
        >
          <SelectTrigger className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_VALUE}>{t("filter.allEnvironments")}</SelectItem>
            {monitor.environments.map((env) => (
              <SelectItem key={env.id} value={env.environment}>
                {env.environment}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={status ?? ALL_VALUE}
          onValueChange={(value) => {
            onStatusChange(value !== null && isCheckInStatus(value) ? value : undefined)
          }}
        >
          <SelectTrigger className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_VALUE}>{t("filter.allStatuses")}</SelectItem>
            {CHECKIN_STATUS_VALUES.map((item) => (
              <SelectItem key={item} value={item}>
                {checkInStatusLabel(t, item)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <RecentTimeline checkIns={items} />

      {items.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{t("empty.checkins")}</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="overflow-x-auto rounded-md border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("table.status")}</TableHead>
                <TableHead>{t("table.environment")}</TableHead>
                <TableHead>{t("table.duration")}</TableHead>
                <TableHead>{t("table.expected")}</TableHead>
                <TableHead>{t("table.received")}</TableHead>
                <TableHead>{t("table.trace")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>
                    <Badge variant={checkInVariant(item.status)}>
                      {checkInStatusLabel(t, item.status)}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <span className="text-xs">{item.environment}</span>
                  </TableCell>
                  <TableCell>
                    <span className="font-mono text-xs text-muted-foreground">
                      {Option.match(item.duration_ms, {
                        onNone: () => "—",
                        onSome: formatDurationMs,
                      })}
                    </span>
                  </TableCell>
                  <TableCell>
                    <span className="text-xs text-muted-foreground">
                      {Option.match(item.expected_time, {
                        onNone: () => "—",
                        onSome: (ts) => formatTime(ts, i18n.language),
                      })}
                    </span>
                  </TableCell>
                  <TableCell>
                    <span className="text-xs text-muted-foreground">
                      {formatTime(item.date_added, i18n.language)}
                    </span>
                  </TableCell>
                  <TableCell>
                    {Option.match(item.trace_id, {
                      onNone: () => <span className="text-xs text-muted-foreground">—</span>,
                      onSome: (traceId) => (
                        <Link
                          to="/traces/$traceId"
                          params={{ traceId }}
                          search={{ projectId }}
                          className="font-mono text-xs hover:underline"
                        >
                          {traceId.slice(0, 8)}
                        </Link>
                      ),
                    })}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <LoadMoreButton
        hasNextPage={query.hasNextPage}
        isFetchingNextPage={query.isFetchingNextPage}
        onLoadMore={() => {
          void query.fetchNextPage()
        }}
      />
    </div>
  )
}

function IncidentsTab({
  projectId,
  monitor,
  environment,
}: {
  readonly projectId: ProjectId
  readonly monitor: CronMonitor
  readonly environment?: string
}) {
  const { t, i18n } = useTranslation("monitors")
  const query = useInfiniteQuery(monitorQueries.incidents(projectId, monitor.id, environment))
  const items = query.data?.pages.flatMap((page) => page.incidents) ?? []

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
              <TableHead>{t("table.environment")}</TableHead>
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
                  <TableCell>
                    <span className="text-xs">{item.environment}</span>
                  </TableCell>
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
        hasNextPage={query.hasNextPage}
        isFetchingNextPage={query.isFetchingNextPage}
        onLoadMore={() => {
          void query.fetchNextPage()
        }}
      />
    </div>
  )
}

function DeliveriesTab({
  projectId,
  monitor,
}: {
  readonly projectId: ProjectId
  readonly monitor: CronMonitor
}) {
  const { t, i18n } = useTranslation("monitors")
  const query = useQuery(monitorQueries.deliveries(projectId, monitor.id))
  const items = query.data ?? []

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

export function CronMonitorDetailView({
  projectId,
  monitor,
  canWrite,
}: {
  readonly projectId: ProjectId
  readonly monitor: CronMonitor
  readonly canWrite: boolean
}) {
  const { t } = useTranslation("monitors")
  const [environment, setEnvironment] = useState<string | undefined>(undefined)
  const [status, setStatus] = useState<CheckInStatus | undefined>(undefined)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span className="font-mono text-foreground">{monitor.slug}</span>
        <span>·</span>
        <span>{monitor.config.timezone}</span>
        <span>·</span>
        <span>
          {t("detail.configSummary", {
            margin: monitor.config.checkin_margin,
            runtime: monitor.config.max_runtime,
            fail: monitor.config.failure_issue_threshold,
            recover: monitor.config.recovery_threshold,
          })}
        </span>
      </div>

      <EnvironmentCards projectId={projectId} monitor={monitor} canWrite={canWrite} />

      <Tabs defaultValue="checkins">
        <TabsList>
          <TabsTrigger value="checkins">{t("detail.tabs.checkins")}</TabsTrigger>
          <TabsTrigger value="incidents">{t("detail.tabs.incidents")}</TabsTrigger>
          <TabsTrigger value="deliveries">{t("detail.tabs.deliveries")}</TabsTrigger>
          <TabsTrigger value="setup">{t("detail.tabs.setup")}</TabsTrigger>
        </TabsList>
        <TabsContent value="checkins">
          <CheckInsTab
            projectId={projectId}
            monitor={monitor}
            {...(environment !== undefined ? { environment } : {})}
            {...(status !== undefined ? { status } : {})}
            onEnvironmentChange={setEnvironment}
            onStatusChange={setStatus}
          />
        </TabsContent>
        <TabsContent value="incidents">
          <IncidentsTab
            projectId={projectId}
            monitor={monitor}
            {...(environment !== undefined ? { environment } : {})}
          />
        </TabsContent>
        <TabsContent value="deliveries">
          <DeliveriesTab projectId={projectId} monitor={monitor} />
        </TabsContent>
        <TabsContent value="setup">
          <CronMonitorSetupCard projectId={projectId} monitor={monitor} />
        </TabsContent>
      </Tabs>
    </div>
  )
}
