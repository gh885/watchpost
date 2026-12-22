import type { AlertRuleView, CreateAlertRuleArgs } from "@watchpost/contract"
import { useMemo } from "react"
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

import {
  buildAlertRulePayload,
  MAX_ALERT_RULE_NAME_LENGTH,
  validateAlertRuleName,
  validateAlertThreshold,
  validateAlertThrottle,
  validateAlertWebhook,
  validateAlertWindow,
  type AlertRuleFieldErrorKey,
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
  const conditionOptions = useMemo<readonly SelectFieldOption[]>(
    () => [
      { value: "new_issue", label: t("alerts.condition.newIssue") },
      { value: "regression", label: t("alerts.condition.regression") },
      { value: "event_frequency", label: t("alerts.condition.frequency") },
    ],
    [t],
  )

  const formatError = (key: AlertRuleFieldErrorKey | undefined): string | undefined => {
    switch (key) {
      case undefined:
        return undefined
      case "nameRequired":
        return t("alerts.dialog.nameRequired")
      case "nameTooLong":
        return t("alerts.dialog.nameTooLong")
      case "nonNegativeInteger":
        return t("alerts.dialog.nonNegativeInteger")
      case "positiveInteger":
        return t("alerts.dialog.positiveInteger")
      case "throttleRange":
        return t("alerts.dialog.throttleRange")
      case "webhookInvalid":
        return t("alerts.dialog.webhookInvalid")
      default:
        return key satisfies never
    }
  }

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
              onDynamic: ({ value }) => formatError(validateAlertRuleName(value)),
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
                      onDynamic: ({ value }) => formatError(validateAlertThreshold(value)),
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
                      onDynamic: ({ value }) => formatError(validateAlertWindow(value)),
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
              onDynamic: ({ value }) => formatError(validateAlertThrottle(value)),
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
              onDynamic: ({ value }) => formatError(validateAlertWebhook(value)),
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
