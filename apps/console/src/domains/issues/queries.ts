import {
  infiniteQueryOptions,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import {
  EventIdSchema,
  IssueIdSchema,
  ProjectIdSchema,
  type Cursor,
  type GetIssueArgs,
  type Issue,
  type IssuePriority,
  type IssueStatus,
  type IssueTagSort,
  type ListIssuesArgs,
  type SavedIssueViewInput,
} from "@watchpost/contract"
import { Option, Schema } from "effect"

import { callApi } from "#/shared/api/client.ts"
import { uniqueBy } from "#/shared/lib/array.ts"
import { resolveRangeWindow } from "#/shared/lib/time.ts"

export const decodeProjectId = Schema.decodeUnknownSync(ProjectIdSchema)
const decodeIssueId = Schema.decodeUnknownSync(IssueIdSchema)
const decodeEventId = Schema.decodeUnknownSync(EventIdSchema)

export type IssueFilters = Omit<ListIssuesArgs["query"], "cursor" | "limit">

export type IssueListFilters = Omit<IssueFilters, "start" | "end"> & {
  readonly range?: string
  readonly start?: number
  readonly end?: number
}

const DEFAULT_ISSUES_RANGE_SECONDS = 7 * 24 * 3600

const issueKeys = {
  project: (userId: Option.Option<string>, projectId: string) =>
    ["issues", userId, projectId] as const,
  details: (userId: Option.Option<string>, projectId: string) =>
    [...issueKeys.project(userId, projectId), "detail"] as const,
  detailScope: (userId: Option.Option<string>, projectId: string, issueId: string) =>
    [...issueKeys.details(userId, projectId), issueId] as const,
  detail: (
    userId: Option.Option<string>,
    projectId: string,
    issueId: string,
    filters: IssueDetailFilters,
  ) => [...issueKeys.detailScope(userId, projectId, issueId), filters] as const,
  event: (
    userId: Option.Option<string>,
    projectId: string,
    issueId: string,
    filters: IssueDetailFilters & { readonly eventId?: string },
  ) => [...issueKeys.project(userId, projectId), "event", issueId, filters] as const,
}

export type IssueDetailFilters = Pick<GetIssueArgs["query"], "environment" | "start" | "end">

export function issuesQueryOptions(
  userId: Option.Option<string>,
  projectId: string,
  filters: IssueListFilters,
) {
  return infiniteQueryOptions({
    queryKey: [...issueKeys.project(userId, projectId), "list", filters],
    enabled: Boolean(projectId && Option.isSome(userId)),
    initialPageParam: undefined as Cursor | undefined,
    queryFn: ({ pageParam, signal }) => {
      const { range, start: callApiedStart, end: callApiedEnd, ...rest } = filters
      const window =
        range === undefined
          ? { start: callApiedStart, end: callApiedEnd }
          : resolveRangeWindow(range, callApiedStart, callApiedEnd)
      const start = window.start ?? Math.floor(Date.now() / 1000) - DEFAULT_ISSUES_RANGE_SECONDS
      return callApi(
        (api) =>
          api.issues.listIssues({
            params: { projectId: decodeProjectId(projectId) },
            query: {
              ...rest,
              start,
              ...(window.end === undefined ? {} : { end: window.end }),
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
}

export function issueQueryOptions(
  userId: Option.Option<string>,
  projectId: string,
  issueId: string,
  filters: IssueDetailFilters,
) {
  return queryOptions({
    queryKey: issueKeys.detail(userId, projectId, issueId, filters),
    enabled: Boolean(projectId && issueId && Option.isSome(userId)),
    queryFn: ({ signal }) =>
      callApi(
        (api) =>
          api.issues.getIssue({
            params: { projectId: decodeProjectId(projectId), issueId: decodeIssueId(issueId) },
            query: filters,
          }),
        signal,
      ),
  })
}

export function issueEventQueryOptions(
  userId: Option.Option<string>,
  projectId: string,
  issueId: string,
  filters: IssueDetailFilters & { readonly eventId?: string },
) {
  const { eventId, ...eventFilters } = filters
  return queryOptions({
    queryKey: issueKeys.event(userId, projectId, issueId, filters),
    enabled: Boolean(projectId && issueId && Option.isSome(userId)),
    queryFn: ({ signal }) =>
      callApi(
        (api) =>
          api.issues.selectIssueEvent({
            params: { projectId: decodeProjectId(projectId), issueId: decodeIssueId(issueId) },
            query:
              eventId === undefined
                ? eventFilters
                : { ...eventFilters, eventId: decodeEventId(eventId) },
          }),
        signal,
      ),
  })
}

function issueTagValuesQueryOptions(userId: Option.Option<string>, projectId: string, key: string) {
  return queryOptions({
    queryKey: [...issueKeys.project(userId, projectId), "tags", key],
    enabled: Boolean(projectId && Option.isSome(userId)),
    queryFn: ({ signal }) =>
      callApi(
        (api) =>
          api.issues.getIssueTagValues({
            params: { projectId: decodeProjectId(projectId) },
            query: { key, limit: 20 },
          }),
        signal,
      ),
  })
}

export type IssueTagsFilters = {
  readonly environment: string | undefined
  readonly start: number | undefined
  readonly end: number | undefined
  readonly key: string | undefined
  readonly search: string | undefined
  readonly sort: IssueTagSort
  readonly offset: number
}

export function issueTagsQueryOptions(
  userId: Option.Option<string>,
  projectId: string,
  issueId: string,
  filters: IssueTagsFilters,
) {
  return queryOptions({
    queryKey: [...issueKeys.project(userId, projectId), "tags", issueId, filters],
    enabled: Boolean(projectId && issueId && Option.isSome(userId)),
    queryFn: ({ signal }) =>
      callApi(
        (api) =>
          api.issues.listIssueTags({
            params: { projectId: decodeProjectId(projectId), issueId: decodeIssueId(issueId) },
            query: {
              ...(filters.environment === undefined ? {} : { environment: filters.environment }),
              ...(filters.start === undefined ? {} : { start: filters.start }),
              ...(filters.end === undefined ? {} : { end: filters.end }),
              ...(filters.key === undefined ? {} : { key: filters.key }),
              ...(filters.search === undefined ? {} : { search: filters.search }),
              sort: filters.sort,
              limit: 50,
              offset: filters.offset,
            },
          }),
        signal,
      ),
  })
}

export function useIssueTagValues(userId: Option.Option<string>, projectId: string, key: string) {
  return useQuery(issueTagValuesQueryOptions(userId, projectId, key))
}

export function useBatchIssueStatus(userId: Option.Option<string>, projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      ids,
      status,
    }: {
      readonly ids: readonly string[]
      readonly status: IssueStatus
    }) =>
      callApi((api) =>
        api.issues.setIssuesStatus({
          params: { projectId: decodeProjectId(projectId) },
          payload: { issueIds: ids.map((issueId) => decodeIssueId(issueId)), status },
        }),
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: [...issueKeys.project(userId, projectId), "list"],
      })
      await queryClient.invalidateQueries({
        queryKey: issueKeys.details(userId, projectId),
      })
    },
  })
}

export function useIssuePriority(userId: Option.Option<string>, projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      issueIds,
      priority,
    }: {
      readonly issueIds: readonly string[]
      readonly priority: IssuePriority
    }) =>
      callApi((api) =>
        api.issues.setIssuesPriority({
          params: { projectId: decodeProjectId(projectId) },
          payload: { issueIds: issueIds.map((issueId) => decodeIssueId(issueId)), priority },
        }),
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: [...issueKeys.project(userId, projectId), "list"],
      })
      await queryClient.invalidateQueries({
        queryKey: issueKeys.details(userId, projectId),
      })
    },
  })
}

