import { IconDelete } from "@sentry/icons/delete"
import { createFileRoute, Link } from "@tanstack/react-router"
import type { AlertRuleView, CreateAlertRuleArgs } from "@watchpost/contract"
import { cn } from "cn"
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
import { mutationToast } from "#/shared/query/mutations.ts"
import { QueryBoundary } from "#/shared/query/QueryState.tsx"
import { ConfirmDialog } from "#/shared/ui/ConfirmDialog.tsx"
import {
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
} from "@/index.ts"

export const Route = createFileRoute("/settings/projects/$projectId/alerts")({
  head: ({ match }) => ({
    meta: [{ title: pageTitle(match.context.i18n, "settings:alerts.title") }],
  }),
  component: ProjectAlertsRoute,
})

type ConditionType = CreateAlertRuleArgs["payload"]["condition"]["type"]
type AlertDialogState =
  | { readonly kind: "idle" }
  | { readonly kind: "create" }
  | { readonly kind: "edit" | "delete"; readonly rule: AlertRuleView }

const conditionLabel = (t: TFunction<"settings">, type: ConditionType) =>
  ({
    new_issue: t("alerts.condition.newIssue"),
    regression: t("alerts.condition.regression"),
    event_frequency: t("alerts.condition.frequency"),
  })[type]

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

const CARD_SKELETON = (
  <div className="p-4">
    <Skeleton className="h-16 w-full" />
  </div>
)

