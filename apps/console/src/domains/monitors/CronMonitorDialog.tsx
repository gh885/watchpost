import {
  CronScheduleSchema,
  DEFAULT_CHECKIN_MARGIN_MINUTES,
  DEFAULT_FAILURE_THRESHOLD,
  DEFAULT_MAX_RUNTIME_MINUTES,
  DEFAULT_RECOVERY_THRESHOLD,
  DEFAULT_TIMEZONE,
  INTERVAL_UNIT_VALUES,
  IntervalUnitSchema,
  MAX_SLUG_LENGTH,
  type CronMonitor,
  type UpdateCronMonitorInput,
} from "@watchpost/contract"
import { Schema } from "effect"
import { useTranslation } from "react-i18next"

import { extractAlertActionFields } from "#/domains/alerts/alert-actions.ts"
import { FormDialog } from "@/components/form-dialog.tsx"
import { useAppForm } from "@/components/form/form.tsx"
import type { SelectFieldOption } from "@/components/form/select-field.tsx"

import { intervalUnitLabel, monitorFieldValidator } from "./labels.ts"
import {
  MonitorNameField,
  MonitorNotificationFields,
  MonitorThresholdFields,
} from "./MonitorFormFields.tsx"
import {
  buildCronMonitorPayload,
  monitorCrontabSchema,
  monitorIntervalValueSchema,
  monitorMarginSchema,
  monitorRuntimeSchema,
  monitorSlugSchema,
  monitorThresholdSchema,
  monitorTimezoneSchema,
  type CronMonitorFormValues,
} from "./validation.ts"

const isIntervalUnit = Schema.is(IntervalUnitSchema)

const initialFormValues = (existing?: CronMonitor): CronMonitorFormValues => {
  const schedule =
    existing === undefined
      ? {
          scheduleType: "crontab" as const,
          crontab: "*/5 * * * *",
          intervalValue: "5",
          intervalUnit: "minute" as const,
        }
      : CronScheduleSchema.match(existing.config.schedule, {
          crontab: ({ value }) => ({
            scheduleType: "crontab" as const,
            crontab: value,
            intervalValue: "5",
            intervalUnit: "minute" as const,
          }),
          interval: ({ value, unit }) => ({
            scheduleType: "interval" as const,
            crontab: "*/5 * * * *",
            intervalValue: String(value),
            intervalUnit: unit,
          }),
        })
  const { webhook, emails } = extractAlertActionFields(existing?.alert_actions)

  return {
    name: existing?.name ?? "",
    slug: existing?.slug ?? "",
    ...schedule,
    timezone: existing?.config.timezone ?? DEFAULT_TIMEZONE,
    checkinMargin: String(existing?.config.checkin_margin ?? DEFAULT_CHECKIN_MARGIN_MINUTES),
    maxRuntime: String(existing?.config.max_runtime ?? DEFAULT_MAX_RUNTIME_MINUTES),
    failureThreshold: String(existing?.config.failure_issue_threshold ?? DEFAULT_FAILURE_THRESHOLD),
    recoveryThreshold: String(existing?.config.recovery_threshold ?? DEFAULT_RECOVERY_THRESHOLD),
    webhook,
    emails,
    enabled: existing === undefined ? true : existing.status === "active",
    muted: existing?.is_muted ?? false,
  }
}

