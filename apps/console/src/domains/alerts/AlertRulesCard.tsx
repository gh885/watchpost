import { IconDelete } from "@sentry/icons/delete"
import type { AlertRuleView } from "@watchpost/contract"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

import { formatTime } from "#/shared/format.ts"
import { SettingsCard } from "#/shared/ui/SettingsCard.tsx"
import { Badge } from "@/components/ui/badge.tsx"
import { Button } from "@/components/ui/button.tsx"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"
import { Switch } from "@/components/ui/switch.tsx"

import { alertActionsSummary, alertConditionLabel, alertDurationLabel } from "./alert-labels.ts"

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
                  <Badge variant="outline">
                    {Option.getOrElse(rule.environment, () => t("alerts.rules.allEnvironments"))}
                  </Badge>
                  {!rule.enabled && <Badge variant="outline">{t("alerts.rules.disabled")}</Badge>}
                  {rule.actions.length === 0 && (
                    <Badge variant="outline">{t("alerts.rules.noAction")}</Badge>
                  )}
                </div>
                <span className="text-xs text-muted-foreground">
                  {rule.condition.type === "event_frequency"
                    ? t("alerts.condition.frequencySummary", {
                        count: rule.condition.threshold,
                        window: alertDurationLabel(t, "window", rule.condition.window_seconds),
                      })
                    : alertConditionLabel(t, rule.condition.type)}
                  {" · "}
                  {rule.throttleSeconds === 0
                    ? t("alerts.throttle.none")
                    : t("alerts.rules.throttleSummary", {
                        value: alertDurationLabel(t, "throttle", rule.throttleSeconds),
                      })}
                  {" · "}
                  {alertActionsSummary(t, rule.actions)}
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
