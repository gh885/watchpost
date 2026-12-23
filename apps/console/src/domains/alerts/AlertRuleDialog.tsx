import {
  DEFAULT_ALERT_WINDOW_SECONDS,
  type AlertRuleView,
  type CreateAlertRuleArgs,
} from "@watchpost/contract"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

import { AppForm, useAppForm } from "@/components/form/form.tsx"
import type { SelectFieldOption } from "@/components/form/select-field.tsx"
import { Button } from "@/components/ui/button.tsx"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog.tsx"

import { alertRuleErrorLabel } from "./alert-labels.ts"
import {
  buildAlertRulePayload,
  MAX_ALERT_RULE_NAME_LENGTH,
  MAX_ENVIRONMENT_LENGTH,
  validateAlertEmails,
  validateAlertEnvironment,
  validateAlertRuleName,
  validateAlertThreshold,
  validateAlertThrottle,
  validateAlertWebhook,
  validateAlertWindow,
} from "./validation.ts"

export function AlertRuleDialog(p: {
  readonly existing?: AlertRuleView | undefined
  readonly onClose: () => void
  readonly onSubmit: (payload: CreateAlertRuleArgs["payload"]) => Promise<void>
}) {
  const { t } = useTranslation("settings")
  const { t: tc } = useTranslation("common")
  const { existing } = p
  const freq = existing?.condition.type === "event_frequency" ? existing.condition : undefined
  const existingWebhook = existing?.actions.find((action) => action.type === "webhook")?.url ?? ""
  const existingEmails =
    existing?.actions
      .filter((action) => action.type === "email")
      .map((action) => action.to)
      .join(", ") ?? ""
  const conditionOptions: readonly SelectFieldOption[] = [
    { value: "new_issue", label: t("alerts.condition.newIssue") },
    { value: "regression", label: t("alerts.condition.regression") },
    { value: "event_frequency", label: t("alerts.condition.frequency") },
  ]

  const form = useAppForm({
    defaultValues: {
      name: existing?.name ?? "",
      environment: existing === undefined ? "" : Option.getOrElse(existing.environment, () => ""),
      type: existing?.condition.type ?? "new_issue",
      threshold: String(freq?.threshold ?? 10),
      windowSeconds: String(freq?.window_seconds ?? DEFAULT_ALERT_WINDOW_SECONDS),
      throttleSeconds: String(existing?.throttleSeconds ?? 300),
      webhook: existingWebhook,
      emails: existingEmails,
      enabled: existing?.enabled ?? true,
    },
    onSubmit: async ({ value }) => {
      const payload = buildAlertRulePayload(value)
      if (payload === undefined) return
      await p.onSubmit(payload)
    },
  })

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
              onDynamic: ({ value }) => alertRuleErrorLabel(t, validateAlertRuleName(value)),
            }}
          >
            {(field) => (
              <field.TextField
                label={t("alerts.dialog.name")}
                maxLength={MAX_ALERT_RULE_NAME_LENGTH}
                required
              />
            )}
          </form.AppField>
          <form.AppField
            name="environment"
            validators={{
              onDynamic: ({ value }) => alertRuleErrorLabel(t, validateAlertEnvironment(value)),
            }}
          >
            {(field) => (
              <field.TextField
                label={t("alerts.dialog.environment")}
                description={t("alerts.dialog.environmentHint")}
                placeholder="production"
                maxLength={MAX_ENVIRONMENT_LENGTH}
                spellCheck={false}
              />
            )}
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
                    validators={{
                      onDynamic: ({ value }) =>
                        alertRuleErrorLabel(t, validateAlertThreshold(value)),
                    }}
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
                      onDynamic: ({ value }) => alertRuleErrorLabel(t, validateAlertWindow(value)),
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
          <form.AppField
            name="throttleSeconds"
            validators={{
              onDynamic: ({ value }) => alertRuleErrorLabel(t, validateAlertThrottle(value)),
            }}
          >
            {(field) => (
              <field.TextField
                label={t("alerts.dialog.throttle")}
                description={t("alerts.dialog.throttleHint")}
                inputMode="numeric"
              />
            )}
          </form.AppField>
          <form.AppField
            name="webhook"
            validators={{
              onDynamic: ({ value }) => alertRuleErrorLabel(t, validateAlertWebhook(value)),
            }}
          >
            {(field) => (
              <field.TextField
                label={t("alerts.dialog.webhook")}
                description={t("alerts.dialog.webhookHint")}
                placeholder="https://example.com/hook"
                spellCheck={false}
              />
            )}
          </form.AppField>
          <form.AppField
            name="emails"
            validators={{
              onDynamic: ({ value, fieldApi }) =>
                alertRuleErrorLabel(
                  t,
                  validateAlertEmails(value, fieldApi.form.getFieldValue("webhook").trim() !== ""),
                ),
            }}
          >
            {(field) => (
              <field.TextField
                label={t("alerts.dialog.emails")}
                description={t("alerts.dialog.emailsHint")}
                placeholder={t("alerts.dialog.emailsPlaceholder")}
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
