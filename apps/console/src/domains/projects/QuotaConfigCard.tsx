import { useSuspenseQuery } from "@tanstack/react-query"
import {
  ProjectConfigSchema,
  type ProjectId,
  type UpdateProjectConfigArgs,
} from "@watchpost/contract"
import { Equal, Record, Schema, Struct, type Types } from "effect"
import { useTranslation } from "react-i18next"

import { mutationToast } from "#/shared/query/mutations.ts"
import { formDecoder, nullableIntStringSchema } from "#/shared/schema.ts"
import { AppForm, useAppForm } from "@/components/form/form.tsx"
import { SettingsCard, SettingsRow } from "@/components/settings-card.tsx"
import { UnsavedChangesBlocker } from "@/components/unsaved-changes-blocker.tsx"

import { projectConfigQueries, useUpdateProjectConfig } from "./queries.ts"

const quotaSchema = Schema.Struct({
  eventQuotaPerHour: nullableIntStringSchema(
    ProjectConfigSchema.fields.eventQuotaPerHour.to.value,
    "invalid",
  ),
  transactionQuotaPerHour: nullableIntStringSchema(
    ProjectConfigSchema.fields.transactionQuotaPerHour.to.value,
    "invalid",
  ),
})
const quotaForm = formDecoder(quotaSchema)
const formatQuotas = Schema.encodeSync(quotaSchema)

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
  const current = Struct.pick(config.data, Record.keys(quotaSchema.fields))
  const form = useAppForm({
    defaultValues: formatQuotas(current),
    validators: { onDynamic: quotaForm.validator(() => t("quotas.config.invalid")) },
    onSubmit: async ({ value }) => {
      const parsed = quotaForm.parse(value)
      const payload: Types.Mutable<UpdateProjectConfigArgs["payload"]> = {}
      for (const key of Record.keys(quotaSchema.fields)) {
        if (!Equal.equals(parsed[key], config.data[key])) payload[key] = parsed[key]
      }
      if (Object.keys(payload).length > 0) {
        await update.mutateAsync(
          payload,
          mutationToast({ success: t("quotas.saved"), error: t("quotas.saveFailed") }),
        )
      }
      form.reset(formatQuotas(parsed))
    },
  })
  return (
    <SettingsCard title={t("quotas.config.title")} description={t("quotas.config.description")}>
      <AppForm form={form}>
        <SettingsRow
          label={t("quotas.config.error")}
          description={t("quotas.config.errorDescription")}
        >
          <form.AppField name="eventQuotaPerHour">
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
          <form.AppField name="transactionQuotaPerHour">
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
              unchanged: quotaForm.unchanged(state.values, current),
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
