import { useSuspenseQuery } from "@tanstack/react-query"
import {
  MAX_FILTER_PATTERN_LENGTH,
  MAX_FILTER_PATTERNS,
  type InboundFiltersPatch,
  type ProjectId,
  type UpdateProjectConfigArgs,
} from "@watchpost/contract"
import { Option, Schema, SchemaGetter } from "effect"
import { useTranslation } from "react-i18next"

import { mutationToast } from "#/shared/query/mutations.ts"
import { localizedStandardSchema } from "#/shared/schema.ts"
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

const decodeCustomRuleLines = Schema.decodeOption(customRuleLinesSchema)

const sameLines = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && left.every((value, index) => value === right[index])

type BuiltinFilterKey = "browserExtensions" | "localhost" | "webCrawlers"

type CustomRulesFormValues = {
  readonly allowedDomains: string
  readonly errorMessages: string
  readonly releases: string
  readonly clientIps: string
  readonly ignoreTransactions: string
}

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

  const toggleFilter = (key: BuiltinFilterKey, checked: boolean) => {
    const patch: InboundFiltersPatch =
      key === "browserExtensions"
        ? { browserExtensions: checked }
        : key === "localhost"
          ? { localhost: checked }
          : { webCrawlers: checked }
    update.mutate(
      { filters: patch },
      mutationToast({ success: t("filters.saved"), error: t("filters.saveFailed") }),
    )
  }

  const rows: readonly {
    readonly key: BuiltinFilterKey
    readonly label: string
    readonly description: string
    readonly checked: boolean
  }[] = [
    {
      key: "browserExtensions",
      label: t("filters.builtin.browserExtensions"),
      description: t("filters.builtin.browserExtensionsDescription"),
      checked: filters.browserExtensions,
    },
    {
      key: "localhost",
      label: t("filters.builtin.localhost"),
      description: t("filters.builtin.localhostDescription"),
      checked: filters.localhost,
    },
    {
      key: "webCrawlers",
      label: t("filters.builtin.webCrawlers"),
      description: t("filters.builtin.webCrawlersDescription"),
      checked: filters.webCrawlers,
    },
  ]

  return (
    <SettingsCard title={t("filters.builtin.title")} description={t("filters.builtin.description")}>
      {rows.map((row) => (
        <SettingsRow key={row.key} label={row.label} description={row.description}>
          <Switch
            checked={row.checked}
            disabled={!canAdmin || update.isPending}
            aria-label={row.label}
            onCheckedChange={(checked) => {
              toggleFilter(row.key, checked)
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

  const initial: CustomRulesFormValues = {
    allowedDomains: formatLines(config.data.allowedDomains),
    errorMessages: formatLines(config.data.filters.errorMessages),
    releases: formatLines(config.data.filters.releases),
    clientIps: formatLines(config.data.filters.clientIps),
    ignoreTransactions: formatLines(config.data.filters.ignoreTransactions),
  }

  const lineValidator = localizedStandardSchema(customRuleLinesSchema, (key) =>
    key === "tooManyLines"
      ? t("filters.custom.tooManyLines", { max: MAX_FILTER_PATTERNS })
      : t("filters.custom.lineTooLong", { max: MAX_FILTER_PATTERN_LENGTH }),
  )

  const form = useAppForm({
    defaultValues: initial,
    onSubmit: async ({ value }) => {
      const allowedDomains = decodeCustomRuleLines(value.allowedDomains)
      const errorMessages = decodeCustomRuleLines(value.errorMessages)
      const releases = decodeCustomRuleLines(value.releases)
      const clientIps = decodeCustomRuleLines(value.clientIps)
      const ignoreTransactions = decodeCustomRuleLines(value.ignoreTransactions)
      if (
        Option.isNone(allowedDomains) ||
        Option.isNone(errorMessages) ||
        Option.isNone(releases) ||
        Option.isNone(clientIps) ||
        Option.isNone(ignoreTransactions)
      ) {
        return
      }
      const parsed = {
        allowedDomains: allowedDomains.value,
        errorMessages: errorMessages.value,
        releases: releases.value,
        clientIps: clientIps.value,
        ignoreTransactions: ignoreTransactions.value,
      }
      const nextFilters: {
        errorMessages?: readonly string[]
        releases?: readonly string[]
        clientIps?: readonly string[]
        ignoreTransactions?: readonly string[]
      } = {}
      if (!sameLines(parsed.errorMessages, config.data.filters.errorMessages)) {
        nextFilters.errorMessages = parsed.errorMessages
      }
      if (!sameLines(parsed.releases, config.data.filters.releases)) {
        nextFilters.releases = parsed.releases
      }
      if (!sameLines(parsed.clientIps, config.data.filters.clientIps)) {
        nextFilters.clientIps = parsed.clientIps
      }
      if (!sameLines(parsed.ignoreTransactions, config.data.filters.ignoreTransactions)) {
        nextFilters.ignoreTransactions = parsed.ignoreTransactions
      }
      const payload: {
        allowedDomains?: readonly string[]
        filters?: InboundFiltersPatch
      } = {}
      if (!sameLines(parsed.allowedDomains, config.data.allowedDomains)) {
        payload.allowedDomains = parsed.allowedDomains
      }
      if (Object.keys(nextFilters).length > 0) {
        payload.filters = nextFilters
      }
      if (Object.keys(payload).length === 0) return

      try {
        await update.mutateAsync(
          payload satisfies UpdateProjectConfigArgs["payload"],
          mutationToast({ success: t("filters.saved"), error: t("filters.saveFailed") }),
        )
      } catch {
        return
      }
      form.reset({
        allowedDomains: formatLines(parsed.allowedDomains),
        errorMessages: formatLines(parsed.errorMessages),
        releases: formatLines(parsed.releases),
        clientIps: formatLines(parsed.clientIps),
        ignoreTransactions: formatLines(parsed.ignoreTransactions),
      })
    },
  })

  const isUnchanged = (values: CustomRulesFormValues): boolean =>
    sameLines(parseLines(values.allowedDomains), config.data.allowedDomains) &&
    sameLines(parseLines(values.errorMessages), config.data.filters.errorMessages) &&
    sameLines(parseLines(values.releases), config.data.filters.releases) &&
    sameLines(parseLines(values.clientIps), config.data.filters.clientIps) &&
    sameLines(parseLines(values.ignoreTransactions), config.data.filters.ignoreTransactions)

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
            <form.AppField name={item.name} validators={{ onDynamic: lineValidator }}>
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
              unchanged: isUnchanged(state.values),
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
