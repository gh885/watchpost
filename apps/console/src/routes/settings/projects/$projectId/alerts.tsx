import { IconDelete } from "@sentry/icons/delete"
import { createFileRoute, Link } from "@tanstack/react-router"
import type { AlertRuleView, CreateAlertRuleArgs } from "@watchpost/contract"
import { Option } from "effect"
import type { TFunction } from "i18next"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { AlertDeliveriesCard } from "#/domains/alerts/AlertDeliveriesCard.tsx"
import {
  useAlertHits,
  useAlertRules,
  useCreateAlertRule,
  useDeleteAlertRule,
  useUpdateAlertRule,
} from "#/domains/alerts/queries.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import { SettingsCard, SettingsPage } from "#/domains/settings/SettingsCard.tsx"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { pageTitle } from "#/shared/lib/route.ts"
import { formatTime } from "#/shared/lib/time.ts"
import { QueryState } from "#/shared/query/QueryState.tsx"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Switch,
  toast,
} from "@/index.ts"

export const Route = createFileRoute("/settings/projects/$projectId/alerts")({
  head: ({ match }) => ({
    meta: [{ title: pageTitle(match.context.i18n, "settings:alerts.title") }],
  }),
  component: ProjectAlertsRoute,
})

type ConditionType = CreateAlertRuleArgs["payload"]["condition"]["type"]

const conditionLabel = (t: TFunction<"settings">, type: ConditionType) => {
  const labels = {
    new_issue: t("alerts.condition.newIssue"),
    regression: t("alerts.condition.regression"),
    event_frequency: t("alerts.condition.frequency"),
  } satisfies Record<ConditionType, string>
  return labels[type]
}

const throttleLabel = (t: TFunction<"settings">, seconds: number) => {
  const labels: Record<string, string> = {
    "0": t("alerts.throttle.none"),
    "300": t("alerts.throttle.5m"),
    "1800": t("alerts.throttle.30m"),
    "3600": t("alerts.throttle.1h"),
    "86400": t("alerts.throttle.1d"),
  }
  return labels[String(seconds)] ?? t("alerts.throttle.seconds", { count: seconds })
}

const windowLabel = (t: TFunction<"settings">, seconds: number) => {
  const labels: Record<string, string> = {
    "300": t("alerts.window.5m"),
    "900": t("alerts.window.15m"),
    "3600": t("alerts.window.1h"),
    "21600": t("alerts.window.6h"),
    "86400": t("alerts.window.1d"),
  }
  return labels[String(seconds)] ?? t("alerts.window.seconds", { count: seconds })
}

const conditionSummary = (t: TFunction<"settings">, rule: AlertRuleView) => {
  const condition = rule.condition
  if (condition.type !== "event_frequency") return conditionLabel(t, condition.type)
  return t("alerts.condition.frequencySummary", {
    count: condition.threshold,
    window: windowLabel(t, condition.window_seconds),
  })
}

type AlertDialogState =
  | { readonly kind: "idle" }
  | { readonly kind: "create" }
  | { readonly kind: "edit"; readonly rule: AlertRuleView }
  | { readonly kind: "delete"; readonly rule: AlertRuleView }