export function CronMonitorDialog({
  existing,
  onClose,
  onSubmit,
}: {
  readonly existing?: CronMonitor | undefined
  readonly onClose: () => void
  readonly onSubmit: (payload: UpdateCronMonitorInput) => Promise<void>
}) {
  const { t } = useTranslation("monitors")

  const scheduleTypeOptions: readonly SelectFieldOption[] = [
    { value: "crontab", label: t("dialog.scheduleType.crontab") },
    { value: "interval", label: t("dialog.scheduleType.interval") },
  ]
  const unitOptions: readonly SelectFieldOption[] = INTERVAL_UNIT_VALUES.map((unit) => ({
    value: unit,
    label: intervalUnitLabel(t, unit),
  }))

  const form = useAppForm({
    defaultValues: initialFormValues(existing),
    onSubmit: async ({ value }) => {
      const payload = buildCronMonitorPayload(value)
      if (payload === undefined) return
      await onSubmit(payload)
    },
  })

  return (
    <FormDialog
      title={existing === undefined ? t("dialog.createTitle") : t("dialog.editTitle")}
      description={t("dialog.description")}
      form={form}
      onClose={onClose}
      contentClassName="max-h-screen overflow-y-auto sm:max-w-xl"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <MonitorNameField form={form} fields={{ name: "name" }} />
        <form.AppField
          name="slug"
          validators={{
            onDynamic: monitorFieldValidator(t, monitorSlugSchema),
          }}
        >
          {(field) => (
            <field.TextField
              label={t("dialog.slug")}
              description={t("dialog.slugHint")}
              placeholder="nightly-billing-sync"
              maxLength={MAX_SLUG_LENGTH}
              spellCheck={false}
            />
          )}
        </form.AppField>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <form.AppField name="scheduleType">
          {(field) => (
            <field.SelectField label={t("dialog.scheduleType")} options={scheduleTypeOptions} />
          )}
        </form.AppField>
        <form.AppField
          name="timezone"
          validators={{
            onDynamic: monitorFieldValidator(t, monitorTimezoneSchema),
          }}
        >
          {(field) => (
            <field.TextField
              label={t("dialog.timezone")}
              placeholder={DEFAULT_TIMEZONE}
              spellCheck={false}
              required
            />
          )}
        </form.AppField>
      </div>

      <form.Subscribe selector={(state) => state.values.scheduleType}>
        {(scheduleType) =>
          scheduleType === "crontab" ? (
            <form.AppField
              name="crontab"
              validators={{
                onDynamic: monitorFieldValidator(t, monitorCrontabSchema),
              }}
            >
              {(field) => (
                <field.TextField
                  label={t("dialog.crontab")}
                  description={t("dialog.crontabHint")}
                  placeholder="*/5 * * * *"
                  spellCheck={false}
                  required
                />
              )}
            </form.AppField>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <form.AppField
                name="intervalValue"
                validators={{
                  onDynamic: monitorFieldValidator(t, monitorIntervalValueSchema),
                }}
              >
                {(field) => (
                  <field.TextField label={t("dialog.intervalValue")} inputMode="numeric" required />
                )}
              </form.AppField>
              <form.AppField name="intervalUnit">
                {(field) => (
                  <field.SelectField
                    label={t("dialog.intervalUnit")}
                    options={unitOptions}
                    onValueChange={(next) => {
                      if (isIntervalUnit(next)) field.handleChange(next)
                    }}
                  />
                )}
              </form.AppField>
            </div>
          )
        }
      </form.Subscribe>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <form.AppField
          name="checkinMargin"
          validators={{
            onDynamic: monitorFieldValidator(t, monitorMarginSchema),
          }}
        >
          {(field) => (
            <field.TextField label={t("dialog.checkinMargin")} inputMode="numeric" required />
          )}
        </form.AppField>
        <form.AppField
          name="maxRuntime"
          validators={{
            onDynamic: monitorFieldValidator(t, monitorRuntimeSchema),
          }}
        >
          {(field) => (
            <field.TextField label={t("dialog.maxRuntime")} inputMode="numeric" required />
          )}
        </form.AppField>
        <MonitorThresholdFields
          form={form}
          fields={{ failure: "failureThreshold", recovery: "recoveryThreshold" }}
          validate={monitorThresholdSchema}
        />
      </div>

      <MonitorNotificationFields
        form={form}
        fields={{ webhook: "webhook", emails: "emails", enabled: "enabled", muted: "muted" }}
        webhookPlaceholder="https://example.com/hooks/cron"
      />
    </FormDialog>
  )
}
