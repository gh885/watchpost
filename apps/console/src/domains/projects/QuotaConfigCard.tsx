import { useSuspenseQuery } from "@tanstack/react-query"
import type { ProjectId } from "@watchpost/contract"
import { Equal, Option } from "effect"
import { useTranslation } from "react-i18next"

import { SettingsCard, SettingsRow } from "#/domains/settings/SettingsCard.tsx"
import { UnsavedChangesBlocker } from "#/layout/RouteFeedback.tsx"
import { mutationToast } from "#/shared/query/mutations.ts"
import { AppForm, useAppForm } from "@/index.ts"

import { projectConfigQueries, useUpdateProjectConfig } from "./queries.ts"

const POSITIVE_INTEGER = /^[1-9]\d*$/u

const quotaText = (value: Option.Option<number>): string =>
  Option.match(value, { onNone: () => "", onSome: (quota) => String(quota) })

const parseQuota = (raw: string): Option.Option<number> | undefined => {
  const trimmed = raw.trim()
  if (trimmed === "") return Option.none()
  if (!POSITIVE_INTEGER.test(trimmed)) return undefined
  const value = Number(trimmed)
  return Number.isSafeInteger(value) ? Option.some(value) : undefined
}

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
  const form = useAppForm({
    defaultValues: { errorQuota: initialError, transactionQuota: initialTransaction },
    onSubmit: async ({ value }) => {
      const errorQuota = parseQuota(value.errorQuota)
      const transactionQuota = parseQuota(value.transactionQuota)
      if (errorQuota === undefined || transactionQuota === undefined) return
      const payload: {
        eventQuotaPerHour?: Option.Option<number>
        transactionQuotaPerHour?: Option.Option<number>
      } = {}
      if (!Equal.equals(errorQuota, config.data.eventQuotaPerHour)) {
        payload.eventQuotaPerHour = errorQuota
      }
      if (!Equal.equals(transactionQuota, config.data.transactionQuotaPerHour)) {
        payload.transactionQuotaPerHour = transactionQuota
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
        errorQuota: quotaText(errorQuota),
        transactionQuota: quotaText(transactionQuota),
      })
    },
  })
  const invalidMessage = t("quotas.config.invalid")
  const validate = (raw: string): string | undefined =>
    parseQuota(raw) === undefined ? invalidMessage : undefined

  return (
    <SettingsCard title={t("quotas.config.title")} description={t("quotas.config.description")}>
      <AppForm form={form}>
        <SettingsRow
          label={t("quotas.config.error")}
          description={t("quotas.config.errorDescription")}
        >
          <form.AppField
            name="errorQuota"
            validators={{ onDynamic: ({ value }) => validate(value) }}
          >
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
          <form.AppField
            name="transactionQuota"
            validators={{ onDynamic: ({ value }) => validate(value) }}
          >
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
