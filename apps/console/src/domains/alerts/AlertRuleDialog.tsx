import {
  AlertConditionSchema,
  DEFAULT_ALERT_THROTTLE_SECONDS,
  DEFAULT_ALERT_WINDOW_SECONDS,
  MAX_ALERT_RULE_NAME_LENGTH,
  MAX_ENVIRONMENT_LENGTH,
  type AlertRuleView,
  type CreateAlertRuleArgs,
} from "@watchpost/contract"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

import { FormDialog } from "@/components/form-dialog.tsx"
import { useAppForm } from "@/components/form/form.tsx"
import type { SelectFieldOption } from "@/components/form/select-field.tsx"

import { extractAlertActionFields } from "./alert-actions.ts"
import { alertRuleError } from "./alert-labels.ts"
import { alertRuleForm, buildAlertRulePayload, type AlertRuleFormValues } from "./validation.ts"

export function AlertRuleDialog({
  existing,
  onClose,
  onSubmit,
}: {
  readonly existing?: AlertRuleView | undefined
  readonly onClose: () => void
  readonly onSubmit: (payload: CreateAlertRuleArgs["payload"]) => Promise<void>
}) {
  const { t } = useTranslation("settings")
  const freq =
    existing !== undefined && AlertConditionSchema.guards.event_frequency(existing.condition)
      ? existing.condition
      : undefined
  const conditionOptions: readonly SelectFieldOption[] = [
    { value: "new_issue", label: t("alerts.condition.newIssue") },
    { value: "regression", label: t("alerts.condition.regression") },
    { value: "event_frequency", label: t("alerts.condition.frequency") },
  ]
  const defaultValues: AlertRuleFormValues = {
    name: existing?.name ?? "",
    environment: existing === undefined ? "" : Option.getOrElse(existing.environment, () => ""),
    type: existing?.condition.type ?? "new_issue",
    threshold: String(freq?.threshold ?? 10),
    windowSeconds: String(freq?.window_seconds ?? DEFAULT_ALERT_WINDOW_SECONDS),
    throttleSeconds: String(existing?.throttleSeconds ?? DEFAULT_ALERT_THROTTLE_SECONDS),
    ...extractAlertActionFields(existing?.actions),
    enabled: existing?.enabled ?? true,
  }
  const form = useAppForm({
    defaultValues,
    validators: { onDynamic: alertRuleForm.validator(alertRuleError(t)) },
    onSubmit: ({ value }) => onSubmit(buildAlertRulePayload(value, existing?.actions)),
  })

  return (
    <FormDialog
      title={existing === undefined ? t("alerts.dialog.createTitle") : t("alerts.dialog.editTitle")}
      description={t("alerts.dialog.description")}
      form={form}
      onClose={onClose}
      contentClassName="max-h-screen overflow-y-auto sm:max-w-lg"
      submitLabel={
        existing === undefined ? t("alerts.dialog.submitCreate") : t("alerts.dialog.submitSave")
      }
    >
      <form.AppField name="name">
        {(field) => (
          <field.TextField
            label={t("alerts.dialog.name")}
            maxLength={MAX_ALERT_RULE_NAME_LENGTH}
            required
          />
        )}
      </form.AppField>
      <form.AppField name="environment">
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
          isFrequency && (
            <div className="flex gap-3">
              <form.AppField name="threshold">
                {(field) => (
                  <field.TextField
                    label={t("alerts.dialog.threshold")}
                    inputMode="numeric"
                    fieldClassName="flex-1"
                  />
                )}
              </form.AppField>
              <form.AppField name="windowSeconds">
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
          )
        }
      </form.Subscribe>
      <form.AppField name="throttleSeconds">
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
          <field.TextareaField
            label={t("alerts.dialog.webhook")}
            description={t("alerts.dialog.webhookHint")}
            placeholder="https://example.com/hook"
            rows={2}
            spellCheck={false}
          />
        )}
      </form.AppField>
      <form.AppField name="emails">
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
    </FormDialog>
  )
}