function ProjectAlertsRoute() {
  const { projectId } = Route.useParams()
  const { t, i18n } = useTranslation("settings")
  const { t: tc } = useTranslation("common")
  const projects = useProjects(projectId, { autoSelect: false })
  const project = projects.projects.find((candidate) => candidate.projectId === projectId)
  const canAdmin = project?.canAdmin ?? false
  const rules = useAlertRules(projectId)
  const hits = useAlertHits(projectId)
  const create = useCreateAlertRule(projectId)
  const update = useUpdateAlertRule(projectId)
  const remove = useDeleteAlertRule(projectId)
  const [dialog, setDialog] = useState<AlertDialogState>({ kind: "idle" })

  const toggle = (rule: AlertRuleView, enabled: boolean) => {
    update.mutate(
      {
        ruleId: rule.id,
        payload: {
          name: rule.name,
          condition: rule.condition,
          throttleSeconds: rule.throttleSeconds,
          enabled,
          actions: rule.actions,
        },
      },
      {
        onSuccess: () => {
          toast.add({ title: t("alerts.updated") })
        },
        onError: () => {
          toast.add({ title: t("alerts.updateFailed") })
        },
      },
    )
  }

  return (
    <>
      <PageHeader title={t("alerts.title")} />
      <SettingsPage>
        <SettingsCard
          title={t("alerts.rules.title")}
          description={t("alerts.rules.description")}
          action={
            <Button
              size="sm"
              disabled={!canAdmin}
              onClick={() => {
                setDialog({ kind: "create" })
              }}
            >
              {t("alerts.rules.create")}
            </Button>
          }
        >
          {rules.isPending ? (
            <div className="flex flex-col gap-2 p-4">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : rules.isError ? (
            <div className="p-4">
              <QueryState
                pending={false}
                error={rules.error}
                onRetry={() => {
                  void rules.refetch()
                }}
              />
            </div>
          ) : rules.data.rules.length === 0 ? (
            <div className="p-4">
              <QueryState
                emptyTitle={t("alerts.rules.empty")}
                emptyDescription={t("alerts.rules.emptyDescription")}
              />
            </div>
          ) : (
            <ul className="divide-y">
              {rules.data.rules.map((rule) => (
                <li key={rule.id} className="flex flex-wrap items-start gap-3 px-4 py-3">
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium">{rule.name}</span>
                      {rule.enabled ? null : (
                        <Badge variant="outline">{t("alerts.rules.disabled")}</Badge>
                      )}
                      {rule.actions.length === 0 ? (
                        <Badge variant="outline">{t("alerts.rules.noAction")}</Badge>
                      ) : null}
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {conditionSummary(t, rule)}
                      {" · "}
                      {rule.throttleSeconds === 0
                        ? t("alerts.throttle.none")
                        : t("alerts.rules.throttleSummary", {
                            value: throttleLabel(t, rule.throttleSeconds),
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
                      disabled={!canAdmin || update.isPending}
                      onCheckedChange={(checked) => {
                        toggle(rule, checked)
                      }}
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!canAdmin}
                      onClick={() => {
                        setDialog({ kind: "edit", rule })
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
                        setDialog({ kind: "delete", rule })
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

        <SettingsCard title={t("alerts.hits.title")} description={t("alerts.hits.description")}>
          {hits.isPending ? (
            <div className="p-4">
              <Skeleton className="h-16 w-full" />
            </div>
          ) : hits.isError ? (
            <div className="p-4">
              <QueryState
                pending={false}
                error={hits.error}
                onRetry={() => {
                  void hits.refetch()
                }}
              />
            </div>
          ) : hits.data.hits.length === 0 ? (
            <div className="p-4">
              <QueryState
                emptyTitle={t("alerts.hits.empty")}
                emptyDescription={t("alerts.hits.emptyDescription")}
              />
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="px-4 py-2 text-left font-medium">{t("alerts.hits.firedAt")}</th>
                  <th className="px-4 py-2 text-left font-medium">{t("alerts.hits.rule")}</th>
                  <th className="px-4 py-2 text-left font-medium">{t("alerts.hits.issue")}</th>
                  <th className="px-4 py-2 text-right font-medium">{t("alerts.hits.observed")}</th>
                </tr>
              </thead>
              <tbody>
                {hits.data.hits.map((hit) => (
                  <tr key={hit.id} className="border-b last:border-0">
                    <td className="px-4 py-2 whitespace-nowrap text-muted-foreground">
                      {formatTime(hit.firedAt, i18n.language)}
                    </td>
                    <td className="px-4 py-2">{hit.ruleName}</td>
                    <td className="px-4 py-2">
                      <Link
                        to="/issues/$issueId"
                        params={{ issueId: hit.issueId }}
                        search={{ projectId }}
                        className="underline-offset-2 hover:underline"
                      >
                        {hit.issueId.slice(0, 8)}
                      </Link>
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">{hit.observed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </SettingsCard>
        <AlertDeliveriesCard projectId={projectId} canAdmin={canAdmin} />
      </SettingsPage>

      <RuleDialog
        key={dialog.kind === "create" ? "new" : dialog.kind === "edit" ? dialog.rule.id : "closed"}
        rule={dialog.kind === "create" ? "new" : dialog.kind === "edit" ? dialog.rule : undefined}
        busy={create.isPending || update.isPending}
        onClose={() => {
          setDialog({ kind: "idle" })
        }}
        onSubmit={(payload) => {
          if (dialog.kind === "create") {
            create.mutate(payload, {
              onSuccess: () => {
                setDialog({ kind: "idle" })
                toast.add({ title: t("alerts.created") })
              },
              onError: () => {
                toast.add({ title: t("alerts.createFailed") })
              },
            })
            return
          }
          if (dialog.kind !== "edit") return
          update.mutate(
            { ruleId: dialog.rule.id, payload },
            {
              onSuccess: () => {
                setDialog({ kind: "idle" })
                toast.add({ title: t("alerts.updated") })
              },
              onError: () => {
                toast.add({ title: t("alerts.updateFailed") })
              },
            },
          )
        }}
      />

      <AlertDialog
        open={dialog.kind === "delete"}
        onOpenChange={(open) => {
          if (!open) setDialog({ kind: "idle" })
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("alerts.deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("alerts.deleteDescription")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tc("actions.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (dialog.kind !== "delete") return
                remove.mutate(dialog.rule.id, {
                  onSuccess: () => {
                    setDialog({ kind: "idle" })
                    toast.add({ title: t("alerts.deleted") })
                  },
                  onError: () => {
                    toast.add({ title: t("alerts.deleteFailed") })
                  },
                })
              }}
            >
              {t("alerts.rules.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

function RuleDialog({
  rule,
  busy,
  onClose,
  onSubmit,
}: {
  readonly rule: AlertRuleView | "new" | undefined
  readonly busy: boolean
  readonly onClose: () => void
  readonly onSubmit: (payload: CreateAlertRuleArgs["payload"]) => void
}) {
  const { t } = useTranslation("settings")
  const { t: tc } = useTranslation("common")
  const existing = rule === "new" ? undefined : rule
  const [name, setName] = useState(existing?.name ?? "")
  const [type, setType] = useState<ConditionType>(existing?.condition.type ?? "new_issue")
  const [threshold, setThreshold] = useState(
    String(existing?.condition.type === "event_frequency" ? existing.condition.threshold : 10),
  )
  const [windowSeconds, setWindowSeconds] = useState(
    String(
      existing?.condition.type === "event_frequency" ? existing.condition.window_seconds : 3600,
    ),
  )
  const [throttleSeconds, setThrottleSeconds] = useState(String(existing?.throttleSeconds ?? 300))
  const [webhook, setWebhook] = useState(() => existing?.actions[0]?.url ?? "")
  const [enabled, setEnabled] = useState(existing?.enabled ?? true)
  const thresholdValue = Number.parseInt(threshold, 10)
  const windowValue = Number.parseInt(windowSeconds, 10)
  const throttleValue = Number.parseInt(throttleSeconds, 10)
  const valid =
    name.trim().length > 0 &&
    Number.isFinite(throttleValue) &&
    throttleValue >= 0 &&
    (type !== "event_frequency" ||
      (Number.isFinite(thresholdValue) &&
        thresholdValue >= 0 &&
        Number.isFinite(windowValue) &&
        windowValue > 0))

  return (
    <Dialog
      open={rule !== undefined}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {existing === undefined ? t("alerts.dialog.createTitle") : t("alerts.dialog.editTitle")}
          </DialogTitle>
          <DialogDescription>{t("alerts.dialog.description")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="alert-name">{t("alerts.dialog.name")}</Label>
            <Input
              id="alert-name"
              value={name}
              onChange={(event) => {
                setName(event.target.value)
              }}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="alert-condition">{t("alerts.dialog.condition")}</Label>
            <Select
              value={type}
              onValueChange={(value) => {
                setType(value === "regression" || value === "event_frequency" ? value : "new_issue")
              }}
            >
              <SelectTrigger id="alert-condition">
                <SelectValue>{conditionLabel(t, type)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="new_issue">{t("alerts.condition.newIssue")}</SelectItem>
                <SelectItem value="regression">{t("alerts.condition.regression")}</SelectItem>
                <SelectItem value="event_frequency">{t("alerts.condition.frequency")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {type !== "event_frequency" ? null : (
            <div className="flex gap-3">
              <div className="flex flex-1 flex-col gap-2">
                <Label htmlFor="alert-threshold">{t("alerts.dialog.threshold")}</Label>
                <Input
                  id="alert-threshold"
                  inputMode="numeric"
                  value={threshold}
                  onChange={(event) => {
                    setThreshold(event.target.value)
                  }}
                />
              </div>
              <div className="flex flex-1 flex-col gap-2">
                <Label htmlFor="alert-window">{t("alerts.dialog.window")}</Label>
                <Input
                  id="alert-window"
                  inputMode="numeric"
                  value={windowSeconds}
                  onChange={(event) => {
                    setWindowSeconds(event.target.value)
                  }}
                />
                <p className="text-xs text-muted-foreground">{t("alerts.dialog.windowHint")}</p>
              </div>
            </div>
          )}
          <div className="flex flex-col gap-2">
            <Label htmlFor="alert-throttle">{t("alerts.dialog.throttle")}</Label>
            <Input
              id="alert-throttle"
              inputMode="numeric"
              value={throttleSeconds}
              onChange={(event) => {
                setThrottleSeconds(event.target.value)
              }}
            />
            <p className="text-xs text-muted-foreground">{t("alerts.dialog.throttleHint")}</p>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="alert-webhook">{t("alerts.dialog.webhook")}</Label>
            <Input
              id="alert-webhook"
              placeholder="https://example.com/hook"
              value={webhook}
              onChange={(event) => {
                setWebhook(event.target.value)
              }}
            />
            <p className="text-xs text-muted-foreground">{t("alerts.dialog.webhookHint")}</p>
          </div>
          <div className="flex items-center gap-2">
            <Switch
              id="alert-enabled"
              checked={enabled}
              onCheckedChange={(checked) => {
                setEnabled(checked)
              }}
            />
            <Label htmlFor="alert-enabled">{t("alerts.dialog.enabled")}</Label>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {tc("actions.cancel")}
          </Button>
          <Button
            disabled={!valid || busy}
            onClick={() => {
              const url = webhook.trim()
              onSubmit({
                name: name.trim(),
                condition:
                  type === "event_frequency"
                    ? {
                        type: "event_frequency",
                        threshold: thresholdValue,
                        window_seconds: windowValue,
                      }
                    : { type },
                throttleSeconds: throttleValue,
                enabled,
                actions: url === "" ? [] : [{ type: "webhook", url }],
              })
            }}
          >
            {existing === undefined
              ? t("alerts.dialog.submitCreate")
              : t("alerts.dialog.submitSave")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
