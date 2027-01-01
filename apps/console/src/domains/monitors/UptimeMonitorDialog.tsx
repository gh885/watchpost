import {
  DEFAULT_MONITOR_ENVIRONMENT,
  DEFAULT_UPTIME_DOWNTIME_THRESHOLD,
  DEFAULT_UPTIME_INTERVAL_SECONDS,
  DEFAULT_UPTIME_RECOVERY_THRESHOLD,
  DEFAULT_UPTIME_TIMEOUT_MS,
  MAX_ENVIRONMENT_LENGTH,
  MAX_UPTIME_BODY_BYTES,
  MAX_UPTIME_BODY_CONTAINS_LENGTH,
  MAX_UPTIME_URL_LENGTH,
  UPTIME_HTTP_METHOD_VALUES,
  UPTIME_INTERVAL_SECONDS_VALUES,
  UptimeHttpMethodSchema,
  type UpdateUptimeMonitorInput,
  type UptimeMonitor,
} from "@watchpost/contract"
import { Option, Schema } from "effect"
import { useTranslation } from "react-i18next"

import { extractAlertActionFields } from "#/domains/alerts/alert-actions.ts"
import { FormDialog } from "@/components/form-dialog.tsx"
import { useAppForm } from "@/components/form/form.tsx"
import type { SelectFieldOption } from "@/components/form/select-field.tsx"

import { monitorError, uptimeIntervalLabel } from "./labels.ts"
import {
  MonitorNameField,
  MonitorNotificationFields,
  MonitorThresholdFields,
} from "./MonitorFormFields.tsx"
import {
  buildUptimeMonitorPayload,
  formatUptimeHeaders,
  uptimeForm,
  type UptimeMonitorFormValues,
} from "./validation.ts"

const isHttpMethod = Schema.is(UptimeHttpMethodSchema)

const initialFormValues = (existing?: UptimeMonitor): UptimeMonitorFormValues => ({
  name: existing?.name ?? "",
  url: existing?.url ?? "",
  method: existing?.method ?? "GET",
  intervalSeconds: String(existing?.interval_seconds ?? DEFAULT_UPTIME_INTERVAL_SECONDS),
  timeoutMs: String(existing?.timeout_ms ?? DEFAULT_UPTIME_TIMEOUT_MS),
  environment: existing?.environment ?? DEFAULT_MONITOR_ENVIRONMENT,
  expectedStatus:
    existing !== undefined && Option.isSome(existing.expected_status)
      ? String(existing.expected_status.value)
      : "",
  bodyContains:
    existing !== undefined && Option.isSome(existing.body_contains)
      ? existing.body_contains.value
      : "",
  headersText: formatUptimeHeaders(existing?.headers ?? []),
  body: existing !== undefined && Option.isSome(existing.body) ? existing.body.value : "",
  followRedirects: existing?.follow_redirects ?? true,
  downtimeThreshold: String(existing?.downtime_threshold ?? DEFAULT_UPTIME_DOWNTIME_THRESHOLD),
  recoveryThreshold: String(existing?.recovery_threshold ?? DEFAULT_UPTIME_RECOVERY_THRESHOLD),
  ...extractAlertActionFields(existing?.alert_actions),
  enabled: existing === undefined || existing.status === "active",
  muted: existing?.is_muted ?? false,
})

