import { MAX_MONITOR_NAME_LENGTH } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { alertEmailsListSchema, alertWebhookSchema } from "#/domains/alerts/alert-actions.ts"
import type { StringFieldSchema } from "#/shared/schema.ts"
import { withFieldGroup } from "@/components/form/form.tsx"

import { monitorFieldValidator } from "./labels.ts"
import { monitorNameSchema, monitorThresholdSchema } from "./validation.ts"

export const MonitorNameField = withFieldGroup({
  defaultValues: { name: "" },
  render: function Render({ group }) {
    const { t } = useTranslation("monitors")
    return (
      <group.AppField
        name="name"
        validators={{
          onDynamic: monitorFieldValidator(t, monitorNameSchema),
        }}
      >
        {(field) => (
          <field.TextField label={t("dialog.name")} maxLength={MAX_MONITOR_NAME_LENGTH} required />
        )}
      </group.AppField>
    )
  },
})

const defaultValidate: StringFieldSchema = monitorThresholdSchema

export const MonitorThresholdFields = withFieldGroup({
  defaultValues: { failure: "", recovery: "" },
  props: {
    validate: defaultValidate,
  },
  render: function Render({ group, validate }) {
    const { t } = useTranslation("monitors")
    return (
      <>
        <group.AppField
          name="failure"
          validators={{
            onDynamic: monitorFieldValidator(t, validate),
          }}
        >
          {(field) => (
            <field.TextField label={t("dialog.failureThreshold")} inputMode="numeric" required />
          )}
        </group.AppField>
        <group.AppField
          name="recovery"
          validators={{
            onDynamic: monitorFieldValidator(t, validate),
          }}
        >
          {(field) => (
            <field.TextField label={t("dialog.recoveryThreshold")} inputMode="numeric" required />
          )}
        </group.AppField>
      </>
    )
  },
})

export const MonitorNotificationFields = withFieldGroup({
  defaultValues: { webhook: "", emails: "", enabled: true, muted: false },
  props: {
    webhookPlaceholder: "",
  },
  render: function Render({ group, webhookPlaceholder, children }) {
    const { t } = useTranslation("monitors")
    return (
      <>
        <group.AppField
          name="webhook"
          validators={{
            onDynamic: monitorFieldValidator(t, alertWebhookSchema),
          }}
        >
          {(field) => (
            <field.TextField
              label={t("dialog.webhook")}
              placeholder={webhookPlaceholder}
              spellCheck={false}
            />
          )}
        </group.AppField>
        <group.AppField
          name="emails"
          validators={{
            onDynamic: monitorFieldValidator(t, alertEmailsListSchema),
          }}
        >
          {(field) => (
            <field.TextField
              label={t("dialog.emails")}
              description={t("dialog.emailsHint")}
              spellCheck={false}
            />
          )}
        </group.AppField>
        <div className="flex flex-wrap items-center gap-6">
          {children}
          <group.AppField name="enabled">
            {(field) => <field.SwitchField label={t("dialog.enabled")} />}
          </group.AppField>
          <group.AppField name="muted">
            {(field) => <field.SwitchField label={t("dialog.muted")} />}
          </group.AppField>
        </div>
      </>
    )
  },
})