function ProjectAlertsRoute() {
  const { projectId } = Route.useParams()
  const { t, i18n } = useTranslation("settings")
  const { t: tc } = useTranslation("common")
  const canAdmin = useProjects(projectId).project?.canAdmin ?? false
  const rules = useAlertRules(projectId)
  const hits = useAlertHits(projectId)
  const create = useCreateAlertRule(projectId)
  const update = useUpdateAlertRule(projectId)
  const remove = useDeleteAlertRule(projectId)
  const [dialog, setDialog] = useState<AlertDialogState>({ kind: "idle" })
  const close = () => {
    setDialog({ kind: "idle" })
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
          <QueryBoundary
            query={rules}
            isEmpty={(d) => d.rules.length === 0}
            emptyTitle={t("alerts.rules.empty")}
            emptyDescription={t("alerts.rules.emptyDescription")}
            pendingFallback={
              <div className="flex flex-col gap-2 p-4">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            }
          >
            {(data) => (
              <ul className="divide-y">
                {data.rules.map((rule) => (
                  <li key={rule.id} className="flex flex-wrap items-start gap-3 px-4 py-3">
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-medium">{rule.name}</span>
                        {!rule.enabled && (
                          <Badge variant="outline">{t("alerts.rules.disabled")}</Badge>
                        )}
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
                        disabled={!canAdmin || update.isPending}
                        onCheckedChange={(enabled) => {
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
                            mutationToast({
                              success: t("alerts.updated"),
                              error: t("alerts.updateFailed"),
                            }),
                          )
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
          </QueryBoundary>
        </SettingsCard>

        <SettingsCard title={t("alerts.hits.title")} description={t("alerts.hits.description")}>
          <QueryBoundary
            query={hits}
            isEmpty={(d) => d.hits.length === 0}
            emptyTitle={t("alerts.hits.empty")}
            emptyDescription={t("alerts.hits.emptyDescription")}
            pendingFallback={CARD_SKELETON}
          >
            {(data) => (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-xs text-muted-foreground">
                    {[
                      [t("alerts.hits.firedAt"), "text-left"],
                      [t("alerts.hits.rule"), "text-left"],
                      [t("alerts.hits.issue"), "text-left"],
                      [t("alerts.hits.observed"), "text-right"],
                    ].map(([label, align]) => (
                      <th key={label} className={cn("px-4 py-2 font-medium", align)}>
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.hits.map((hit) => (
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
          </QueryBoundary>
        </SettingsCard>

        <AlertDeliveriesCard projectId={projectId} canAdmin={canAdmin} />
      </SettingsPage>

      <RuleDialog
        key={dialog.kind === "create" ? "new" : dialog.kind === "edit" ? dialog.rule.id : "closed"}
        rule={dialog.kind === "create" ? "new" : dialog.kind === "edit" ? dialog.rule : undefined}
        busy={create.isPending || update.isPending}
        onClose={close}
        onSubmit={(payload) => {
          if (dialog.kind === "create") {
            create.mutate(
              payload,
              mutationToast({
                success: t("alerts.created"),
                error: t("alerts.createFailed"),
                onSuccess: close,
              }),
            )
          } else if (dialog.kind === "edit") {
            update.mutate(
              { ruleId: dialog.rule.id, payload },
              mutationToast({
                success: t("alerts.updated"),
                error: t("alerts.updateFailed"),
                onSuccess: close,
              }),
            )
          }
        }}
      />

      <ConfirmDialog
        open={dialog.kind === "delete"}
        onOpenChange={(open) => {
          if (!open) close()
        }}
        title={t("alerts.deleteTitle")}
        description={t("alerts.deleteDescription")}
        confirmLabel={t("alerts.rules.delete")}
        pending={remove.isPending}
        onConfirm={() => {
          if (dialog.kind === "delete") {
            remove.mutate(
              dialog.rule.id,
              mutationToast({
                success: t("alerts.deleted"),
                error: t("alerts.deleteFailed"),
                onSuccess: close,
              }),
            )
          }
        }}
      />
    </>
  )
}

function RuleDialog(p: {
  readonly rule: AlertRuleView | "new" | undefined
  readonly busy: boolean
  readonly onClose: () => void
  readonly onSubmit: (payload: CreateAlertRuleArgs["payload"]) => void
}) {
  const { t } = useTranslation("settings")
  const { t: tc } = useTranslation("common")
  const existing = p.rule === "new" ? undefined : p.rule
  const freq = existing?.condition.type === "event_frequency" ? existing.condition : undefined
  const [form, setForm] = useState({
    name: existing?.name ?? "",
    type: existing?.condition.type ?? "new_issue",
    threshold: String(freq?.threshold ?? 10),
    windowSeconds: String(freq?.window_seconds ?? 3600),
    throttleSeconds: String(existing?.throttleSeconds ?? 300),
    webhook: existing?.actions[0]?.url ?? "",
    enabled: existing?.enabled ?? true,
  })
  const patch = (next: Partial<typeof form>) => {
    setForm((prev) => ({ ...prev, ...next }))
  }
  const thresholdValue = Number.parseInt(form.threshold, 10)
  const windowValue = Number.parseInt(form.windowSeconds, 10)
  const throttleValue = Number.parseInt(form.throttleSeconds, 10)
  const valid =
    form.name.trim().length > 0 &&
    Number.isFinite(throttleValue) &&
    throttleValue >= 0 &&
    (form.type !== "event_frequency" ||
      (Number.isFinite(thresholdValue) &&
        thresholdValue >= 0 &&
        Number.isFinite(windowValue) &&
        windowValue > 0))

  const field = (
    id: string,
    label: string,
    key: "name" | "threshold" | "windowSeconds" | "throttleSeconds" | "webhook",
    opts?: {
      readonly hint?: string
      readonly placeholder?: string
      readonly numeric?: boolean
      readonly className?: string
    },
  ) => (
    <div className={cn("flex flex-col gap-2", opts?.className)}>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        inputMode={opts?.numeric === true ? "numeric" : undefined}
        placeholder={opts?.placeholder}
        value={form[key]}
        onChange={(e) => {
          patch({ [key]: e.target.value })
        }}
      />
      {opts?.hint !== undefined && <p className="text-xs text-muted-foreground">{opts.hint}</p>}
    </div>
  )

  return (
    <Dialog
      open={p.rule !== undefined}
      onOpenChange={(open) => {
        if (!open) p.onClose()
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
          {field("alert-name", t("alerts.dialog.name"), "name")}
          <div className="flex flex-col gap-2">
            <Label htmlFor="alert-condition">{t("alerts.dialog.condition")}</Label>
            <Select
              value={form.type}
              onValueChange={(v) => {
                patch({ type: v === "regression" || v === "event_frequency" ? v : "new_issue" })
              }}
            >
              <SelectTrigger id="alert-condition">
                <SelectValue>{conditionLabel(t, form.type)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="new_issue">{t("alerts.condition.newIssue")}</SelectItem>
                <SelectItem value="regression">{t("alerts.condition.regression")}</SelectItem>
                <SelectItem value="event_frequency">{t("alerts.condition.frequency")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {form.type === "event_frequency" && (
            <div className="flex gap-3">
              {field("alert-threshold", t("alerts.dialog.threshold"), "threshold", {
                numeric: true,
                className: "flex-1",
              })}
              {field("alert-window", t("alerts.dialog.window"), "windowSeconds", {
                hint: t("alerts.dialog.windowHint"),
                numeric: true,
                className: "flex-1",
              })}
            </div>
          )}
          {field("alert-throttle", t("alerts.dialog.throttle"), "throttleSeconds", {
            hint: t("alerts.dialog.throttleHint"),
            numeric: true,
          })}
          {field("alert-webhook", t("alerts.dialog.webhook"), "webhook", {
            placeholder: "https://example.com/hook",
            hint: t("alerts.dialog.webhookHint"),
          })}
          <div className="flex items-center gap-2">
            <Switch
              id="alert-enabled"
              checked={form.enabled}
              onCheckedChange={(enabled) => {
                patch({ enabled })
              }}
            />
            <Label htmlFor="alert-enabled">{t("alerts.dialog.enabled")}</Label>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={p.onClose}>
            {tc("actions.cancel")}
          </Button>
          <Button
            disabled={!valid || p.busy}
            onClick={() => {
              const url = form.webhook.trim()
              p.onSubmit({
                name: form.name.trim(),
                condition:
                  form.type === "event_frequency"
                    ? {
                        type: "event_frequency",
                        threshold: thresholdValue,
                        window_seconds: windowValue,
                      }
                    : { type: form.type },
                throttleSeconds: throttleValue,
                enabled: form.enabled,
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