export function UptimeMonitorDialog({
  existing,
  onClose,
  onSubmit,
}: {
  readonly existing?: UptimeMonitor | undefined
  readonly onClose: () => void
  readonly onSubmit: (payload: UpdateUptimeMonitorInput) => Promise<void>
}) {
  const { t } = useTranslation("monitors")
  const methodOptions: readonly SelectFieldOption[] = UPTIME_HTTP_METHOD_VALUES.map((method) => ({
    value: method,
    label: method,
  }))
  const intervalOptions: readonly SelectFieldOption[] = UPTIME_INTERVAL_SECONDS_VALUES.map(
    (seconds) => ({ value: String(seconds), label: uptimeIntervalLabel(t, seconds) }),
  )
  const form = useAppForm({
    defaultValues: initialFormValues(existing),
    validators: { onDynamic: uptimeForm.validator(monitorError(t)) },
    onSubmit: ({ value }) => onSubmit(buildUptimeMonitorPayload(value, existing?.alert_actions)),
  })

  return (
    <FormDialog
      title={existing === undefined ? t("uptime.dialog.createTitle") : t("uptime.dialog.editTitle")}
      description={t("uptime.dialog.description")}
      form={form}
      onClose={onClose}
      contentClassName="max-h-screen overflow-y-auto sm:max-w-xl"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <MonitorNameField form={form} fields={{ name: "name" }} />
        <form.AppField name="environment">
          {(field) => (
            <field.TextField
              label={t("uptime.dialog.environment")}
              placeholder={DEFAULT_MONITOR_ENVIRONMENT}
              maxLength={MAX_ENVIRONMENT_LENGTH}
              spellCheck={false}
              required
            />
          )}
        </form.AppField>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <form.AppField name="method">
          {(field) => (
            <field.SelectField
              label={t("uptime.dialog.method")}
              options={methodOptions}
              onValueChange={(next) => {
                if (isHttpMethod(next)) field.handleChange(next)
              }}
            />
          )}
        </form.AppField>
        <div className="sm:col-span-3">
          <form.AppField name="url">
            {(field) => (
              <field.TextField
                label={t("uptime.dialog.url")}
                placeholder="https://api.example.com/health"
                maxLength={MAX_UPTIME_URL_LENGTH}
                spellCheck={false}
                required
              />
            )}
          </form.AppField>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <form.AppField name="intervalSeconds">
          {(field) => (
            <field.SelectField label={t("uptime.dialog.interval")} options={intervalOptions} />
          )}
        </form.AppField>
        <form.AppField name="timeoutMs">
          {(field) => (
            <field.TextField label={t("uptime.dialog.timeoutMs")} inputMode="numeric" required />
          )}
        </form.AppField>
        <MonitorThresholdFields
          form={form}
          fields={{ failure: "downtimeThreshold", recovery: "recoveryThreshold" }}
        />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <form.AppField name="expectedStatus">
          {(field) => (
            <field.TextField
              label={t("uptime.dialog.expectedStatus")}
              description={t("uptime.dialog.expectedStatusHint")}
              placeholder="200"
              inputMode="numeric"
            />
          )}
        </form.AppField>
        <form.AppField name="bodyContains">
          {(field) => (
            <field.TextField
              label={t("uptime.dialog.bodyContains")}
              description={t("uptime.dialog.bodyContainsHint")}
              maxLength={MAX_UPTIME_BODY_CONTAINS_LENGTH}
              spellCheck={false}
            />
          )}
        </form.AppField>
      </div>
      <form.AppField name="headersText">
        {(field) => (
          <field.TextareaField
            label={t("uptime.dialog.headers")}
            description={t("uptime.dialog.headersHint")}
            rows={2}
            spellCheck={false}
          />
        )}
      </form.AppField>
      <form.Subscribe selector={(state) => state.values.method}>
        {(method) =>
          method === "GET" || method === "HEAD" ? null : (
            <form.AppField name="body">
              {(field) => (
                <field.TextareaField
                  label={t("uptime.dialog.body")}
                  description={t("uptime.dialog.bodyHint", { max: MAX_UPTIME_BODY_BYTES })}
                  rows={3}
                  spellCheck={false}
                />
              )}
            </form.AppField>
          )
        }
      </form.Subscribe>
      <MonitorNotificationFields
        form={form}
        fields={{ webhook: "webhook", emails: "emails", enabled: "enabled", muted: "muted" }}
        webhookPlaceholder="https://example.com/hooks/uptime"
      >
        <form.AppField name="followRedirects">
          {(field) => <field.SwitchField label={t("uptime.dialog.followRedirects")} />}
        </form.AppField>
      </MonitorNotificationFields>
    </FormDialog>
  )
}
