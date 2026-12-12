import { useTranslation } from "react-i18next"
import { useState } from "react"
import type { TFunction } from "i18next"
import { Option } from "effect"
import type { DeliveryView } from "@watchpost/contract"

import {
  Badge,
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
} from "@/index.ts"

import { QueryState } from "#/shared/query/QueryState.tsx"
import { formatTime } from "#/shared/lib/time.ts"
import { SettingsCard } from "#/domains/settings/SettingsCard.tsx"
import { useAlertDeliveries, useRetryAlertDelivery, type DeliveryState } from "./queries.ts"

const STATE_VALUES = ["pending", "processing", "delivered", "failed"] as const

type StateFilter = DeliveryState | "all"

const parseFilter = (value: string | null): StateFilter => {
  if (value === "all" || value === null) return "all"
  return STATE_VALUES.find((candidate) => candidate === value) ?? "all"
}

const stateLabel = (t: TFunction<"settings">, state: DeliveryState) => {
  const labels = {
    pending: t("alerts.delivery.state.pending"),
    processing: t("alerts.delivery.state.processing"),
    delivered: t("alerts.delivery.state.delivered"),
    failed: t("alerts.delivery.state.failed"),
  } satisfies Record<DeliveryState, string>
  return labels[state]
}

const variantOf = (state: DeliveryState) => {
  if (state === "delivered") return "default" as const
  if (state === "failed") return "destructive" as const
  return "outline" as const
}

export function AlertDeliveriesCard({
  projectId,
  canAdmin,
}: {
  readonly projectId: string
  readonly canAdmin: boolean
}) {
  const { t, i18n } = useTranslation("settings")
  const [state, setState] = useState<StateFilter>("all")
  const deliveries = useAlertDeliveries(projectId, state === "all" ? undefined : state)
  const retry = useRetryAlertDelivery(projectId)

  return (
    <SettingsCard
      title={t("alerts.delivery.title")}
      description={t("alerts.delivery.description")}
      action={
        <Select
          value={state}
          onValueChange={(value) => {
            setState(parseFilter(value))
          }}
        >
          <SelectTrigger aria-label={t("alerts.delivery.filter")} size="sm" className="w-36">
            <SelectValue>
              {state === "all" ? t("alerts.delivery.state.all") : stateLabel(t, state)}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("alerts.delivery.state.all")}</SelectItem>
            {STATE_VALUES.map((value) => (
              <SelectItem key={value} value={value}>
                {stateLabel(t, value)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      }
    >
      {deliveries.isPending ? (
        <div className="p-4">
          <Skeleton className="h-16 w-full" />
        </div>
      ) : deliveries.isError ? (
        <div className="p-4">
          <QueryState
            pending={false}
            error={deliveries.error}
            onRetry={() => {
              void deliveries.refetch()
            }}
          />
        </div>
      ) : deliveries.data.deliveries.length === 0 ? (
        <div className="p-4">
          <QueryState
            emptyTitle={t("alerts.delivery.empty")}
            emptyDescription={t("alerts.delivery.emptyDescription")}
          />
        </div>
      ) : (
        <ul className="divide-y">
          {deliveries.data.deliveries.map((delivery) => (
            <DeliveryRow
              key={delivery.id}
              delivery={delivery}
              canAdmin={canAdmin}
              busy={retry.isPending}
              language={i18n.language}
              onRetry={() => {
                retry.mutate(delivery.id)
              }}
            />
          ))}
        </ul>
      )}
    </SettingsCard>
  )
}

function DeliveryRow({
  delivery,
  canAdmin,
  busy,
  language,
  onRetry,
}: {
  readonly delivery: DeliveryView
  readonly canAdmin: boolean
  readonly busy: boolean
  readonly language: string
  readonly onRetry: () => void
}) {
  const { t } = useTranslation("settings")
  return (
    <li className="flex flex-wrap items-start gap-3 px-4 py-3">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={variantOf(delivery.state)}>{stateLabel(t, delivery.state)}</Badge>
          <span className="truncate text-sm font-medium">{delivery.ruleName}</span>
          <span className="truncate font-mono text-xs text-muted-foreground">
            {delivery.target.url}
          </span>
        </div>
        <span className="text-xs text-muted-foreground">
          {t("alerts.delivery.attempts", { count: delivery.attempts })}
          {" · "}
          {t("alerts.delivery.queuedAt", { time: formatTime(delivery.createdAt, language) })}
          {Option.isNone(delivery.deliveredAt)
            ? null
            : ` · ${t("alerts.delivery.deliveredAt", { time: formatTime(delivery.deliveredAt.value, language) })}`}
        </span>
        {Option.isNone(delivery.lastError) ? null : (
          <span className="truncate font-mono text-xs text-muted-foreground">
            {t("alerts.delivery.lastError", { error: delivery.lastError.value })}
          </span>
        )}
      </div>
      {delivery.state === "failed" ? (
        <div className="flex flex-none items-center gap-2">
          <Button variant="outline" size="sm" disabled={!canAdmin || busy} onClick={onRetry}>
            {t("alerts.delivery.retry")}
          </Button>
        </div>
      ) : null}
    </li>
  )
}
