import {
  DEFAULT_CHECKIN_MARGIN_MINUTES,
  DEFAULT_FAILURE_THRESHOLD,
  DEFAULT_MAX_RUNTIME_MINUTES,
  DEFAULT_RECOVERY_THRESHOLD,
  DEFAULT_TIMEZONE,
  INTERVAL_UNIT_VALUES,
  IntervalUnitSchema,
  MAX_MONITOR_NAME_LENGTH,
  MAX_MONITOR_SLUG_LENGTH,
  type CronMonitor,
  type UpdateCronMonitorInput,
} from "@watchpost/contract"
import { Schema } from "effect"
import { useTranslation } from "react-i18next"

import {
  AppForm,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  useAppForm,
  type SelectFieldOption,
} from "@/index.ts"

import { intervalUnitLabel, monitorErrorLabel } from "./labels.ts"
import {
  buildCronMonitorPayload,
  validateCrontab,
  validateIntervalValue,
  validateMargin,
  validateMonitorEmails,
  validateMonitorName,
  validateMonitorSlug,
  validateMonitorWebhook,
  validateRuntime,
  validateThreshold,
  validateTimezone,
  type CronMonitorFormValues,
} from "./validation.ts"

const isIntervalUnit = Schema.is(IntervalUnitSchema)

const initialFormValues = (existing?: CronMonitor): CronMonitorFormValues => {
  const schedule = existing?.config.schedule
  const existingWebhook =
    existing?.alert_actions.find((action) => action.type === "webhook")?.url ?? ""
  const existingEmails =
    existing?.alert_actions
      .filter((action) => action.type === "email")
      .map((action) => action.to)
      .join(", ") ?? ""

  return {
    name: existing?.name ?? "",
    slug: existing?.slug ?? "",
    scheduleType: schedule?.type ?? "crontab",
    crontab: schedule?.type === "crontab" ? schedule.value : "*/5 * * * *",
    intervalValue: schedule?.type === "interval" ? String(schedule.value) : "5",
    intervalUnit: schedule?.type === "interval" ? schedule.unit : "minute",
    timezone: existing?.config.timezone ?? DEFAULT_TIMEZONE,
    checkinMargin: String(existing?.config.checkin_margin ?? DEFAULT_CHECKIN_MARGIN_MINUTES),
    maxRuntime: String(existing?.config.max_runtime ?? DEFAULT_MAX_RUNTIME_MINUTES),
    failureThreshold: String(existing?.config.failure_issue_threshold ?? DEFAULT_FAILURE_THRESHOLD),
    recoveryThreshold: String(existing?.config.recovery_threshold ?? DEFAULT_RECOVERY_THRESHOLD),
    webhook: existingWebhook,
    emails: existingEmails,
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
  const { t: tc } = useTranslation("common")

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
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent className="max-h-screen overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {existing === undefined ? t("dialog.createTitle") : t("dialog.editTitle")}
          </DialogTitle>
          <DialogDescription>{t("dialog.description")}</DialogDescription>
        </DialogHeader>
        <AppForm form={form} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <form.AppField
              name="name"
              validators={{
                onDynamic: ({ value }) => monitorErrorLabel(t, validateMonitorName(value)),
              }}
            >
              {(field) => (
                <field.TextField
                  label={t("dialog.name")}
                  maxLength={MAX_MONITOR_NAME_LENGTH}
                  required
                />
              )}
            </form.AppField>
            <form.AppField
              name="slug"
              validators={{
                onDynamic: ({ value }) => monitorErrorLabel(t, validateMonitorSlug(value)),
              }}
            >
              {(field) => (
                <field.TextField
                  label={t("dialog.slug")}
                  description={t("dialog.slugHint")}
                  placeholder="nightly-billing-sync"
                  maxLength={MAX_MONITOR_SLUG_LENGTH}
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
                onDynamic: ({ value }) => monitorErrorLabel(t, validateTimezone(value)),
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
                    onDynamic: ({ value }) => monitorErrorLabel(t, validateCrontab(value)),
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
                      onDynamic: ({ value }) => monitorErrorLabel(t, validateIntervalValue(value)),
                    }}
                  >
                    {(field) => (
                      <field.TextField
                        label={t("dialog.intervalValue")}
                        inputMode="numeric"
                        required
                      />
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
                onDynamic: ({ value }) => monitorErrorLabel(t, validateMargin(value)),
              }}
            >
              {(field) => (
                <field.TextField label={t("dialog.checkinMargin")} inputMode="numeric" required />
              )}
            </form.AppField>
            <form.AppField
              name="maxRuntime"
              validators={{
                onDynamic: ({ value }) => monitorErrorLabel(t, validateRuntime(value)),
              }}
            >
              {(field) => (
                <field.TextField label={t("dialog.maxRuntime")} inputMode="numeric" required />
              )}
            </form.AppField>
            <form.AppField
              name="failureThreshold"
              validators={{
                onDynamic: ({ value }) => monitorErrorLabel(t, validateThreshold(value)),
              }}
            >
              {(field) => (
                <field.TextField
                  label={t("dialog.failureThreshold")}
                  inputMode="numeric"
                  required
                />
              )}
            </form.AppField>
            <form.AppField
              name="recoveryThreshold"
              validators={{
                onDynamic: ({ value }) => monitorErrorLabel(t, validateThreshold(value)),
              }}
            >
              {(field) => (
                <field.TextField
                  label={t("dialog.recoveryThreshold")}
                  inputMode="numeric"
                  required
                />
              )}
            </form.AppField>
          </div>

          <form.AppField
            name="webhook"
            validators={{
              onDynamic: ({ value }) => monitorErrorLabel(t, validateMonitorWebhook(value)),
            }}
          >
            {(field) => (
              <field.TextField
                label={t("dialog.webhook")}
                placeholder="https://example.com/hooks/cron"
                spellCheck={false}
              />
            )}
          </form.AppField>

          <form.AppField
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
          </form.AppField>

          <div className="flex flex-wrap items-center gap-6">
            <form.AppField name="enabled">
              {(field) => <field.SwitchField label={t("dialog.enabled")} />}
            </form.AppField>
            <form.AppField name="muted">
              {(field) => <field.SwitchField label={t("dialog.muted")} />}
            </form.AppField>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {tc("actions.cancel")}
            </Button>
            <form.SubmitButton>{tc("actions.save")}</form.SubmitButton>
          </DialogFooter>
        </AppForm>
      </DialogContent>
    </Dialog>
  )
}
