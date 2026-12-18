import {
  infiniteQueryOptions,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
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
import { type Effect, Option } from "effect"

import { type ApiClient, callApi } from "#/shared/api/client.ts"
import { decodeEventId, decodeIssueId, decodeProjectId } from "#/shared/api/ids.ts"
import { uniqueBy } from "#/shared/lib/array.ts"
import { resolveRangeWindow } from "#/shared/lib/time.ts"
import { useInvalidatingMutation } from "#/shared/query/mutations.ts"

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

const statusPayload = (input: IssueStatus | IssueStatusUpdate) =>
  typeof input === "string" ? { status: input } : input

export type IssueFilters = Omit<ListIssuesArgs["query"], "cursor" | "limit">

export type IssueListFilters = Omit<IssueFilters, "start" | "end"> & {
  readonly range?: string
  readonly start?: number
  readonly end?: number
}

export type IssueDetailFilters = Pick<GetIssueArgs["query"], "environment" | "start" | "end">

export type IssueEventFilters = IssueDetailFilters & { readonly query?: string }

export type IssueTagsFilters = {
  readonly environment: string | undefined
  readonly start: number | undefined
  readonly end: number | undefined
  readonly key: string | undefined
  readonly search: string | undefined
  readonly sort: IssueTagSort
  readonly offset: number
}

const DEFAULT_ISSUES_RANGE_SECONDS = 7 * 24 * 3600

const keyOf = (userId: Option.Option<string>, projectId: string, ...rest: readonly unknown[]) =>
  ["issues", userId, projectId, ...rest] as const

const projectParams = (projectId: string) => ({ projectId: decodeProjectId(projectId) })

const issueParams = (projectId: string, issueId: string) => ({
  projectId: decodeProjectId(projectId),
  issueId: decodeIssueId(issueId),
})

const hasScope = (userId: Option.Option<string>, projectId: string, issueId = "1") =>
  Boolean(projectId && issueId && Option.isSome(userId))

const scopedQuery = <A, E>(
  userId: Option.Option<string>,
  projectId: string,
  rest: readonly unknown[],
  operation: (api: ApiClient) => Effect.Effect<A, E>,
  issueId = "1",
  enabled = true,
) =>
  queryOptions({
    queryKey: keyOf(userId, projectId, ...rest),
    enabled: enabled && hasScope(userId, projectId, issueId),
    queryFn: ({ signal }) => callApi(operation, signal),
  })

const useIssueActionMutation = <A, E, TVariables>(
  userId: Option.Option<string>,
  projectId: string,
  scopes: readonly string[],
  operation: (api: ApiClient, variables: TVariables) => Effect.Effect<A, E>,
) =>
  useInvalidatingMutation(
    (variables: TVariables) => callApi((api) => operation(api, variables)),
    () => scopes.map((scope) => keyOf(userId, projectId, scope)),
  )

export const issuesQueryOptions = (
  userId: Option.Option<string>,
  projectId: string,
  filters: IssueListFilters,
) =>
  infiniteQueryOptions({
    queryKey: keyOf(userId, projectId, "list", filters),
    enabled: hasScope(userId, projectId),
    initialPageParam: undefined as Cursor | undefined,
    queryFn: ({ pageParam, signal }) => {
      const { range, start, end, ...rest } = filters
      const win = range === undefined ? { start, end } : resolveRangeWindow(range, start, end)
      return callApi(
        (api) =>
          api.issues.listIssues({
            params: projectParams(projectId),
            query: {
              ...rest,
              start: win.start ?? Math.floor(Date.now() / 1000) - DEFAULT_ISSUES_RANGE_SECONDS,
              ...(win.end === undefined ? {} : { end: win.end }),
              ...(pageParam === undefined ? {} : { cursor: pageParam }),
              limit: 50,
            },
          }),
        signal,
      )
    },
    getNextPageParam: (page) => Option.getOrUndefined(page.nextCursor),
    select: (data) =>
      uniqueBy(
        data.pages.flatMap((page) => page.issues),
        (issue) => issue.id,
      ),
  })

export const issueQueryOptions = (
  userId: Option.Option<string>,
  projectId: string,
  issueId: string,
  filters: IssueDetailFilters,
) =>
  scopedQuery(
    userId,
    projectId,
    ["detail", issueId, filters],
    (api) => api.issues.getIssue({ params: issueParams(projectId, issueId), query: filters }),
    issueId,
  )

export const issueEventQueryOptions = (
  userId: Option.Option<string>,
  projectId: string,
  issueId: string,
  { eventId, query, ...filters }: IssueEventFilters & { readonly eventId?: string },
  enabled = true,
) => {
  const search = query === undefined ? {} : { query }
  return scopedQuery(
    userId,
    projectId,
    ["event", issueId, { ...filters, ...search, ...(eventId === undefined ? {} : { eventId }) }],
    (api) =>
      api.issues.selectIssueEvent({
        params: issueParams(projectId, issueId),
        query: {
          ...filters,
          ...search,
          ...(eventId === undefined ? {} : { eventId: decodeEventId(eventId) }),
        },
      }),
    issueId,
    enabled,
  )
}

export const issueTagsQueryOptions = (
  userId: Option.Option<string>,
  projectId: string,
  issueId: string,
  filters: IssueTagsFilters,
) => {
  const { environment, start, end, key, search, sort, offset } = filters
  return scopedQuery(
    userId,
    projectId,
    ["tags", issueId, filters],
    (api) =>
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
    issueId,
  )
}

export const issueActivitiesQueryOptions = (
  userId: Option.Option<string>,
  projectId: string,
  issueId: string,
) =>
  infiniteQueryOptions({
    queryKey: keyOf(userId, projectId, "activities", issueId),
    enabled: hasScope(userId, projectId, issueId),
    initialPageParam: undefined as IssueActivityCursor | undefined,
    queryFn: ({ pageParam, signal }) =>
      callApi(
        (api) =>
          api.issues.listIssueActivity({
            params: issueParams(projectId, issueId),
            query: {
              limit: 20,
              ...(pageParam === undefined ? {} : { cursor: pageParam }),
            },
          }),
        signal,
      ),
    getNextPageParam: (page) => Option.getOrUndefined(page.nextCursor),
  })

export const useIssueTagValues = (userId: Option.Option<string>, projectId: string, key: string) =>
  useQuery(
    scopedQuery(userId, projectId, ["tags", key], (api) =>
      api.issues.getIssueTagValues({ params: projectParams(projectId), query: { key, limit: 20 } }),
    ),
  )

export const useIssueTagKeys = (userId: Option.Option<string>, projectId: string) =>
  useQuery(
    scopedQuery(userId, projectId, ["tag-keys"], (api) =>
      api.issues.getIssueTagKeys({ params: projectParams(projectId), query: { limit: 50 } }),
    ),
  )

const decodeIssueIds = (ids: readonly string[]) => ids.map((id) => decodeIssueId(id))

export const useBatchIssueStatus = (userId: Option.Option<string>, projectId: string) =>
  useIssueActionMutation(
    userId,
    projectId,
    ["list", "detail", "activities"],
    (
      api,
      { ids, status }: { readonly ids: readonly string[]; readonly status: IssueStatusUpdate },
    ) =>
      api.issues.setIssuesStatus({
        params: projectParams(projectId),
        payload: { issueIds: decodeIssueIds(ids), ...status },
      }),
  )

export const useMergeIssues = (userId: Option.Option<string>, projectId: string) =>
  useIssueActionMutation(
    userId,
    projectId,
    ["list", "detail", "merges", "activities"],
    (api, issueIds: readonly string[]) =>
      api.issues.mergeIssues({
        params: projectParams(projectId),
        payload: { issueIds: decodeIssueIds(issueIds) },
      }),
  )

export const useMergedIssues = (
  userId: Option.Option<string>,
  projectId: string,
  issueId: string,
) =>
  scopedQuery(
    userId,
    projectId,
    ["merges", issueId],
    (api) => api.issues.listMergedIssues({ params: issueParams(projectId, issueId) }),
    issueId,
  )

export const useUnmergeIssue = (
  userId: Option.Option<string>,
  projectId: string,
  issueId: string,
) =>
  useIssueActionMutation(
    userId,
    projectId,
    ["list", "detail", "merges", "activities"],
    (api, mergedIssueId: string) =>
      api.issues.unmergeIssue({
        params: issueParams(projectId, issueId),
        payload: { mergedIssueId: decodeIssueId(mergedIssueId) },
      }),
  )

export const useIssuePriority = (userId: Option.Option<string>, projectId: string) =>
  useIssueActionMutation(
    userId,
    projectId,
    ["list", "detail", "activities"],
    (
      api,
      {
        issueIds,
        priority,
      }: { readonly issueIds: readonly string[]; readonly priority: IssuePriority },
    ) =>
      api.issues.setIssuesPriority({
        params: projectParams(projectId),
        payload: { issueIds: decodeIssueIds(issueIds), priority },
      }),
  )

export const useIssueAssignee = (userId: Option.Option<string>, projectId: string) =>
  useIssueActionMutation(
    userId,
    projectId,
    ["list", "detail", "tags", "activities"],
    (
      api,
      {
        issueId,
        assigneeId,
      }: { readonly issueId: string; readonly assigneeId: Option.Option<string> },
    ) =>
      api.issues.setIssueAssignee({
        params: issueParams(projectId, issueId),
        payload: { assigneeId: Option.getOrNull(assigneeId) },
      }),
  )

export const useSavedIssueViews = (userId: Option.Option<string>, projectId: string) =>
  useQuery(
    scopedQuery(userId, projectId, ["views"], (api) =>
      api.issues.listSavedViews({ params: projectParams(projectId) }),
    ),
  )

export const useCreateSavedView = (userId: Option.Option<string>, projectId: string) =>
  useIssueActionMutation(userId, projectId, ["views"], (api, payload: SavedIssueViewInput) =>
    api.issues.createSavedView({ params: projectParams(projectId), payload }),
  )

export const useUpdateSavedView = (userId: Option.Option<string>, projectId: string) =>
  useIssueActionMutation(
    userId,
    projectId,
    ["views"],
    (api, { viewId, input }: { viewId: string; input: SavedIssueViewInput }) =>
      api.issues.updateSavedView({
        params: { ...projectParams(projectId), viewId },
        payload: input,
      }),
  )

export const useDeleteSavedView = (userId: Option.Option<string>, projectId: string) =>
  useIssueActionMutation(userId, projectId, ["views"], (api, viewId: string) =>
    api.issues.deleteSavedView({ params: { ...projectParams(projectId), viewId } }),
  )

export const useIssueStatus = (
  userId: Option.Option<string>,
  projectId: string,
  issueId: string,
) => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: IssueStatus | IssueStatusUpdate) =>
      callApi((api) =>
        api.issues.setIssueStatus({
          params: issueParams(projectId, issueId),
          payload: statusPayload(input),
        }),
      ),
    onSuccess: async (issue) => {
      await queryClient.cancelQueries({ queryKey: keyOf(userId, projectId) })
      queryClient.setQueriesData<Issue>(
        { queryKey: keyOf(userId, projectId, "detail", issueId) },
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
      await queryClient.invalidateQueries({ queryKey: keyOf(userId, projectId, "list") })
      await queryClient.invalidateQueries({ queryKey: keyOf(userId, projectId, "activities") })
    },
  })
}

export const useDeleteIssue = (
  userId: Option.Option<string>,
  projectId: string,
  issueId: string,
) => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () =>
      callApi((api) => api.issues.deleteIssue({ params: issueParams(projectId, issueId) })),
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey: keyOf(userId, projectId, "detail", issueId) })
      await queryClient.invalidateQueries({ queryKey: keyOf(userId, projectId, "list") })
    },
  })
}
