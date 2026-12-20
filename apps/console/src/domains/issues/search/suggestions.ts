import type { QueryClient } from "@tanstack/react-query"
import type { TFunction } from "i18next"

import { issueQueries } from "#/domains/issues/queries.ts"
import type { SearchFilterKeyOption, SearchFilterValueOption } from "@/index.ts"

export type TagCount = {
  readonly value: string
  readonly count: number
}

const fetchTagValues = async (
  queryClient: QueryClient,
  projectId: string | undefined,
  key: string,
  searchTerm: string,
): Promise<readonly SearchFilterValueOption[]> => {
  if (projectId === undefined || projectId === "") return []
  try {
    return (await queryClient.query(issueQueries.tagValues(projectId, key, searchTerm))).values
  } catch {
    return []
  }
}

const fetchTagKeys = async (
  queryClient: QueryClient,
  projectId: string | undefined,
  searchTerm: string,
): Promise<readonly TagCount[]> => {
  if (projectId === undefined || projectId === "") return []
  try {
    return (
      await queryClient.query(
        issueQueries.tagKeys(projectId, searchTerm, searchTerm === "" ? 50 : 20),
      )
    ).keys
  } catch {
    return []
  }
}

export const tagValuesLoader =
  (queryClient: QueryClient, projectId: string | undefined, key: string) =>
  (searchTerm: string): Promise<readonly SearchFilterValueOption[]> =>
    fetchTagValues(queryClient, projectId, key, searchTerm)

export const hasFilterValuesLoader =
  ({
    queryClient,
    projectId,
    builtinKeys,
    isKnownKey,
  }: {
    readonly queryClient: QueryClient
    readonly projectId: string | undefined
    readonly builtinKeys: readonly string[]
    readonly isKnownKey: (key: string) => boolean
  }) =>
  async (searchTerm: string): Promise<readonly SearchFilterValueOption[]> => {
    const wanted = searchTerm.toLowerCase()
    const builtin = builtinKeys.filter((key) => key.includes(wanted)).map((key) => ({ value: key }))
    const custom = (await fetchTagKeys(queryClient, projectId, searchTerm))
      .filter((item) => !isKnownKey(item.value.toLowerCase()))
      .map((item) => ({ value: item.value, count: item.count }))
    return [...builtin, ...custom]
  }

export const customTagKeyOptions = ({
  queryClient,
  t,
  projectId,
  customKeys,
  isKnownKey,
}: {
  readonly queryClient: QueryClient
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
      getValues: tagValuesLoader(queryClient, projectId, item.value),
    }))
