import { IconDelete } from "@sentry/icons/delete"
import type { AlertRuleView, CreateAlertRuleArgs } from "@watchpost/contract"
import { Option } from "effect"
import type { TFunction } from "i18next"
import { useTranslation } from "react-i18next"

import { SettingsCard } from "#/domains/settings/SettingsCard.tsx"
import { formatTime } from "#/shared/lib/format.ts"
import { Badge, Button, Empty, EmptyDescription, EmptyHeader, EmptyTitle, Switch } from "@/index.ts"

type ConditionType = CreateAlertRuleArgs["payload"]["condition"]["type"]

const conditionLabel = (t: TFunction<"settings">, type: ConditionType): string => {
  switch (type) {
    case "new_issue":
      return t("alerts.condition.newIssue")
    case "regression":
      return t("alerts.condition.regression")
    case "event_frequency":
      return t("alerts.condition.frequency")
    default:
      return type satisfies never
  }
}

const durationLabel = (t: TFunction<"settings">, kind: "throttle" | "window", seconds: number) => {
  if (kind === "throttle") {
    switch (seconds) {
      case 0:
        return t("alerts.throttle.none")
      case 300:
        return t("alerts.throttle.5m")
      case 1800:
        return t("alerts.throttle.30m")
      case 3600:
        return t("alerts.throttle.1h")
      case 86400:
        return t("alerts.throttle.1d")
      default:
        return t("alerts.throttle.seconds", { count: seconds })
    }
  }
  switch (seconds) {
    case 300:
      return t("alerts.window.5m")
    case 900:
      return t("alerts.window.15m")
    case 3600:
      return t("alerts.window.1h")
    case 21600:
      return t("alerts.window.6h")
    case 86400:
      return t("alerts.window.1d")
    default:
      return t("alerts.window.seconds", { count: seconds })
  }
}

export function AlertRulesCard({
  rules,
  canAdmin,
  busy,
  onCreate,
  onToggle,
  onEdit,
  onDelete,
}: {
  readonly rules: readonly AlertRuleView[]
  readonly canAdmin: boolean
  readonly busy: boolean
  readonly onCreate: () => void
  readonly onToggle: (rule: AlertRuleView, enabled: boolean) => void
  readonly onEdit: (rule: AlertRuleView) => void
  readonly onDelete: (rule: AlertRuleView) => void
}) {
  const { t, i18n } = useTranslation("settings")
  const { t: tc } = useTranslation("common")

  return (
    <SettingsCard
      title={t("alerts.rules.title")}
      description={t("alerts.rules.description")}
      action={
        <Button size="sm" disabled={!canAdmin} onClick={onCreate}>
          {t("alerts.rules.create")}
        </Button>
      }
    >
      {rules.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{t("alerts.rules.empty")}</EmptyTitle>
            <EmptyDescription>{t("alerts.rules.emptyDescription")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="divide-y">
          {rules.map((rule) => (
            <li key={rule.id} className="flex flex-wrap items-start gap-3 px-4 py-3">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-sm font-medium">{rule.name}</span>
                  {!rule.enabled && <Badge variant="outline">{t("alerts.rules.disabled")}</Badge>}
                  {rule.actions.length === 0 && (
                    <Badge variant="outline">{t("alerts.rules.noAction")}</Badge>
                  )}
                </div>
                <span className="text-xs text-muted-foreground">
                  {rule.condition.type === "event_frequency"
                    ? t("alerts.condition.frequencySummary", {
                        count: rule.condition.threshold,
                        window: durationLabel(t, "window", rule.condition.window_seconds),
                      })
                    : conditionLabel(t, rule.condition.type)}
                  {" · "}
                  {rule.throttleSeconds === 0
                    ? t("alerts.throttle.none")
                    : t("alerts.rules.throttleSummary", {
                        value: durationLabel(t, "throttle", rule.throttleSeconds),
                      })}
                  {" · "}
                  {rule.actions.length === 0
                    ? t("alerts.rules.actionsNone")
                    : t("alerts.rules.actionsWebhook", { count: rule.actions.length })}
                </span>
                <span className="text-xs text-muted-foreground">
                  {Option.match(rule.lastFiredAt, {
                    onNone: () => t("alerts.rules.neverFired"),
                    onSome: (firedAt) =>
                      `${t("alerts.rules.hitsLabel", { count: rule.hits })} · ${t("alerts.rules.lastFired", { time: formatTime(firedAt, i18n.language) })}`,
                  })}
                </span>
              </div>
              <div className="flex flex-none items-center gap-2">
                <Switch
                  aria-label={t("alerts.rules.toggle")}
                  checked={rule.enabled}
                  disabled={!canAdmin || busy}
                  onCheckedChange={(enabled) => {
                    onToggle(rule, enabled)
                  }}
                />
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!canAdmin}
                  onClick={() => {
                    onEdit(rule)
                  }}
                >
                  {tc("actions.edit")}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={t("alerts.rules.delete")}
                  disabled={!canAdmin}
                  onClick={() => {
                    onDelete(rule)
                  }}
                >
                  <IconDelete aria-hidden="true" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </SettingsCard>
  )
}