export function useIssueAssignee(userId: Option.Option<string>, projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      issueId,
      assigneeId,
    }: {
      readonly issueId: string
      readonly assigneeId: Option.Option<string>
    }) =>
      callApi((api) =>
        api.issues.setIssueAssignee({
          params: { projectId: decodeProjectId(projectId), issueId: decodeIssueId(issueId) },
          payload: { assigneeId: Option.getOrNull(assigneeId) },
        }),
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: [...issueKeys.project(userId, projectId), "list"],
      })
      await queryClient.invalidateQueries({
        queryKey: issueKeys.details(userId, projectId),
      })
      await queryClient.invalidateQueries({
        queryKey: [...issueKeys.project(userId, projectId), "tags"],
      })
    },
  })
}

function savedViewsQueryOptions(userId: Option.Option<string>, projectId: string) {
  return queryOptions({
    queryKey: [...issueKeys.project(userId, projectId), "views"],
    enabled: Boolean(projectId && Option.isSome(userId)),
    queryFn: ({ signal }) =>
      callApi(
        (api) => api.issues.listSavedViews({ params: { projectId: decodeProjectId(projectId) } }),
        signal,
      ),
  })
}

export function useSavedIssueViews(userId: Option.Option<string>, projectId: string) {
  return useQuery(savedViewsQueryOptions(userId, projectId))
}

