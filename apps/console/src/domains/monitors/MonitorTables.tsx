import { IconDelete } from "@sentry/icons/delete"
import type { UseInfiniteQueryResult, UseQueryResult } from "@tanstack/react-query"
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
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { formatRelativeTime, formatTime } from "#/shared/format.ts"
import { LoadMoreButton, QueryFallback, RefetchErrorBanner } from "#/shared/query/QueryFeedback.tsx"
import { Badge } from "@/components/ui/badge.tsx"
import { Button } from "@/components/ui/button.tsx"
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
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip.tsx"

import { deliveryEventLabel, deliveryStateLabel } from "./labels.ts"

export const monitorHealthVariant = (
  status: CronEnvStatus | UptimeHealthStatus,
): "destructive" | "secondary" | "outline" => {
  if (status === "error" || status === "failed") return "destructive"
  if (status === "ok") return "secondary"
  return "outline"
}

export function MonitorFilterSelect<T extends string>({
  value,
  onChange,
  options,
  labelOf,
  placeholder,
  width = "w-40",
}: {
  readonly value: T | undefined
  readonly onChange: (value: T | undefined) => void
  readonly options: readonly T[]
  readonly labelOf: (value: T) => string
  readonly placeholder: string
  readonly width?: string
}) {
  return (
    <Select<T>
      value={value ?? null}
      onValueChange={(next) => {
        onChange(next ?? undefined)
      }}
    >
      <SelectTrigger className={width}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={null}>{placeholder}</SelectItem>
        {options.map((item) => (
          <SelectItem key={item} value={item}>
            {labelOf(item)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export function MonitorTable({
  headers,
  children,
}: {
  readonly headers: readonly string[]
  readonly children: ReactNode
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          {headers.map((header) => (
            <TableHead key={header}>{header}</TableHead>
          ))}
          <TableHead className="w-28" />
        </TableRow>
      </TableHeader>
      <TableBody>{children}</TableBody>
    </Table>
  )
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
  query,
}: {
  readonly query: UseQueryResult<readonly MonitorDeliveryRecord[], unknown>
}) {
  const { t, i18n } = useTranslation("monitors")
  if (query.data === undefined) return <QueryFallback query={query} />
  const items = query.data
  return (
    <>
      {query.isRefetchError && <RefetchErrorBanner onRetry={() => query.refetch()} />}
      {items.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{t("empty.deliveries")}</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : (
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
                    <Badge
                      variant={item.event === "incident_resolved" ? "secondary" : "destructive"}
                    >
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
      )}
    </>
  )
}

export function MonitorIncidentsTable({
  query,
}: {
  readonly query: UseInfiniteQueryResult<readonly (CronIncident | UptimeIncident)[], unknown>
}) {
  const { t, i18n } = useTranslation("monitors")
  const first = query.data?.[0]
  const showEnvironment = first !== undefined && "environment" in first
  return (
    <MonitorHistory query={query} emptyTitle={t("empty.incidents")}>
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
            {query.data?.map((item) => {
              const isResolved = Option.isSome(item.resolved_at)
              return (
                <TableRow key={item.id}>
                  <TableCell>
                    <Badge variant={isResolved ? "secondary" : "destructive"}>
                      {isResolved ? t("status.resolved") : t("status.open")}
                    </Badge>
                  </TableCell>
                  {"environment" in item && (
                    <TableCell>
                      <span className="text-xs">{item.environment}</span>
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
    </MonitorHistory>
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
  onEdit,
  onDelete,
}: {
  readonly canWrite: boolean
  readonly onEdit: () => void
  readonly onDelete: () => void
}) {
  const { t } = useTranslation("monitors")
  return (
    <TableCell>
      <div className="flex items-center justify-end gap-1">
        <Button variant="outline" size="sm" disabled={!canWrite} onClick={onEdit}>
          {t("actions.edit")}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("actions.delete")}
          disabled={!canWrite}
          onClick={onDelete}
        >
          <IconDelete aria-hidden="true" />
        </Button>
      </div>
    </TableCell>
  )
}

export function MonitorHistory({
  query,
  emptyTitle,
  children,
}: {
  readonly query: UseInfiniteQueryResult<readonly unknown[], unknown>
  readonly emptyTitle: string
  readonly children: ReactNode
}) {
  const { t } = useTranslation("monitors")
  if (query.data === undefined) return <QueryFallback query={query} />
  return (
    <div className="flex flex-col gap-3">
      {query.isRefetchError && <RefetchErrorBanner onRetry={() => query.refetch()} />}
      {query.data.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{emptyTitle}</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : (
        children
      )}
      {query.isFetchNextPageError ? (
        <RefetchErrorBanner onRetry={() => query.fetchNextPage()} />
      ) : (
        <LoadMoreButton query={query} label={t("actions.loadMore")} />
      )}
    </div>
  )
}
