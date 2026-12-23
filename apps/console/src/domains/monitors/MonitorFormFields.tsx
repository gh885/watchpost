import { MAX_MONITOR_NAME_LENGTH } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { withFieldGroup } from "@/components/form/form.tsx"

import { monitorErrorLabel } from "./labels.ts"
import {
  validateMonitorEmails,
  validateMonitorName,
  validateMonitorWebhook,
  type MonitorFieldError,
} from "./validation.ts"

export const MonitorNameField = withFieldGroup({
  defaultValues: { name: "" },
  render: function Render({ group }) {
    const { t } = useTranslation("monitors")
    return (
      <group.AppField
        name="name"
        validators={{
          onDynamic: ({ value }) => monitorErrorLabel(t, validateMonitorName(value)),
        }}
      >
        {(field) => (
          <field.TextField label={t("dialog.name")} maxLength={MAX_MONITOR_NAME_LENGTH} required />
        )}
      </group.AppField>
    )
  },
})

const defaultValidate = (_value: string): MonitorFieldError | undefined => undefined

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
            onDynamic: ({ value }) => monitorErrorLabel(t, validate(value)),
          }}
        >
          {(field) => (
            <field.TextField label={t("dialog.failureThreshold")} inputMode="numeric" required />
          )}
        </group.AppField>
        <group.AppField
          name="recovery"
          validators={{
            onDynamic: ({ value }) => monitorErrorLabel(t, validate(value)),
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
            onDynamic: ({ value }) => monitorErrorLabel(t, validateMonitorWebhook(value)),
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
            onDynamic: ({ value }) => monitorErrorLabel(t, validateMonitorEmails(value)),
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
