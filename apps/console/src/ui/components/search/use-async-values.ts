import { useDebouncedValue } from "@tanstack/react-pacer"
import { skipToken, useQuery } from "@tanstack/react-query"

import type { DraftContext, SearchFilterValueOption } from "./query.ts"

const ASYNC_DEBOUNCE_MS = 200
const ASYNC_STALE_TIME_MS = 30_000
const TOKEN_SEPARATOR = "\u0000"

function useDebouncedAsyncQuery(
  key: string | undefined,
  value: string,
): { readonly key: string | undefined; readonly value: string } {
  const active = key !== undefined && value !== ""
  const token = active ? `${key}${TOKEN_SEPARATOR}${value}` : ""
  const [debouncedToken] = useDebouncedValue(token, { wait: ASYNC_DEBOUNCE_MS })
  if (!active || debouncedToken === "") return { key, value: "" }
  const separator = debouncedToken.indexOf(TOKEN_SEPARATOR)
  const debouncedKey = debouncedToken.slice(0, separator)
  const debouncedValue = debouncedToken.slice(separator + 1)
  return debouncedKey === key ? { key, value: debouncedValue } : { key, value: "" }
}

export function useAsyncSearchValues(
  draftContext: DraftContext,
  focused: boolean,
  scope: string,
): {
  readonly asyncValues: readonly SearchFilterValueOption[] | undefined
  readonly asyncLoading: boolean
} {
  const asyncGetter = draftContext.kind === "values" ? draftContext.filterKey.getValues : undefined
  const asyncKey =
    draftContext.kind === "values" && asyncGetter !== undefined
      ? draftContext.filterKey.key
      : undefined
  const asyncValuePart = draftContext.kind === "values" ? draftContext.valuePart : ""
  const debouncedAsync = useDebouncedAsyncQuery(asyncKey, asyncValuePart)

  const asyncQuery = useQuery({
    queryKey: ["search-bar-values", scope, asyncKey ?? "", debouncedAsync.value] as const,
    queryFn:
      asyncGetter !== undefined
        ? ({ signal }) => asyncGetter(debouncedAsync.value, signal)
        : skipToken,
    enabled: focused && asyncGetter !== undefined && debouncedAsync.key === asyncKey,
    staleTime: ASYNC_STALE_TIME_MS,
    placeholderData: (previousData, previousQuery) =>
      previousQuery?.queryKey[1] === scope && previousQuery.queryKey[2] === (asyncKey ?? "")
        ? previousData
        : undefined,
  })

  const asyncValues = asyncKey === undefined ? undefined : asyncQuery.data
  const asyncPending =
    focused &&
    asyncKey !== undefined &&
    (debouncedAsync.value !== asyncValuePart || asyncQuery.isFetching || asyncQuery.isPending)
  const asyncLoading = asyncPending && (asyncValues === undefined || asyncValues.length === 0)
  return { asyncValues, asyncLoading }
}
