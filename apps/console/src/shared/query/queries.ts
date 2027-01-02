import {
  infiniteQueryOptions,
  queryOptions,
  skipToken,
  type InfiniteData,
  type QueryFunctionContext,
  type QueryKey,
  type UnusedSkipTokenInfiniteOptions,
} from "@tanstack/react-query"
import type { Cursor, ListIssuesArgs, OrganizationId, ProjectId } from "@watchpost/contract"
import { type Effect, Option } from "effect"

import { runApi, type ApiClient } from "#/shared/api/client.ts"

export const initialCursor: Cursor | undefined = undefined
export const initialListCursor: ListIssuesArgs["query"]["cursor"] = undefined

export function prefetch(promise: Promise<unknown>): void {
  void promise.catch(() => undefined)
}

export const hasId = <T extends string>(value?: T): value is T =>
  value !== undefined && value !== ""

export const organizationScope = (organizationId?: OrganizationId) =>
  ["organizations", organizationId] as const

export const projectScope = (projectId?: ProjectId) => ["projects", projectId] as const

export const dedupePages = <TPage, TItem>(
  pages: readonly TPage[],
  itemsOf: (page: TPage) => readonly TItem[],
  keyOf: (item: TItem) => string,
): TItem[] => [
  ...new Map(pages.flatMap(itemsOf).map((item) => [keyOf(item), item] as const)).values(),
]

export type CursorPage = { readonly nextCursor: Option.Option<Cursor> }

export type ApiCall<TData, TError> = (api: ApiClient["Service"]) => Effect.Effect<TData, TError>

export type PageFetcher<TPage extends CursorPage, TError> = (
  api: ApiClient["Service"],
  cursor: Cursor | undefined,
) => Effect.Effect<TPage, TError>

export type ApiInfiniteOptions<TPage, TData, TError> = UnusedSkipTokenInfiniteOptions<
  TPage,
  TError,
  TData,
  QueryKey,
  Cursor | undefined
>

const pageQueryFn =
  <TPage extends CursorPage, TError>(fetchPage: PageFetcher<TPage, TError>) =>
  ({ pageParam, signal }: QueryFunctionContext<QueryKey, Cursor | undefined>) =>
    runApi((api) => fetchPage(api, pageParam), signal)

export const apiQuery = <TData, TError = Error>(queryKey: QueryKey, call: ApiCall<TData, TError>) =>
  queryOptions<TData, TError, TData>({
    queryKey,
    queryFn: ({ signal }) => runApi(call, signal),
  })

export const apiQueryWhen = <TData, TError = Error>(
  queryKey: QueryKey,
  call: ApiCall<TData, TError> | undefined,
) =>
  queryOptions<TData, TError, TData>({
    queryKey,
    queryFn:
      call === undefined ? skipToken : ({ signal }: QueryFunctionContext) => runApi(call, signal),
  })

export const apiInfiniteQuery = <TPage extends CursorPage, TError = Error>(
  queryKey: QueryKey,
  fetchPage: PageFetcher<TPage, TError>,
): ApiInfiniteOptions<TPage, InfiniteData<TPage, Cursor | undefined>, TError> =>
  infiniteQueryOptions<
    TPage,
    TError,
    InfiniteData<TPage, Cursor | undefined>,
    QueryKey,
    Cursor | undefined
  >({
    queryKey,
    initialPageParam: initialCursor,
    queryFn: pageQueryFn(fetchPage),
    getNextPageParam: (page: TPage) => Option.getOrUndefined(page.nextCursor),
  })

export const apiInfinitePagesQuery = <TPage extends CursorPage, TData, TError = Error>(
  queryKey: QueryKey,
  fetchPage: PageFetcher<TPage, TError>,
  selectPages: (pages: readonly TPage[]) => TData,
): ApiInfiniteOptions<TPage, TData, TError> =>
  infiniteQueryOptions<TPage, TError, TData, QueryKey, Cursor | undefined>({
    queryKey,
    initialPageParam: initialCursor,
    queryFn: pageQueryFn(fetchPage),
    getNextPageParam: (page: TPage) => Option.getOrUndefined(page.nextCursor),
    select: (data) => selectPages(data.pages),
  })
