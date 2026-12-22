import {
  infiniteQueryOptions,
  queryOptions,
  skipToken,
  useMutation,
  useQueryClient,
  type QueryKey,
} from "@tanstack/react-query"
import type {
  Cursor,
  EventId,
  GetIssueArgs,
  Issue,
  IssueActivityCursor,
  IssueId,
  IssuePriority,
  IssueStatus,
  IssueTagSort,
  ListIssuesArgs,
  ProjectId,
  SavedIssueViewInput,
} from "@watchpost/contract"
import { getUnixTime, subDays } from "date-fns"
import { Option, type Effect } from "effect"

import { runApi, type ApiClient } from "#/shared/api/client.ts"
import { resolveRangeWindow } from "#/shared/lib/format.ts"
import { compact } from "#/shared/lib/object.ts"
import { useInvalidatingMutation } from "#/shared/query/mutations.ts"
import { hasId, initialCursor, projectScope } from "#/shared/query/queries.ts"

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

export type IssueOccurrenceFilters = IssueDetailFilters & { readonly release?: string }

export type IssueTagsFilters = {
  readonly environment?: string
  readonly start?: number
  readonly end?: number
  readonly key?: string
  readonly search?: string
  readonly sort: IssueTagSort
  readonly offset: number
}

const DEFAULT_ISSUES_RANGE_DAYS = 7

const statusPayload = (input: IssueStatus | IssueStatusUpdate) =>
  typeof input === "string" ? { status: input } : compact(input)

const issueParams = (projectId: ProjectId, issueId: IssueId) => ({
  projectId,
  issueId,
})

const issuePagedQuery = <TPage extends { readonly nextCursor: Option.Option<Cursor> }, TError>(
  key: string,
  projectId: ProjectId | undefined,
  issueId: IssueId | undefined,
  fetchPage: (
    api: ApiClient["Service"],
    params: { readonly projectId: ProjectId; readonly issueId: IssueId },
    cursor: Cursor | undefined,
  ) => Effect.Effect<TPage, TError>,
) =>
  infiniteQueryOptions({
    queryKey: [...issueQueries.detailScope(projectId, issueId), key] as const,
    initialPageParam: undefined as Cursor | undefined,
    queryFn:
      hasId(projectId) && hasId(issueId)
        ? ({ pageParam, signal }) =>
            runApi((api) => fetchPage(api, issueParams(projectId, issueId), pageParam), signal)
        : skipToken,
    getNextPageParam: (page) => Option.getOrUndefined(page.nextCursor),
  })

