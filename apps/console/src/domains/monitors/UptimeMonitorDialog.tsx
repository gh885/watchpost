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

import { useAppForm } from "@/components/form/form.tsx"
import type { SelectFieldOption } from "@/components/form/select-field.tsx"
import { Textarea } from "@/components/ui/textarea.tsx"

import { monitorErrorLabel, uptimeIntervalLabel } from "./labels.ts"
import {
  MonitorDialogShell,
  MonitorNameField,
  MonitorNotificationFields,
  MonitorThresholdFields,
} from "./MonitorShared.tsx"
import {
  buildUptimeMonitorPayload,
  extractAlertActionFields,
  validateExpectedStatus,
  validateUptimeBody,
  validateUptimeEnvironment,
  validateUptimeHeaders,
  validateUptimeThreshold,
  validateUptimeTimeout,
  validateUptimeUrl,
  type UptimeMonitorFormValues,
} from "./validation.ts"

const isHttpMethod = Schema.is(UptimeHttpMethodSchema)

const initialFormValues = (existing?: UptimeMonitor): UptimeMonitorFormValues => {
  const { webhook, emails } = extractAlertActionFields(existing?.alert_actions)
  return {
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
    headersText: existing?.headers.map(([name, value]) => `${name}: ${value}`).join("\n") ?? "",
    body: existing !== undefined && Option.isSome(existing.body) ? existing.body.value : "",
    followRedirects: existing?.follow_redirects ?? true,
    downtimeThreshold: String(existing?.downtime_threshold ?? DEFAULT_UPTIME_DOWNTIME_THRESHOLD),
    recoveryThreshold: String(existing?.recovery_threshold ?? DEFAULT_UPTIME_RECOVERY_THRESHOLD),
    webhook,
    emails,
    enabled: existing === undefined ? true : existing.status === "active",
    muted: existing?.is_muted ?? false,
  }
}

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
    (seconds) => ({
      value: String(seconds),
      label: uptimeIntervalLabel(t, seconds),
    }),
  )

  const form = useAppForm({
    defaultValues: initialFormValues(existing),
    onSubmit: async ({ value }) => {
      const payload = buildUptimeMonitorPayload(value)
      if (payload === undefined) return
      await onSubmit(payload)
    },
  })

  return (
    <MonitorDialogShell
      title={existing === undefined ? t("uptime.dialog.createTitle") : t("uptime.dialog.editTitle")}
      description={t("uptime.dialog.description")}
      form={form}
      onClose={onClose}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <MonitorNameField form={form} fields={{ name: "name" }} />
        <form.AppField
          name="environment"
          validators={{
            onDynamic: ({ value }) => monitorErrorLabel(t, validateUptimeEnvironment(value)),
          }}
        >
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
          <form.AppField
            name="url"
            validators={{
              onDynamic: ({ value }) => monitorErrorLabel(t, validateUptimeUrl(value)),
            }}
          >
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
        <form.AppField
          name="timeoutMs"
          validators={{
            onDynamic: ({ value }) => monitorErrorLabel(t, validateUptimeTimeout(value)),
          }}
        >
          {(field) => (
            <field.TextField label={t("uptime.dialog.timeoutMs")} inputMode="numeric" required />
          )}
        </form.AppField>
        <MonitorThresholdFields
          form={form}
          fields={{ failure: "downtimeThreshold", recovery: "recoveryThreshold" }}
          validate={validateUptimeThreshold}
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <form.AppField
          name="expectedStatus"
          validators={{
            onDynamic: ({ value }) => monitorErrorLabel(t, validateExpectedStatus(value)),
          }}
        >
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

      <form.AppField
        name="headersText"
        validators={{
          onDynamic: ({ value }) => monitorErrorLabel(t, validateUptimeHeaders(value)),
        }}
      >
        {(field) => (
          <field.FieldControl
            label={t("uptime.dialog.headers")}
            description={t("uptime.dialog.headersHint")}
          >
            {({ invalid, describedBy }) => (
              <Textarea
                rows={2}
                value={field.state.value}
                aria-invalid={invalid}
                aria-describedby={describedBy}
                spellCheck={false}
                onBlur={field.handleBlur}
                onChange={(event) => {
                  field.handleChange(event.target.value)
                }}
              />
            )}
          </field.FieldControl>
        )}
      </form.AppField>

      <form.Subscribe selector={(state) => state.values.method}>
        {(method) =>
          method === "GET" || method === "HEAD" ? null : (
            <form.AppField
              name="body"
              validators={{
                onDynamic: ({ value }) => monitorErrorLabel(t, validateUptimeBody(value, method)),
              }}
            >
              {(field) => (
                <field.FieldControl
                  label={t("uptime.dialog.body")}
                  description={t("uptime.dialog.bodyHint", { max: MAX_UPTIME_BODY_BYTES })}
                >
                  {({ invalid, describedBy }) => (
                    <Textarea
                      rows={3}
                      value={field.state.value}
                      aria-invalid={invalid}
                      aria-describedby={describedBy}
                      spellCheck={false}
                      onBlur={field.handleBlur}
                      onChange={(event) => {
                        field.handleChange(event.target.value)
                      }}
                    />
                  )}
                </field.FieldControl>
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
    </MonitorDialogShell>
  )
}
