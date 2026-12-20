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

function parseStrictInt(raw: string): number | undefined {
  const trimmed = raw.trim()
  if (!/^\d+$/.test(trimmed)) return undefined
  const parsed = Number.parseInt(trimmed, 10)
  return Number.isSafeInteger(parsed) ? parsed : undefined
}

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
      const url = value.webhook.trim()
      const throttleSeconds = parseStrictInt(value.throttleSeconds)
      if (throttleSeconds === undefined) return
      let condition: CreateAlertRuleArgs["payload"]["condition"]
      if (value.type === "event_frequency") {
        const threshold = parseStrictInt(value.threshold)
        const windowSeconds = parseStrictInt(value.windowSeconds)
        if (threshold === undefined || windowSeconds === undefined) return
        condition = {
          type: "event_frequency",
          threshold,
          window_seconds: windowSeconds,
        }
      } else {
        condition = { type: value.type }
      }
      await p.onSubmit({
        name: value.name.trim(),
        condition,
        throttleSeconds,
        enabled: value.enabled,
        actions: url === "" ? [] : [{ type: "webhook", url }],
      })
    },
  })

  const validateNonNegativeInt = ({ value }: { readonly value: string }) => {
    const parsed = parseStrictInt(value)
    return parsed !== undefined && parsed >= 0 ? undefined : t("alerts.dialog.nonNegativeInteger")
  }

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
              onDynamic: ({ value }) =>
                value.trim().length > 0 ? undefined : t("alerts.dialog.nameRequired"),
            }}
          >
            {(field) => <field.TextField label={t("alerts.dialog.name")} required />}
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
                    validators={{ onDynamic: validateNonNegativeInt }}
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
                      onDynamic: ({ value }) => {
                        const parsed = parseStrictInt(value)
                        return parsed !== undefined && parsed > 0
                          ? undefined
                          : t("alerts.dialog.positiveInteger")
                      },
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
          <form.AppField name="throttleSeconds" validators={{ onDynamic: validateNonNegativeInt }}>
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
