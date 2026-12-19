import {
  infiniteQueryOptions,
  queryOptions,
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
} from "@tanstack/react-query"
import type {
  Cursor,
  GetIssueArgs,
  Issue,
  IssueActivityCursor,
  IssuePriority,
  IssueStatus,
  IssueTagSort,
  ListIssuesArgs,
  SavedIssueViewInput,
} from "@watchpost/contract"
import { Effect, Option } from "effect"

import { ApiClient, apiRuntime } from "#/shared/api/client.ts"
import { decodeEventId, decodeIssueId, decodeProjectId } from "#/shared/api/ids.ts"
import { uniqueBy } from "#/shared/lib/array.ts"
import { resolveRangeWindow } from "#/shared/lib/time.ts"
import { useInvalidatingMutation } from "#/shared/query/mutations.ts"
import { hasId, projectScope } from "#/shared/query/scopes.ts"

export type IssueArchiveOptions = {
  readonly ignoreDuration?: number
  readonly ignoreCount?: number
  readonly ignoreWindow?: number
  readonly ignoreUserCount?: number
  readonly ignoreUserWindow?: number
}

export type IssueStatusUpdate = {
  readonly status: IssueStatus
  readonly resolvedInNextRelease?: boolean
} & IssueArchiveOptions

export type IssueFilters = Omit<ListIssuesArgs["query"], "cursor" | "limit">

export type IssueListFilters = Omit<IssueFilters, "start" | "end"> & {
  readonly range?: string
  readonly start?: number
  readonly end?: number
}

export type IssueDetailFilters = Pick<GetIssueArgs["query"], "environment" | "start" | "end">

export type IssueEventFilters = IssueDetailFilters & { readonly query?: string }

export type IssueTagsFilters = {
  readonly environment?: string
  readonly start?: number
  readonly end?: number
  readonly key?: string
  readonly search?: string
  readonly sort: IssueTagSort
  readonly offset: number
}

const DEFAULT_ISSUES_RANGE_SECONDS = 7 * 24 * 3600

const statusPayload = (input: IssueStatus | IssueStatusUpdate) =>
  typeof input === "string" ? { status: input } : input

const issueParams = (projectId: string, issueId: string) => ({
  projectId: decodeProjectId(projectId),
  issueId: decodeIssueId(issueId),
})

const decodeIssueIds = (ids: readonly string[]) => ids.map((id) => decodeIssueId(id))

