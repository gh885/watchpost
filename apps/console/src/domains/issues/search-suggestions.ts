import { Effect } from "effect"
import type { TFunction } from "i18next"

import { ApiClient, apiRuntime } from "#/shared/api/client.ts"
import { decodeProjectId } from "#/shared/api/ids.ts"
import type { SearchFilterKeyOption, SearchFilterValueOption } from "@/components/search/query.ts"

export type TagCount = {
  readonly value: string
  readonly count: number
}

const fetchTagValues = async (
  projectId: string | undefined,
  key: string,
  searchTerm: string,
  signal?: AbortSignal,
): Promise<readonly SearchFilterValueOption[]> => {
  if (projectId === undefined || projectId === "") return []
  try {
    return (
      await apiRuntime.runPromise(
        Effect.flatMap(ApiClient, (api) =>
          api.issues.getIssueTagValues({
            params: { projectId: decodeProjectId(projectId) },
            query: { key, ...(searchTerm !== "" ? { search: searchTerm } : {}), limit: 20 },
          }),
        ),
        { signal },
      )
    ).values
  } catch {
    return []
  }
}

const fetchTagKeys = async (
  projectId: string | undefined,
  searchTerm: string,
  signal?: AbortSignal,
): Promise<readonly TagCount[]> => {
  if (projectId === undefined || projectId === "") return []
  try {
    return (
      await apiRuntime.runPromise(
        Effect.flatMap(ApiClient, (api) =>
          api.issues.getIssueTagKeys({
            params: { projectId: decodeProjectId(projectId) },
            query: { ...(searchTerm !== "" ? { search: searchTerm } : {}), limit: 20 },
          }),
        ),
        { signal },
      )
    ).keys
  } catch {
    return []
  }
}

export const tagValuesLoader =
  (projectId: string | undefined, key: string) =>
  (searchTerm: string, signal?: AbortSignal): Promise<readonly SearchFilterValueOption[]> =>
    fetchTagValues(projectId, key, searchTerm, signal)

export const hasFilterValuesLoader =
  ({
    projectId,
    builtinKeys,
    isKnownKey,
  }: {
    readonly projectId: string | undefined
    readonly builtinKeys: readonly string[]
    readonly isKnownKey: (key: string) => boolean
  }) =>
  async (searchTerm: string, signal?: AbortSignal): Promise<readonly SearchFilterValueOption[]> => {
    const wanted = searchTerm.toLowerCase()
    const builtin = builtinKeys.filter((key) => key.includes(wanted)).map((key) => ({ value: key }))
    const custom = (await fetchTagKeys(projectId, searchTerm, signal))
      .filter((item) => !isKnownKey(item.value.toLowerCase()))
      .map((item) => ({ value: item.value, count: item.count }))
    return [...builtin, ...custom]
  }

export const customTagKeyOptions = ({
  t,
  projectId,
  customKeys,
  isKnownKey,
}: {
  readonly t: TFunction<"issues">
  readonly projectId: string | undefined
  readonly customKeys: readonly TagCount[]
  readonly isKnownKey: (key: string) => boolean
}): readonly SearchFilterKeyOption[] =>
  customKeys
    .filter((item) => !isKnownKey(item.value.toLowerCase()))
    .map((item) => ({
      key: item.value,
      description: t("search.keyTag", { key: item.value }),
      getValues: tagValuesLoader(projectId, item.value),
    }))
