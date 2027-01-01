import { useSuspenseQuery } from "@tanstack/react-query"
import type { ProjectId, UpdateProjectConfigArgs } from "@watchpost/contract"
import { Equal, Option, Schema, type Types } from "effect"
import { useTranslation } from "react-i18next"

import { mutationToast } from "#/shared/query/mutations.ts"
import { localizedStandardSchema, nullableIntStringSchema } from "#/shared/schema.ts"
import { AppForm, useAppForm } from "@/components/form/form.tsx"
import { SettingsCard, SettingsRow } from "@/components/settings-card.tsx"
import { UnsavedChangesBlocker } from "@/components/unsaved-changes-blocker.tsx"

import { projectConfigQueries, useUpdateProjectConfig } from "./queries.ts"

const quotaText = (value: Option.Option<number>): string =>
  Option.match(value, { onNone: () => "", onSome: (quota) => String(quota) })

const quotaSchema = nullableIntStringSchema((quota) => quota >= 1, 0, "invalid")

const decodeQuota = Schema.decodeOption(quotaSchema)

export function QuotaConfigCard({
  projectId,
  canAdmin,
}: {
  readonly projectId: ProjectId
  readonly canAdmin: boolean
}) {
  const { t } = useTranslation("settings")
  const config = useSuspenseQuery(projectConfigQueries.detail(projectId))
  const update = useUpdateProjectConfig(projectId)
  const initialError = quotaText(config.data.eventQuotaPerHour)
  const initialTransaction = quotaText(config.data.transactionQuotaPerHour)
  const invalidMessage = t("quotas.config.invalid")
  const quotaValidator = localizedStandardSchema(quotaSchema, () => invalidMessage)
  const form = useAppForm({
    defaultValues: { errorQuota: initialError, transactionQuota: initialTransaction },
    onSubmit: async ({ value }) => {
      const errorQuota = decodeQuota(value.errorQuota)
      const transactionQuota = decodeQuota(value.transactionQuota)
      if (Option.isNone(errorQuota) || Option.isNone(transactionQuota)) return
      const nextError = errorQuota.value
      const nextTransaction = transactionQuota.value
      const payload: Types.Mutable<UpdateProjectConfigArgs["payload"]> = {}
      if (!Equal.equals(nextError, config.data.eventQuotaPerHour)) {
        payload.eventQuotaPerHour = nextError
      }
      if (!Equal.equals(nextTransaction, config.data.transactionQuotaPerHour)) {
        payload.transactionQuotaPerHour = nextTransaction
      }
      try {
        await update.mutateAsync(
          payload,
          mutationToast({ success: t("quotas.saved"), error: t("quotas.saveFailed") }),
        )
      } catch {
        return
      }
      form.reset({
        errorQuota: quotaText(nextError),
        transactionQuota: quotaText(nextTransaction),
      })
    },
  })
  return (
    <SettingsCard title={t("quotas.config.title")} description={t("quotas.config.description")}>
      <AppForm form={form}>
        <SettingsRow
          label={t("quotas.config.error")}
          description={t("quotas.config.errorDescription")}
        >
          <form.AppField name="errorQuota" validators={{ onDynamic: quotaValidator }}>
            {(field) => (
              <field.TextField
                fieldClassName="min-w-0 flex-1"
                inputMode="numeric"
                disabled={!canAdmin}
                placeholder={t("quotas.config.placeholder")}
                size="lg"
                aria-label={t("quotas.config.error")}
              />
            )}
          </form.AppField>
        </SettingsRow>
        <SettingsRow
          label={t("quotas.config.transaction")}
          description={t("quotas.config.transactionDescription")}
        >
          <form.AppField name="transactionQuota" validators={{ onDynamic: quotaValidator }}>
            {(field) => (
              <field.TextField
                fieldClassName="min-w-0 flex-1"
                inputMode="numeric"
                disabled={!canAdmin}
                placeholder={t("quotas.config.placeholder")}
                size="lg"
                aria-label={t("quotas.config.transaction")}
              />
            )}
          </form.AppField>
        </SettingsRow>
        <div className="flex justify-end border-t px-4 py-3">
          <form.Subscribe
            selector={(state) => ({
              unchanged:
                state.values.errorQuota.trim() === initialError &&
                state.values.transactionQuota.trim() === initialTransaction,
              submitting: state.isSubmitting,
            })}
          >
            {({ unchanged, submitting }) => (
              <>
                <UnsavedChangesBlocker when={canAdmin && !unchanged && !submitting} />
                <form.SubmitButton disabled={!canAdmin || unchanged || update.isPending}>
                  {t("quotas.save")}
                </form.SubmitButton>
              </>
            )}
          </form.Subscribe>
        </div>
      </AppForm>
    </SettingsCard>
  )
}
