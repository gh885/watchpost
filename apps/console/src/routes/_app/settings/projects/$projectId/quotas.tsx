import { useQuery, useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { Equal, Option } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import {
  projectConfigQueries,
  useProjects,
  useUpdateProjectConfig,
} from "#/domains/projects/queries.ts"
import { SettingsCard, SettingsPage, SettingsRow } from "#/domains/settings/SettingsCard.tsx"
import { ProjectUsageChart } from "#/domains/usage/ProjectUsageChart.tsx"
import { usageQueries, type UsageCategory } from "#/domains/usage/queries.ts"
import { categoryLabel, outcomeLabel } from "#/domains/usage/series.ts"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { UnsavedChangesBlocker } from "#/layout/RouteFeedback.tsx"
import { numberFormat } from "#/shared/lib/format.ts"
import { QueryError } from "#/shared/query/feedback.tsx"
import { mutationToast } from "#/shared/query/mutations.ts"
import { pageHead } from "#/shared/router/route.ts"
import { AppForm, Skeleton, Tabs, TabsList, TabsTrigger, useAppForm } from "@/index.ts"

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

export const Route = createFileRoute("/_app/settings/projects/$projectId/quotas")({
  loader: ({ context, params }) =>
    context.queryClient.query(projectConfigQueries.detail(params.projectId)),
  head: pageHead("settings:quotas.title"),
  component: ProjectQuotasRoute,
})

function ProjectQuotasRoute() {
  const { projectId } = Route.useParams()
  const { t } = useTranslation("settings")
  const project = useProjects(projectId).project
  if (project === undefined) return null
  return (
    <>
      <PageHeader title={t("quotas.title")} />
      <SettingsPage>
        <QuotaConfigCard projectId={projectId} canAdmin={project.canAdmin} />
        <ProjectUsageCard projectId={projectId} />
      </SettingsPage>
    </>
  )
}

function QuotaConfigCard({
  projectId,
  canAdmin,
}: {
  readonly projectId: string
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

function ProjectUsageCard({ projectId }: { readonly projectId: string }) {
  const { t, i18n } = useTranslation("settings")
  const [category, setCategory] = useState<UsageCategory>("error")
  const query = useQuery(usageQueries.project(projectId, category))
  const format = numberFormat(i18n.language)
  const totals = (query.data?.buckets ?? []).reduce(
    (sum, bucket) => ({
      accepted: sum.accepted + bucket.accepted,
      rateLimited: sum.rateLimited + bucket.rate_limited,
      invalid: sum.invalid + bucket.invalid,
      clientDiscard: sum.clientDiscard + bucket.client_discard,
    }),
    { accepted: 0, rateLimited: 0, invalid: 0, clientDiscard: 0 },
  )
  const hasData = Object.values(totals).some((value) => value > 0)
  const quota =
    query.data === undefined
      ? undefined
      : Option.getOrNull(
          category === "transaction" ? query.data.transactionQuota : query.data.quota,
        )
  return (
    <SettingsCard
      title={t("quotas.usage.title")}
      description={t("quotas.usage.description")}
      action={
        <Tabs
          value={category}
          onValueChange={(next: unknown) => {
            if (next === "error" || next === "transaction") setCategory(next)
          }}
        >
          <TabsList>
            <TabsTrigger value="error">{categoryLabel(t, "error")}</TabsTrigger>
            <TabsTrigger value="transaction">{categoryLabel(t, "transaction")}</TabsTrigger>
          </TabsList>
        </Tabs>
      }
    >
      <div className="flex flex-col gap-4 p-4">
        {query.isPending ? (
          <Skeleton className="h-56 w-full" />
        ) : query.isLoadingError ? (
          <QueryError
            onRetry={() => {
              void query.refetch()
            }}
          />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
              <span className="text-muted-foreground">
                {t("quotas.usage.quota")}:
                <strong className="ml-1.5 font-medium text-foreground">
                  {quota === null || quota === undefined
                    ? t("quotas.usage.unlimited")
                    : format.format(quota)}
                </strong>
              </span>
              {(["accepted", "rateLimited", "invalid", "clientDiscard"] as const).map((key) => (
                <span key={key} className="flex items-baseline gap-1.5">
                  <span className="text-muted-foreground">{outcomeLabel(t, key)}</span>
                  <span className="font-medium text-foreground tabular-nums">
                    {format.format(totals[key])}
                  </span>
                </span>
              ))}
            </div>
            {hasData ? (
              <ProjectUsageChart
                buckets={query.data.buckets}
                ariaLabel={t("quotas.usage.chartAria", { category: categoryLabel(t, category) })}
              />
            ) : (
              <p className="flex h-56 items-center justify-center text-sm text-muted-foreground">
                {t("quotas.usage.empty")}
              </p>
            )}
          </>
        )}
      </div>
    </SettingsCard>
  )
}