export function useCreateSavedView(userId: Option.Option<string>, projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: SavedIssueViewInput) =>
      callApi((api) =>
        api.issues.createSavedView({
          params: { projectId: decodeProjectId(projectId) },
          payload: input,
        }),
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: [...issueKeys.project(userId, projectId), "views"],
      })
    },
  })
}

export function useUpdateSavedView(userId: Option.Option<string>, projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ viewId, input }: { viewId: string; input: SavedIssueViewInput }) =>
      callApi((api) =>
        api.issues.updateSavedView({
          params: { projectId: decodeProjectId(projectId), viewId },
          payload: input,
        }),
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: [...issueKeys.project(userId, projectId), "views"],
      })
    },
  })
}

export function useDeleteSavedView(userId: Option.Option<string>, projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (viewId: string) =>
      callApi((api) =>
        api.issues.deleteSavedView({
          params: { projectId: decodeProjectId(projectId), viewId },
        }),
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: [...issueKeys.project(userId, projectId), "views"],
      })
    },
  })
}

export function useIssueStatus(userId: Option.Option<string>, projectId: string, issueId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (
      input: IssueStatus | { readonly status: IssueStatus; readonly resolvedInNextRelease: true },
    ) =>
      callApi((api) =>
        api.issues.setIssueStatus({
          params: { projectId: decodeProjectId(projectId), issueId: decodeIssueId(issueId) },
          payload: typeof input === "string" ? { status: input } : input,
        }),
      ),
    onSuccess: async (issue) => {
      await queryClient.cancelQueries({
        queryKey: issueKeys.project(userId, projectId),
      })
      queryClient.setQueriesData<Issue>(
        { queryKey: issueKeys.detailScope(userId, projectId, issueId) },
        (previous) => (previous === undefined ? previous : { ...previous, status: issue.status }),
      )
      await queryClient.invalidateQueries({
        queryKey: [...issueKeys.project(userId, projectId), "list"],
      })
    },
  })
}

export function useDeleteIssue(userId: Option.Option<string>, projectId: string, issueId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () =>
      callApi((api) =>
        api.issues.deleteIssue({
          params: { projectId: decodeProjectId(projectId), issueId: decodeIssueId(issueId) },
        }),
      ),
    onSuccess: async () => {
      queryClient.removeQueries({
        queryKey: issueKeys.detailScope(userId, projectId, issueId),
      })
      await queryClient.invalidateQueries({
        queryKey: [...issueKeys.project(userId, projectId), "list"],
      })
    },
  })
}