export const issueQueries = {
  all: (projectId?: string) => [...projectScope(projectId), "issues"] as const,
  lists: (projectId?: string) => [...issueQueries.all(projectId), "list"] as const,
  list: (projectId?: string, filters: IssueListFilters = {}, enabled = true) =>
    infiniteQueryOptions({
      queryKey: [...issueQueries.lists(projectId), filters] as const,
      initialPageParam: undefined as Cursor | undefined,
      queryFn:
        enabled && hasId(projectId)
          ? ({ pageParam, signal }) => {
              const { range, start, end, ...rest } = filters
              const win =
                range === undefined ? { start, end } : resolveRangeWindow(range, start, end)
              return apiRuntime.runPromise(
                Effect.flatMap(ApiClient, (api) =>
                  api.issues.listIssues({
                    params: { projectId: decodeProjectId(projectId) },
                    query: {
                      ...rest,
                      start:
                        win.start ?? Math.floor(Date.now() / 1000) - DEFAULT_ISSUES_RANGE_SECONDS,
                      ...(win.end === undefined ? {} : { end: win.end }),
                      ...(pageParam === undefined ? {} : { cursor: pageParam }),
                      limit: 50,
                    },
                  }),
                ),
                { signal },
              )
            }
          : skipToken,
      getNextPageParam: (page) => Option.getOrUndefined(page.nextCursor),
      select: (data) =>
        uniqueBy(
          data.pages.flatMap((page) => page.issues),
          (issue) => issue.id,
        ),
    }),
  details: (projectId?: string) => [...issueQueries.all(projectId), "detail"] as const,
  detailScope: (projectId?: string, issueId?: string) =>
    [...issueQueries.details(projectId), issueId] as const,
  overviewPrefix: (projectId?: string, issueId?: string) =>
    [...issueQueries.detailScope(projectId, issueId), "overview"] as const,
  detail: (projectId?: string, issueId?: string, filters: IssueDetailFilters = {}) =>
    queryOptions({
      queryKey: [...issueQueries.overviewPrefix(projectId, issueId), filters] as const,
      queryFn:
        hasId(projectId) && hasId(issueId)
          ? ({ signal }) =>
              apiRuntime.runPromise(
                Effect.flatMap(ApiClient, (api) =>
                  api.issues.getIssue({ params: issueParams(projectId, issueId), query: filters }),
                ),
                { signal },
              )
          : skipToken,
    }),
  event: (
    projectId?: string,
    issueId?: string,
    { eventId, query, ...filters }: IssueEventFilters & { readonly eventId?: string } = {},
    enabled = true,
  ) => {
    const search = query === undefined ? {} : { query }
    return queryOptions({
      queryKey: [
        ...issueQueries.detailScope(projectId, issueId),
        "event",
        {
          ...filters,
          ...search,
          ...(eventId === undefined ? {} : { eventId }),
        },
      ] as const,
      queryFn:
        enabled && hasId(projectId) && hasId(issueId)
          ? ({ signal }) =>
              apiRuntime.runPromise(
                Effect.flatMap(ApiClient, (api) =>
                  api.issues.selectIssueEvent({
                    params: issueParams(projectId, issueId),
                    query: {
                      ...filters,
                      ...search,
                      ...(eventId === undefined ? {} : { eventId: decodeEventId(eventId) }),
                    },
                  }),
                ),
                { signal },
              )
          : skipToken,
    })
  },
  tags: (
    projectId?: string,
    issueId?: string,
    filters: IssueTagsFilters = { sort: "-count", offset: 0 },
  ) => {
    const { environment, start, end, key, search, sort, offset } = filters
    return queryOptions({
      queryKey: [...issueQueries.detailScope(projectId, issueId), "tags", filters] as const,
      queryFn:
        hasId(projectId) && hasId(issueId)
          ? ({ signal }) =>
              apiRuntime.runPromise(
                Effect.flatMap(ApiClient, (api) =>
                  api.issues.listIssueTags({
                    params: issueParams(projectId, issueId),
                    query: {
                      ...(environment === undefined ? {} : { environment }),
                      ...(start === undefined ? {} : { start }),
                      ...(end === undefined ? {} : { end }),
                      ...(key === undefined ? {} : { key }),
                      ...(search === undefined ? {} : { search }),
                      sort,
                      limit: 50,
                      offset,
                    },
                  }),
                ),
                { signal },
              )
          : skipToken,
    })
  },
  activities: (projectId?: string, issueId?: string) =>
    infiniteQueryOptions({
      queryKey: [...issueQueries.detailScope(projectId, issueId), "activities"] as const,
      initialPageParam: undefined as IssueActivityCursor | undefined,
      queryFn:
        hasId(projectId) && hasId(issueId)
          ? ({ pageParam, signal }) =>
              apiRuntime.runPromise(
                Effect.flatMap(ApiClient, (api) =>
                  api.issues.listIssueActivity({
                    params: issueParams(projectId, issueId),
                    query: {
                      limit: 20,
                      ...(pageParam === undefined ? {} : { cursor: pageParam }),
                    },
                  }),
                ),
                { signal },
              )
          : skipToken,
      getNextPageParam: (page) => Option.getOrUndefined(page.nextCursor),
    }),
  merges: (projectId?: string, issueId?: string) =>
    queryOptions({
      queryKey: [...issueQueries.detailScope(projectId, issueId), "merges"] as const,
      queryFn:
        hasId(projectId) && hasId(issueId)
          ? ({ signal }) =>
              apiRuntime.runPromise(
                Effect.flatMap(ApiClient, (api) =>
                  api.issues.listMergedIssues({ params: issueParams(projectId, issueId) }),
                ),
                { signal },
              )
          : skipToken,
    }),
  tagValues: (projectId?: string, key?: string, search?: string) => {
    const normalizedSearch = search === "" ? undefined : search
    return queryOptions({
      queryKey: [...issueQueries.all(projectId), "tag-values", key, normalizedSearch] as const,
      queryFn:
        hasId(projectId) && hasId(key)
          ? ({ signal }) =>
              apiRuntime.runPromise(
                Effect.flatMap(ApiClient, (api) =>
                  api.issues.getIssueTagValues({
                    params: { projectId: decodeProjectId(projectId) },
                    query: {
                      key,
                      ...(normalizedSearch === undefined ? {} : { search: normalizedSearch }),
                      limit: 20,
                    },
                  }),
                ),
                { signal },
              )
          : skipToken,
    })
  },
  tagKeys: (projectId?: string, search?: string, limit = 50) => {
    const normalizedSearch = search === "" ? undefined : search
    return queryOptions({
      queryKey: [...issueQueries.all(projectId), "tag-keys", normalizedSearch, limit] as const,
      queryFn: hasId(projectId)
        ? ({ signal }) =>
            apiRuntime.runPromise(
              Effect.flatMap(ApiClient, (api) =>
                api.issues.getIssueTagKeys({
                  params: { projectId: decodeProjectId(projectId) },
                  query: {
                    ...(normalizedSearch === undefined ? {} : { search: normalizedSearch }),
                    limit,
                  },
                }),
              ),
              { signal },
            )
        : skipToken,
    })
  },
  views: (projectId?: string) =>
    queryOptions({
      queryKey: [...issueQueries.all(projectId), "views"] as const,
      queryFn: hasId(projectId)
        ? ({ signal }) =>
            apiRuntime.runPromise(
              Effect.flatMap(ApiClient, (api) =>
                api.issues.listSavedViews({ params: { projectId: decodeProjectId(projectId) } }),
              ),
              { signal },
            )
        : skipToken,
    }),
}

export const useIssueTagValues = (projectId?: string, key?: string) =>
  useQuery(issueQueries.tagValues(projectId, key))

export const useIssueTagKeys = (projectId?: string) => useQuery(issueQueries.tagKeys(projectId))