export const issueQueries = {
  all: (projectId?: ProjectId) => [...projectScope(projectId), "issues"] as const,
  lists: (projectId?: ProjectId) => [...issueQueries.all(projectId), "list"] as const,
  list: (projectId?: ProjectId, filters: IssueListFilters = {}, enabled = true) =>
    infiniteQueryOptions({
      queryKey: [...issueQueries.lists(projectId), filters] as const,
      initialPageParam: initialCursor,
      queryFn:
        enabled && hasId(projectId)
          ? ({ pageParam, signal }) => {
              const { range, start, end, ...rest } = filters
              const win =
                range === undefined ? { start, end } : resolveRangeWindow(range, start, end)
              return runApi(
                (api) =>
                  api.issues.listIssues({
                    params: { projectId },
                    query: compact({
                      ...rest,
                      start:
                        win.start ?? getUnixTime(subDays(new Date(), DEFAULT_ISSUES_RANGE_DAYS)),
                      end: win.end,
                      cursor: pageParam,
                      limit: 50,
                    }),
                  }),
                signal,
              )
            }
          : skipToken,
      getNextPageParam: (page) => Option.getOrUndefined(page.nextCursor),
      select: (data) => [
        ...new Map(
          data.pages.flatMap((page) => page.issues).map((issue) => [issue.id, issue]),
        ).values(),
      ],
    }),
  details: (projectId?: ProjectId) => [...issueQueries.all(projectId), "detail"] as const,
  detailScope: (projectId?: ProjectId, issueId?: IssueId) =>
    [...issueQueries.details(projectId), issueId] as const,
  overviewPrefix: (projectId?: ProjectId, issueId?: IssueId) =>
    [...issueQueries.detailScope(projectId, issueId), "overview"] as const,
  detail: (projectId: ProjectId, issueId: IssueId, filters: IssueDetailFilters = {}) =>
    queryOptions({
      queryKey: [...issueQueries.overviewPrefix(projectId, issueId), filters] as const,
      queryFn: ({ signal }) =>
        runApi(
          (api) => api.issues.getIssue({ params: issueParams(projectId, issueId), query: filters }),
          signal,
        ),
    }),
  event: (
    projectId?: ProjectId,
    issueId?: IssueId,
    { eventId, query, ...filters }: IssueEventFilters & { readonly eventId?: EventId } = {},
    enabled = true,
  ) => {
    const search = compact({ ...filters, query, eventId })
    return queryOptions({
      queryKey: [...issueQueries.detailScope(projectId, issueId), "event", search] as const,
      queryFn:
        enabled && hasId(projectId) && hasId(issueId)
          ? ({ signal }) =>
              runApi(
                (api) =>
                  api.issues.selectIssueEvent({
                    params: issueParams(projectId, issueId),
                    query: compact({
                      ...filters,
                      query,
                      eventId,
                    }),
                  }),
                signal,
              )
          : skipToken,
    })
  },
  tags: (
    projectId?: ProjectId,
    issueId?: IssueId,
    filters: IssueTagsFilters = { sort: "-count", offset: 0 },
  ) => {
    const { environment, start, end, key, search, sort, offset } = filters
    return queryOptions({
      queryKey: [...issueQueries.detailScope(projectId, issueId), "tags", filters] as const,
      queryFn:
        hasId(projectId) && hasId(issueId)
          ? ({ signal }) =>
              runApi(
                (api) =>
                  api.issues.listIssueTags({
                    params: issueParams(projectId, issueId),
                    query: compact({
                      environment,
                      start,
                      end,
                      key,
                      search,
                      sort,
                      limit: 50,
                      offset,
                    }),
                  }),
                signal,
              )
          : skipToken,
    })
  },
  activities: (projectId?: ProjectId, issueId?: IssueId) =>
    infiniteQueryOptions({
      queryKey: [...issueQueries.detailScope(projectId, issueId), "activities"] as const,
      initialPageParam: undefined as IssueActivityCursor | undefined,
      queryFn:
        hasId(projectId) && hasId(issueId)
          ? ({ pageParam, signal }) =>
              runApi(
                (api) =>
                  api.issues.listIssueActivity({
                    params: issueParams(projectId, issueId),
                    query: compact({ limit: 20, cursor: pageParam }),
                  }),
                signal,
              )
          : skipToken,
      getNextPageParam: (page) => Option.getOrUndefined(page.nextCursor),
    }),
  occurrences: (projectId?: ProjectId, issueId?: IssueId, filters: IssueOccurrenceFilters = {}) =>
    infiniteQueryOptions({
      queryKey: [...issueQueries.detailScope(projectId, issueId), "occurrences", filters] as const,
      initialPageParam: undefined as Cursor | undefined,
      queryFn:
        hasId(projectId) && hasId(issueId)
          ? ({ pageParam, signal }) =>
              runApi(
                (api) =>
                  api.issues.listIssueOccurrences({
                    params: issueParams(projectId, issueId),
                    query: compact({ ...filters, cursor: pageParam, limit: 25 }),
                  }),
                signal,
              )
          : skipToken,
      getNextPageParam: (page) => Option.getOrUndefined(page.nextCursor),
    }),
  attachments: (projectId?: ProjectId, issueId?: IssueId) =>
    issuePagedQuery("attachments", projectId, issueId, (api, params, cursor) =>
      api.issues.listIssueAttachments({ params, query: compact({ cursor, limit: 25 }) }),
    ),
  feedback: (projectId?: ProjectId, issueId?: IssueId) =>
    issuePagedQuery("feedback", projectId, issueId, (api, params, cursor) =>
      api.issues.listIssueFeedback({ params, query: compact({ cursor, limit: 25 }) }),
    ),
  merges: (projectId?: ProjectId, issueId?: IssueId) =>
    queryOptions({
      queryKey: [...issueQueries.detailScope(projectId, issueId), "merges"] as const,
      queryFn:
        hasId(projectId) && hasId(issueId)
          ? ({ signal }) =>
              runApi(
                (api) => api.issues.listMergedIssues({ params: issueParams(projectId, issueId) }),
                signal,
              )
          : skipToken,
    }),
  tagValues: (projectId?: ProjectId, key?: string, search?: string) => {
    const normalizedSearch = search === "" ? undefined : search
    return queryOptions({
      queryKey: [...issueQueries.all(projectId), "tag-values", key, normalizedSearch] as const,
      queryFn:
        hasId(projectId) && hasId(key)
          ? ({ signal }) =>
              runApi(
                (api) =>
                  api.issues.getIssueTagValues({
                    params: { projectId },
                    query: compact({ key, search: normalizedSearch, limit: 20 }),
                  }),
                signal,
              )
          : skipToken,
    })
  },
  tagKeys: (projectId?: ProjectId, search?: string, limit = 50) => {
    const normalizedSearch = search === "" ? undefined : search
    return queryOptions({
      queryKey: [...issueQueries.all(projectId), "tag-keys", normalizedSearch, limit] as const,
      queryFn: hasId(projectId)
        ? ({ signal }) =>
            runApi(
              (api) =>
                api.issues.getIssueTagKeys({
                  params: { projectId },
                  query: compact({ search: normalizedSearch, limit }),
                }),
              signal,
            )
        : skipToken,
    })
  },
  views: (projectId?: ProjectId) =>
    queryOptions({
      queryKey: [...issueQueries.all(projectId), "views"] as const,
      queryFn: hasId(projectId)
        ? ({ signal }) =>
            runApi((api) => api.issues.listSavedViews({ params: { projectId } }), signal)
        : skipToken,
    }),
}

