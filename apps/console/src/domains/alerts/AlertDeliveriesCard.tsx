import { useSuspenseQuery } from "@tanstack/react-query"
import {
  DELIVERY_STATE_VALUES,
  type DeliveryState,
  type DeliveryView,
  type ProjectId,
} from "@watchpost/contract"
import { Option } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { formatTime } from "#/shared/format.ts"
import { mutationToast } from "#/shared/query/mutations.ts"
import { AsyncBoundary } from "#/shared/query/QueryFeedback.tsx"
import { SettingsCard } from "@/components/settings-card.tsx"
import { Badge } from "@/components/ui/badge.tsx"
import { Button } from "@/components/ui/button.tsx"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select.tsx"
import { Skeleton } from "@/components/ui/skeleton.tsx"

import {
  ALERT_DELIVERY_STATE_VARIANT,
  alertActionChannelLabel,
  alertActionTargetText,
  alertDeliveryStateLabel,
} from "./alert-labels.ts"
import { alertQueries, useRetryAlertDelivery } from "./queries.ts"

const CARD_SKELETON = (
  <div className="p-4">
    <Skeleton className="h-16 w-full" />
  </div>
)

type StateFilter = DeliveryState | "all"

const parseFilter = (value: string | null): StateFilter => {
  if (value === "all" || value === null) return "all"
  return DELIVERY_STATE_VALUES.find((candidate) => candidate === value) ?? "all"
}

export function AlertDeliveriesCard({
  projectId,
  canAdmin,
}: {
  readonly projectId: ProjectId
  readonly canAdmin: boolean
}) {
  const { t } = useTranslation("settings")
  const [state, setState] = useState<StateFilter>("all")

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
              {state === "all" ? t("alerts.delivery.state.all") : alertDeliveryStateLabel(t, state)}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("alerts.delivery.state.all")}</SelectItem>
            {DELIVERY_STATE_VALUES.map((value) => (
              <SelectItem key={value} value={value}>
                {alertDeliveryStateLabel(t, value)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      }
    >
      <AsyncBoundary resetKey={`${projectId}:${state}`} pendingFallback={CARD_SKELETON}>
        <AlertDeliveriesList
          projectId={projectId}
          canAdmin={canAdmin}
          state={state === "all" ? undefined : state}
        />
      </AsyncBoundary>
    </SettingsCard>
  )
}

function AlertDeliveriesList({
  projectId,
  canAdmin,
  state,
}: {
  readonly projectId: ProjectId
  readonly canAdmin: boolean
  readonly state?: DeliveryState | undefined
}) {
  const { t, i18n } = useTranslation("settings")
  const deliveries = useSuspenseQuery(alertQueries.deliveries(projectId, state))
  const retry = useRetryAlertDelivery(projectId)

  if (deliveries.data.deliveries.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>{t("alerts.delivery.empty")}</EmptyTitle>
          <EmptyDescription>{t("alerts.delivery.emptyDescription")}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <ul className="divide-y">
      {deliveries.data.deliveries.map((delivery) => (
        <DeliveryRow
          key={delivery.id}
          delivery={delivery}
          canAdmin={canAdmin}
          busy={retry.isPending}
          language={i18n.language}
          onRetry={() => {
            retry.mutate(
              delivery.id,
              mutationToast({
                success: t("alerts.delivery.retried"),
                error: t("alerts.delivery.retryFailed"),
              }),
            )
          }}
        />
      ))}
    </ul>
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
          <Badge variant={ALERT_DELIVERY_STATE_VARIANT[delivery.state]}>
            {alertDeliveryStateLabel(t, delivery.state)}
          </Badge>
          <Badge variant="outline">{alertActionChannelLabel(t, delivery.target.type)}</Badge>
          <span className="truncate text-sm font-medium">{delivery.ruleName}</span>
          <span className="truncate font-mono text-xs text-muted-foreground">
            {alertActionTargetText(delivery.target)}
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