export const useSavedIssueViews = (projectId?: string) => useQuery(issueQueries.views(projectId))

const useIssueMutation = <A, E, TVariables>(
  keys: readonly QueryKey[],
  operation: (api: ApiClient["Service"], variables: TVariables) => Effect.Effect<A, E>,
) =>
  useInvalidatingMutation(
    (variables: TVariables) =>
      apiRuntime.runPromise(Effect.flatMap(ApiClient, (api) => operation(api, variables))),
    () => keys,
  )

const issueListAndDetails = (projectId: string): readonly QueryKey[] => [
  issueQueries.lists(projectId),
  issueQueries.details(projectId),
]

export const useBatchIssueStatus = (projectId: string) =>
  useIssueMutation(
    issueListAndDetails(projectId),
    (
      api,
      { ids, status }: { readonly ids: readonly string[]; readonly status: IssueStatusUpdate },
    ) =>
      api.issues.setIssuesStatus({
        params: { projectId: decodeProjectId(projectId) },
        payload: { issueIds: decodeIssueIds(ids), ...status },
      }),
  )

export const useMergeIssues = (projectId: string) =>
  useIssueMutation(issueListAndDetails(projectId), (api, issueIds: readonly string[]) =>
    api.issues.mergeIssues({
      params: { projectId: decodeProjectId(projectId) },
      payload: { issueIds: decodeIssueIds(issueIds) },
    }),
  )

export const useUnmergeIssue = (projectId: string, issueId: string) =>
  useIssueMutation(
    [issueQueries.lists(projectId), issueQueries.detailScope(projectId, issueId)],
    (api, mergedIssueId: string) =>
      api.issues.unmergeIssue({
        params: issueParams(projectId, issueId),
        payload: { mergedIssueId: decodeIssueId(mergedIssueId) },
      }),
  )

export const useIssuePriority = (projectId: string) =>
  useIssueMutation(
    issueListAndDetails(projectId),
    (
      api,
      {
        issueIds,
        priority,
      }: { readonly issueIds: readonly string[]; readonly priority: IssuePriority },
    ) =>
      api.issues.setIssuesPriority({
        params: { projectId: decodeProjectId(projectId) },
        payload: { issueIds: decodeIssueIds(issueIds), priority },
      }),
  )

export const useIssueAssignee = (projectId: string) =>
  useIssueMutation(
    issueListAndDetails(projectId),
    (
      api,
      { issueId, assigneeId }: { readonly issueId: string; readonly assigneeId: string | null },
    ) =>
      api.issues.setIssueAssignee({
        params: issueParams(projectId, issueId),
        payload: { assigneeId },
      }),
  )

export const useCreateSavedView = (projectId: string) =>
  useIssueMutation([issueQueries.views(projectId).queryKey], (api, payload: SavedIssueViewInput) =>
    api.issues.createSavedView({ params: { projectId: decodeProjectId(projectId) }, payload }),
  )

export const useUpdateSavedView = (projectId: string) =>
  useIssueMutation(
    [issueQueries.views(projectId).queryKey],
    (api, { viewId, input }: { viewId: string; input: SavedIssueViewInput }) =>
      api.issues.updateSavedView({
        params: { projectId: decodeProjectId(projectId), viewId },
        payload: input,
      }),
  )

export const useDeleteSavedView = (projectId: string) =>
  useIssueMutation([issueQueries.views(projectId).queryKey], (api, viewId: string) =>
    api.issues.deleteSavedView({ params: { projectId: decodeProjectId(projectId), viewId } }),
  )

export const useIssueStatus = (projectId: string, issueId: string) => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: IssueStatus | IssueStatusUpdate) =>
      apiRuntime.runPromise(
        Effect.flatMap(ApiClient, (api) =>
          api.issues.setIssueStatus({
            params: issueParams(projectId, issueId),
            payload: statusPayload(input),
          }),
        ),
      ),
    onSuccess: async (issue) => {
      await queryClient.cancelQueries({ queryKey: issueQueries.all(projectId) })
      queryClient.setQueriesData<Issue>(
        { queryKey: issueQueries.overviewPrefix(projectId, issueId) },
        (previous) =>
          previous === undefined
            ? previous
            : {
                ...previous,
                status: issue.status,
                ignore_until: issue.ignore_until,
                ignore_count: issue.ignore_count,
                ignore_window: issue.ignore_window,
                ignore_user_count: issue.ignore_user_count,
                ignore_user_window: issue.ignore_user_window,
              },
      )
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: issueQueries.lists(projectId) }),
        queryClient.invalidateQueries({
          queryKey: issueQueries.activities(projectId, issueId).queryKey,
        }),
      ])
    },
  })
}

export const useDeleteIssue = (projectId: string, issueId: string) => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () =>
      apiRuntime.runPromise(
        Effect.flatMap(ApiClient, (api) =>
          api.issues.deleteIssue({ params: issueParams(projectId, issueId) }),
        ),
      ),
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey: issueQueries.detailScope(projectId, issueId) })
      await queryClient.invalidateQueries({ queryKey: issueQueries.lists(projectId) })
    },
  })
}
