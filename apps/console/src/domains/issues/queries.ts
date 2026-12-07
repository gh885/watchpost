import {
  infiniteQueryOptions,
  queryOptions,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query"
import { IssueIdSchema, ProjectIdSchema, type Cursor } from "@watchpost/interfaces"
import { Schema } from "effect"
import { request, type IssueStatus } from "#/shared/api/client.ts"
import { uniqueBy } from "#/shared/lib/array.ts"

const decodeProjectId = Schema.decodeUnknownSync(ProjectIdSchema)
const decodeIssueId = Schema.decodeUnknownSync(IssueIdSchema)

type IssueFilters = {
  readonly status?: IssueStatus
  readonly search?: string
  readonly level?: "error" | "warning"
  readonly start?: number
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
