import { useSuspenseQuery } from "@tanstack/react-query"
import {
  MAX_FILTER_PATTERN_LENGTH,
  MAX_FILTER_PATTERNS,
  type InboundFiltersPatch,
  type ProjectId,
  type UpdateProjectConfigArgs,
} from "@watchpost/contract"
import { Equal, Record, Schema, SchemaGetter, Struct, type Types } from "effect"
import { useTranslation } from "react-i18next"

import { mutationToast } from "#/shared/query/mutations.ts"
import { formDecoder } from "#/shared/schema.ts"
import { AppForm, useAppForm } from "@/components/form/form.tsx"
import { SettingsCard, SettingsRow } from "@/components/settings-card.tsx"
import { Switch } from "@/components/ui/switch.tsx"
import { UnsavedChangesBlocker } from "@/components/unsaved-changes-blocker.tsx"

import { projectConfigQueries, useUpdateProjectConfig } from "./queries.ts"

const parseLines = (raw: string): readonly string[] => {
  const seen = new Set<string>()
  const lines: string[] = []
  for (const part of raw.split(/\r?\n/)) {
    const trimmed = part.trim()
    if (trimmed === "" || seen.has(trimmed)) continue
    seen.add(trimmed)
    lines.push(trimmed)
  }
  return lines
}

const formatLines = (lines: readonly string[]): string => lines.join("\n")

const customRuleLinesSchema = Schema.String.pipe(
  Schema.decodeTo(Schema.Array(Schema.String), {
    decode: SchemaGetter.transform((raw: string) => parseLines(raw)),
    encode: SchemaGetter.transform((lines: readonly string[]) => formatLines(lines)),
  }),
  Schema.check(
    Schema.makeFilter((lines: readonly string[]) => {
      if (lines.length > MAX_FILTER_PATTERNS) return "tooManyLines"
      if (lines.some((line) => line.length > MAX_FILTER_PATTERN_LENGTH)) return "lineTooLong"
      return true
    }),
  ),
)

const customRulesSchema = Schema.Struct({
  allowedDomains: customRuleLinesSchema,
  errorMessages: customRuleLinesSchema,
  releases: customRuleLinesSchema,
  clientIps: customRuleLinesSchema,
  ignoreTransactions: customRuleLinesSchema,
})
const customRules = formDecoder(customRulesSchema)
const formatRules = Schema.encodeSync(customRulesSchema)
const ruleKeys = Record.keys(customRulesSchema.fields)
type CustomRulesFormValues = typeof customRulesSchema.Encoded

export function BuiltinFiltersCard({
  projectId,
  canAdmin,
}: {
  readonly projectId: ProjectId
  readonly canAdmin: boolean
}) {
  const { t } = useTranslation("settings")
  const config = useSuspenseQuery(projectConfigQueries.detail(projectId))
  const update = useUpdateProjectConfig(projectId)
  const { filters } = config.data

  const rows = [
    {
      key: "browserExtensions",
      label: t("filters.builtin.browserExtensions"),
      description: t("filters.builtin.browserExtensionsDescription"),
    },
    {
      key: "localhost",
      label: t("filters.builtin.localhost"),
      description: t("filters.builtin.localhostDescription"),
    },
    {
      key: "webCrawlers",
      label: t("filters.builtin.webCrawlers"),
      description: t("filters.builtin.webCrawlersDescription"),
    },
  ] as const

  return (
    <SettingsCard title={t("filters.builtin.title")} description={t("filters.builtin.description")}>
      {rows.map((row) => (
        <SettingsRow key={row.key} label={row.label} description={row.description}>
          <Switch
            checked={filters[row.key]}
            disabled={!canAdmin || update.isPending}
            aria-label={row.label}
            onCheckedChange={(checked) => {
              update.mutate(
                { filters: { [row.key]: checked } },
                mutationToast({ success: t("filters.saved"), error: t("filters.saveFailed") }),
              )
            }}
          />
        </SettingsRow>
      ))}
    </SettingsCard>
  )
}

