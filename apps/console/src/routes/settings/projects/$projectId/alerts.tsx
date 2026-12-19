import { IconDelete } from "@sentry/icons/delete"
import { createFileRoute, Link } from "@tanstack/react-router"
import type { AlertRuleView, CreateAlertRuleArgs } from "@watchpost/contract"
import { Option } from "effect"
import type { TFunction } from "i18next"
import { useMemo, useState } from "react"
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
  AppForm,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Skeleton,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  useAppForm,
  type SelectFieldOption,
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
              <Table data-density="compact">
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("alerts.hits.firedAt")}</TableHead>
                    <TableHead>{t("alerts.hits.rule")}</TableHead>
                    <TableHead>{t("alerts.hits.issue")}</TableHead>
                    <TableHead className="text-right">{t("alerts.hits.observed")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.hits.map((hit) => (
                    <TableRow key={hit.id}>
                      <TableCell data-tone="muted">
                        {formatTime(hit.firedAt, i18n.language)}
                      </TableCell>
                      <TableCell>{hit.ruleName}</TableCell>
                      <TableCell>
                        <Link
                          to="/issues/$issueId"
                          params={{ issueId: hit.issueId }}
                          search={{ projectId }}
                          className="underline-offset-2 hover:underline"
                        >
                          {hit.issueId.slice(0, 8)}
                        </Link>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{hit.observed}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </QueryBoundary>
        </SettingsCard>

        <AlertDeliveriesCard projectId={projectId} canAdmin={canAdmin} />
      </SettingsPage>

      {(dialog.kind === "create" || dialog.kind === "edit") && (
        <RuleDialog
          key={dialog.kind === "create" ? "new" : dialog.rule.id}
          {...(dialog.kind === "edit" ? { existing: dialog.rule } : {})}
          onClose={close}
          onSubmit={async (payload) => {
            try {
              if (dialog.kind === "create") {
                await create.mutateAsync(
                  payload,
                  mutationToast({
                    success: t("alerts.created"),
                    error: t("alerts.createFailed"),
                    onSuccess: close,
                  }),
                )
              } else {
                await update.mutateAsync(
                  { ruleId: dialog.rule.id, payload },
                  mutationToast({
                    success: t("alerts.updated"),
                    error: t("alerts.updateFailed"),
                    onSuccess: close,
                  }),
                )
              }
            } catch {
              return
            }
          }}
        />
      )}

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

const parseStrictInt = (raw: string) =>
  /^\d+$/.test(raw.trim()) ? Number.parseInt(raw.trim(), 10) : Number.NaN

function RuleDialog(p: {
  readonly existing?: AlertRuleView
  readonly onClose: () => void
  readonly onSubmit: (payload: CreateAlertRuleArgs["payload"]) => Promise<void>
}) {
  const { t } = useTranslation("settings")
  const { t: tc } = useTranslation("common")
  const { existing } = p
  const freq = existing?.condition.type === "event_frequency" ? existing.condition : undefined
  const conditionOptions = useMemo<readonly SelectFieldOption[]>(
    () => [
      { value: "new_issue", label: t("alerts.condition.newIssue") },
      { value: "regression", label: t("alerts.condition.regression") },
      { value: "event_frequency", label: t("alerts.condition.frequency") },
    ],
    [t],
  )

  const form = useAppForm({
    defaultValues: {
      name: existing?.name ?? "",
      type: existing?.condition.type ?? "new_issue",
      threshold: String(freq?.threshold ?? 10),
      windowSeconds: String(freq?.window_seconds ?? 3600),
      throttleSeconds: String(existing?.throttleSeconds ?? 300),
      webhook: existing?.actions[0]?.url ?? "",
      enabled: existing?.enabled ?? true,
    },
    onSubmit: async ({ value }) => {
      const url = value.webhook.trim()
      const condition: CreateAlertRuleArgs["payload"]["condition"] =
        value.type === "event_frequency"
          ? {
              type: "event_frequency",
              threshold: parseStrictInt(value.threshold),
              window_seconds: parseStrictInt(value.windowSeconds),
            }
          : { type: value.type }
      await p.onSubmit({
        name: value.name.trim(),
        condition,
        throttleSeconds: parseStrictInt(value.throttleSeconds),
        enabled: value.enabled,
        actions: url === "" ? [] : [{ type: "webhook", url }],
      })
    },
  })

  const validateNonNegativeInt = ({ value }: { readonly value: string }) => {
    const parsed = parseStrictInt(value)
    return Number.isFinite(parsed) && parsed >= 0
      ? undefined
      : t("alerts.dialog.nonNegativeInteger")
  }

  return (
    <Dialog
      open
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
        <AppForm form={form} className="flex flex-col gap-4">
          <form.AppField
            name="name"
            validators={{
              onDynamic: ({ value }) =>
                value.trim().length > 0 ? undefined : t("alerts.dialog.nameRequired"),
            }}
          >
            {(field) => <field.TextField label={t("alerts.dialog.name")} required />}
          </form.AppField>
          <form.AppField name="type">
            {(field) => (
              <field.SelectField label={t("alerts.dialog.condition")} options={conditionOptions} />
            )}
          </form.AppField>
          <form.Subscribe selector={(state) => state.values.type === "event_frequency"}>
            {(isFrequency) =>
              isFrequency ? (
                <div className="flex gap-3">
                  <form.AppField
                    name="threshold"
                    validators={{ onDynamic: validateNonNegativeInt }}
                  >
                    {(field) => (
                      <field.TextField
                        label={t("alerts.dialog.threshold")}
                        inputMode="numeric"
                        fieldClassName="flex-1"
                      />
                    )}
                  </form.AppField>
                  <form.AppField
                    name="windowSeconds"
                    validators={{
                      onDynamic: ({ value }) => {
                        const parsed = parseStrictInt(value)
                        return Number.isFinite(parsed) && parsed > 0
                          ? undefined
                          : t("alerts.dialog.positiveInteger")
                      },
                    }}
                  >
                    {(field) => (
                      <field.TextField
                        label={t("alerts.dialog.window")}
                        description={t("alerts.dialog.windowHint")}
                        inputMode="numeric"
                        fieldClassName="flex-1"
                      />
                    )}
                  </form.AppField>
                </div>
              ) : null
            }
          </form.Subscribe>
          <form.AppField name="throttleSeconds" validators={{ onDynamic: validateNonNegativeInt }}>
            {(field) => (
              <field.TextField
                label={t("alerts.dialog.throttle")}
                description={t("alerts.dialog.throttleHint")}
                inputMode="numeric"
              />
            )}
          </form.AppField>
          <form.AppField name="webhook">
            {(field) => (
              <field.TextField
                label={t("alerts.dialog.webhook")}
                description={t("alerts.dialog.webhookHint")}
                placeholder="https://example.com/hook"
                spellCheck={false}
              />
            )}
          </form.AppField>
          <form.AppField name="enabled">
            {(field) => <field.SwitchField label={t("alerts.dialog.enabled")} />}
          </form.AppField>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={p.onClose}>
              {tc("actions.cancel")}
            </Button>
            <form.SubmitButton>
              {existing === undefined
                ? t("alerts.dialog.submitCreate")
                : t("alerts.dialog.submitSave")}
            </form.SubmitButton>
          </DialogFooter>
        </AppForm>
      </DialogContent>
    </Dialog>
  )
}