const useIssueMutation = <A, E, TVariables>(
  keys: readonly QueryKey[],
  operation: (api: ApiClient["Service"], variables: TVariables) => Effect.Effect<A, E>,
) =>
  useInvalidatingMutation(
    (variables: TVariables) => runApi((api) => operation(api, variables)),
    () => keys,
  )

const issueListAndDetails = (projectId: ProjectId): readonly QueryKey[] => [
  issueQueries.lists(projectId),
  issueQueries.details(projectId),
]

export const useBatchIssueStatus = (projectId: ProjectId) =>
  useIssueMutation(
    issueListAndDetails(projectId),
    (
      api,
      { ids, status }: { readonly ids: readonly IssueId[]; readonly status: IssueStatusUpdate },
    ) =>
      api.issues.setIssuesStatus({
        params: { projectId },
        payload: compact({ issueIds: [...ids], ...status }),
      }),
  )

export const useMergeIssues = (projectId: ProjectId) =>
  useIssueMutation(issueListAndDetails(projectId), (api, issueIds: readonly IssueId[]) =>
    api.issues.mergeIssues({
      params: { projectId },
      payload: { issueIds: [...issueIds] },
    }),
  )

export const useUnmergeIssue = (projectId: ProjectId, issueId: IssueId) =>
  useIssueMutation(
    [issueQueries.lists(projectId), issueQueries.detailScope(projectId, issueId)],
    (api, mergedIssueId: IssueId) =>
      api.issues.unmergeIssue({
        params: issueParams(projectId, issueId),
        payload: { mergedIssueId },
      }),
  )

export const useIssuePriority = (projectId: ProjectId) =>
  useIssueMutation(
    issueListAndDetails(projectId),
    (
      api,
      {
        issueIds,
        priority,
      }: { readonly issueIds: readonly IssueId[]; readonly priority: IssuePriority },
    ) =>
      api.issues.setIssuesPriority({
        params: { projectId },
        payload: { issueIds: [...issueIds], priority },
      }),
  )

export const useIssueAssignee = (projectId: ProjectId) =>
  useIssueMutation(
    issueListAndDetails(projectId),
    (
      api,
      { issueId, assigneeId }: { readonly issueId: IssueId; readonly assigneeId: string | null },
    ) =>
      api.issues.setIssueAssignee({
        params: issueParams(projectId, issueId),
        payload: { assigneeId },
      }),
  )

export const useCreateSavedView = (projectId: ProjectId) =>
  useIssueMutation([issueQueries.views(projectId).queryKey], (api, payload: SavedIssueViewInput) =>
    api.issues.createSavedView({ params: { projectId }, payload }),
  )

export const useUpdateSavedView = (projectId: ProjectId) =>
  useIssueMutation(
    [issueQueries.views(projectId).queryKey],
    (api, { viewId, input }: { viewId: string; input: SavedIssueViewInput }) =>
      api.issues.updateSavedView({
        params: { projectId, viewId },
        payload: input,
      }),
  )

export const useDeleteSavedView = (projectId: ProjectId) =>
  useIssueMutation([issueQueries.views(projectId).queryKey], (api, viewId: string) =>
    api.issues.deleteSavedView({ params: { projectId, viewId } }),
  )

export const useIssueStatus = (projectId: ProjectId, issueId: IssueId) => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: IssueStatus | IssueStatusUpdate) =>
      runApi((api) =>
        api.issues.setIssueStatus({
          params: issueParams(projectId, issueId),
          payload: statusPayload(input),
        }),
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

export const useDeleteIssue = (projectId: ProjectId, issueId: IssueId) => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () =>
      runApi((api) => api.issues.deleteIssue({ params: issueParams(projectId, issueId) })),
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey: issueQueries.detailScope(projectId, issueId) })
      await queryClient.invalidateQueries({ queryKey: issueQueries.lists(projectId) })
    },
  })
}