export function CustomFiltersCard({
  projectId,
  canAdmin,
}: {
  readonly projectId: ProjectId
  readonly canAdmin: boolean
}) {
  const { t } = useTranslation("settings")
  const config = useSuspenseQuery(projectConfigQueries.detail(projectId))
  const update = useUpdateProjectConfig(projectId)

  const current = Struct.pick(
    { ...config.data.filters, allowedDomains: config.data.allowedDomains },
    ruleKeys,
  )
  const form = useAppForm({
    defaultValues: formatRules(current),
    validators: {
      onDynamic: customRules.validator((key) =>
        key === "tooManyLines"
          ? t("filters.custom.tooManyLines", { max: MAX_FILTER_PATTERNS })
          : t("filters.custom.lineTooLong", { max: MAX_FILTER_PATTERN_LENGTH }),
      ),
    },
    onSubmit: async ({ value }) => {
      const parsed = customRules.parse(value)
      const payload: Types.Mutable<UpdateProjectConfigArgs["payload"]> = {}
      const filters: Types.Mutable<InboundFiltersPatch> = {}
      for (const key of ruleKeys) {
        if (Equal.equals(parsed[key], current[key])) continue
        if (key === "allowedDomains") payload.allowedDomains = parsed[key]
        else filters[key] = parsed[key]
      }
      if (Object.keys(filters).length > 0) payload.filters = filters
      if (Object.keys(payload).length === 0) return
      await update.mutateAsync(
        payload,
        mutationToast({ success: t("filters.saved"), error: t("filters.saveFailed") }),
      )
      form.reset(formatRules(parsed))
    },
  })

  const fields: readonly {
    readonly name: keyof CustomRulesFormValues
    readonly label: string
    readonly description: string
    readonly placeholder: string
  }[] = [
    {
      name: "allowedDomains",
      label: t("filters.custom.allowedDomains"),
      description: t("filters.custom.allowedDomainsDescription"),
      placeholder: t("filters.custom.allowedDomainsPlaceholder"),
    },
    {
      name: "errorMessages",
      label: t("filters.custom.errorMessages"),
      description: t("filters.custom.errorMessagesDescription"),
      placeholder: t("filters.custom.errorMessagesPlaceholder"),
    },
    {
      name: "releases",
      label: t("filters.custom.releases"),
      description: t("filters.custom.releasesDescription"),
      placeholder: t("filters.custom.releasesPlaceholder"),
    },
    {
      name: "clientIps",
      label: t("filters.custom.clientIps"),
      description: t("filters.custom.clientIpsDescription"),
      placeholder: t("filters.custom.clientIpsPlaceholder"),
    },
    {
      name: "ignoreTransactions",
      label: t("filters.custom.ignoreTransactions"),
      description: t("filters.custom.ignoreTransactionsDescription"),
      placeholder: t("filters.custom.ignoreTransactionsPlaceholder"),
    },
  ]

  return (
    <SettingsCard title={t("filters.custom.title")} description={t("filters.custom.description")}>
      <AppForm form={form}>
        {fields.map((item) => (
          <SettingsRow key={item.name} label={item.label} description={item.description}>
            <form.AppField name={item.name}>
              {(field) => (
                <field.TextareaField
                  fieldClassName="min-w-0 flex-1"
                  rows={3}
                  disabled={!canAdmin}
                  placeholder={item.placeholder}
                  aria-label={item.label}
                  className="font-mono text-xs"
                />
              )}
            </form.AppField>
          </SettingsRow>
        ))}
        <div className="flex justify-end border-t px-4 py-3">
          <form.Subscribe
            selector={(state) => ({
              unchanged: customRules.unchanged(state.values, current),
              submitting: state.isSubmitting,
            })}
          >
            {({ unchanged, submitting }) => (
              <>
                <UnsavedChangesBlocker when={canAdmin && !unchanged && !submitting} />
                <form.SubmitButton disabled={!canAdmin || unchanged || update.isPending}>
                  {t("filters.save")}
                </form.SubmitButton>
              </>
            )}
          </form.Subscribe>
        </div>
      </AppForm>
    </SettingsCard>
  )
}
