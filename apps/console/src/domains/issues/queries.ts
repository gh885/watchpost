import {
  infiniteQueryOptions,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import { IssueIdSchema, ProjectIdSchema, type Cursor } from "@watchpost/interfaces"
import { Schema } from "effect"
import { request, type IssueStatus, type SavedIssueView } from "#/shared/api/client.ts"
import { uniqueBy } from "#/shared/lib/array.ts"
import type { IssuesSearch } from "./search.ts"

export const decodeProjectId = Schema.decodeUnknownSync(ProjectIdSchema)
const decodeIssueId = Schema.decodeUnknownSync(IssueIdSchema)

type IssueFilters = {
  readonly status?: IssueStatus
  readonly search?: string
  readonly level?: "fatal" | "error" | "warning" | "info" | "debug"
  readonly environments?: ReadonlyArray<string>
  readonly trend?: "24h" | "14d" | "auto"
  readonly sort?: IssuesSearch["sort"]
  readonly start?: number
  readonly end?: number
}

const issueKeys = {
  project: (userId: string | undefined, projectId: string) =>
    ["issues", userId, projectId] as const,
  detail: (userId: string | undefined, projectId: string, issueId: string) =>
    [...issueKeys.project(userId, projectId), "detail", issueId] as const,
}

export function issuesQueryOptions(
  userId: string | undefined,
  projectId: string,
  filters: IssueFilters,
) {
  return infiniteQueryOptions({
    queryKey: [...issueKeys.project(userId, projectId), "list", filters],
    enabled: Boolean(projectId && userId),
    initialPageParam: undefined as Cursor | undefined,
    queryFn: ({ pageParam, signal }) =>
      request(
        (api) =>
          api.issues.listIssues({
            params: { projectId: decodeProjectId(projectId) },
            query: { ...filters, cursor: pageParam, limit: 50 },
          }),
        signal,
      ),
    getNextPageParam: (page) => page.nextCursor,
    select: (data) =>
      uniqueBy(
        data.pages.flatMap((page) => page.issues),
        (issue) => issue.id,
      ),
  })
}

export function issueQueryOptions(userId: string | undefined, projectId: string, issueId: string) {
  return queryOptions({
    queryKey: issueKeys.detail(userId, projectId, issueId),
    enabled: Boolean(projectId && issueId && userId),
    queryFn: ({ signal }) =>
      request(
        (api) =>
          api.issues.getIssue({
            params: { projectId: decodeProjectId(projectId), issueId: decodeIssueId(issueId) },
          }),
        signal,
      ),
  })
}

export function useBatchIssueStatus(userId: string | undefined, projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      ids,
      status,
    }: {
      readonly ids: ReadonlyArray<string>
      readonly status: IssueStatus
    }) =>
      Promise.all(
        ids.map((issueId) =>
          request((api) =>
            api.issues.setIssueStatus({
              params: { projectId: decodeProjectId(projectId), issueId: decodeIssueId(issueId) },
              payload: { status },
            }),
          ),
        ),
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: [...issueKeys.project(userId, projectId), "list"],
      })
    },
  })
}

export function useIssuePriority(userId: string | undefined, projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      issueIds,
      priority,
    }: {
      readonly issueIds: ReadonlyArray<string>
      readonly priority: "high" | "medium" | "low"
    }) =>
      Promise.all(
        issueIds.map((issueId) =>
          request((api) =>
            api.issues.setIssuePriority({
              params: { projectId: decodeProjectId(projectId), issueId: decodeIssueId(issueId) },
              payload: { priority },
            }),
          ),
        ),
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: [...issueKeys.project(userId, projectId), "list"],
      })
    },
  })
}

export function useIssueAssignee(userId: string | undefined, projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      issueId,
      assigneeId,
    }: {
      readonly issueId: string
      readonly assigneeId: string | null
    }) =>
      request((api) =>
        api.issues.setIssueAssignee({
          params: { projectId: decodeProjectId(projectId), issueId: decodeIssueId(issueId) },
          payload: { assigneeId },
        }),
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: [...issueKeys.project(userId, projectId), "list"],
      })
    },
  })
}

type SavedIssueViewInput = Omit<SavedIssueView, "id" | "owner_id" | "project_id">

function savedViewsQueryOptions(userId: string | undefined, projectId: string) {
  return queryOptions({
    queryKey: [...issueKeys.project(userId, projectId), "views"],
    enabled: Boolean(projectId && userId),
    queryFn: ({ signal }) =>
      request(
        (api) => api.issues.listSavedViews({ params: { projectId: decodeProjectId(projectId) } }),
        signal,
      ),
  })
}

export function useSavedIssueViews(userId: string | undefined, projectId: string) {
  return useQuery(savedViewsQueryOptions(userId, projectId))
}

export function useCreateSavedView(userId: string | undefined, projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: SavedIssueViewInput) =>
      request((api) =>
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

export function useUpdateSavedView(userId: string | undefined, projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ viewId, input }: { viewId: string; input: SavedIssueViewInput }) =>
      request((api) =>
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

export function useDeleteSavedView(userId: string | undefined, projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (viewId: string) =>
      request((api) =>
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

export function useIssueStatus(userId: string | undefined, projectId: string, issueId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (status: IssueStatus) =>
      request((api) =>
        api.issues.setIssueStatus({
          params: { projectId: decodeProjectId(projectId), issueId: decodeIssueId(issueId) },
          payload: { status },
        }),
      ),
    onSuccess: async (issue) => {
      await queryClient.cancelQueries({ queryKey: issueKeys.project(userId, projectId) })
      queryClient.setQueryData(issueKeys.detail(userId, projectId, issueId), issue)
      await queryClient.invalidateQueries({
        queryKey: [...issueKeys.project(userId, projectId), "list"],
      })
    },
  })
}
