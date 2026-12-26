import {
  AlertConditionSchema,
  DEFAULT_ALERT_WINDOW_SECONDS,
  MAX_ALERT_RULE_NAME_LENGTH,
  MAX_ENVIRONMENT_LENGTH,
  type AlertRuleView,
  type CreateAlertRuleArgs,
} from "@watchpost/contract"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

import {
  alertEmailsFieldSchema,
  alertWebhookSchema,
  extractAlertActionFields,
} from "#/shared/alert-actions.ts"
import { FormDialog } from "#/shared/ui/FormDialog.tsx"
import { useAppForm } from "@/components/form/form.tsx"
import type { SelectFieldOption } from "@/components/form/select-field.tsx"

import { alertRuleFieldValidator } from "./alert-labels.ts"
import {
  alertEnvironmentSchema,
  alertRuleNameSchema,
  alertThresholdSchema,
  alertThrottleSchema,
  alertWindowSchema,
  buildAlertRulePayload,
} from "./validation.ts"

export function AlertRuleDialog(p: {
  readonly existing?: AlertRuleView | undefined
  readonly onClose: () => void
  readonly onSubmit: (payload: CreateAlertRuleArgs["payload"]) => Promise<void>
}) {
  const { t } = useTranslation("settings")
  const { existing } = p
  const freq =
    existing !== undefined && AlertConditionSchema.guards.event_frequency(existing.condition)
      ? existing.condition
      : undefined
  const { webhook: existingWebhook, emails: existingEmails } = extractAlertActionFields(
    existing?.actions,
  )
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
    <FormDialog
      title={existing === undefined ? t("alerts.dialog.createTitle") : t("alerts.dialog.editTitle")}
      description={t("alerts.dialog.description")}
      form={form}
      onClose={p.onClose}
      contentClassName="sm:max-w-lg"
      submitLabel={
        existing === undefined ? t("alerts.dialog.submitCreate") : t("alerts.dialog.submitSave")
      }
    >
      <form.AppField
        name="name"
        validators={{
          onDynamic: alertRuleFieldValidator(t, alertRuleNameSchema),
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
          onDynamic: alertRuleFieldValidator(t, alertEnvironmentSchema),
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
                  onDynamic: alertRuleFieldValidator(t, alertThresholdSchema),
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
                  onDynamic: alertRuleFieldValidator(t, alertWindowSchema),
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
          onDynamic: alertRuleFieldValidator(t, alertThrottleSchema),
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
          onDynamic: alertRuleFieldValidator(t, alertWebhookSchema),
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
      <form.Subscribe selector={(state) => state.values.webhook.trim() !== ""}>
        {(hasWebhook) => (
          <form.AppField
            name="emails"
            validators={{
              onDynamic: alertRuleFieldValidator(t, alertEmailsFieldSchema(hasWebhook)),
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
        )}
      </form.Subscribe>
      <form.AppField name="enabled">
        {(field) => <field.SwitchField label={t("alerts.dialog.enabled")} />}
      </form.AppField>
    </FormDialog>
  )
}
