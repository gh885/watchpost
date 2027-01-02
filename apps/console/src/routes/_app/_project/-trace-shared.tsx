import { useQueryClient } from "@tanstack/react-query"
import { useRouter } from "@tanstack/react-router"
import { epochSecondsNow, type ProjectId, type SortDirection } from "@watchpost/contract"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { useProjects } from "#/domains/projects/queries.ts"
import { traceQueries } from "#/domains/traces/queries.ts"
import { traceWindowFilters, type TraceWindowFiltersInput } from "#/domains/traces/search.ts"
import type { SearchPatch } from "#/shared/router/search.ts"
import { PageHeader } from "@/components/page-header.tsx"
import { Button } from "@/components/ui/button.tsx"

export function TracePage({
  onRefresh,
  title,
  crumbs,
  toolbar,
  filters,
  children,
}: {
  readonly onRefresh: () => void
  readonly title: ReactNode
  readonly crumbs?: readonly string[] | undefined
  readonly toolbar?: ReactNode
  readonly filters: ReactNode
  readonly children: ReactNode
}) {
  const { t } = useTranslation("traces")
  const refresh = (
    <Button variant="outline" size="sm" onClick={onRefresh}>
      {t("actions.refresh")}
    </Button>
  )
  return (
    <>
      {crumbs === undefined ? (
        <PageHeader title={title} actions={refresh} />
      ) : (
        <PageHeader crumbs={crumbs} title={title} actions={refresh} />
      )}
      <div
        data-scroll-restoration-id="console-scroll"
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4"
      >
        <div className="flex flex-col gap-4">
          {toolbar}
          {filters}
          {children}
        </div>
      </div>
    </>
  )
}

export type TraceSearchState = {
  readonly projectId?: ProjectId
  readonly range?: string
  readonly pageEnd?: number
  readonly offset?: number
}

export type TraceNavigate<TSearch> = (options: {
  readonly search: (prev: TSearch) => TSearch
  readonly replace: true
  readonly resetScroll: false
}) => Promise<void>

export type TraceRoute<TSearch extends TraceSearchState> = {
  readonly id: string
  readonly useSearch: () => TSearch
  readonly useNavigate: () => TraceNavigate<NoInfer<TSearch>>
  readonly useLoaderData: () => { readonly now: number }
}

export function useTraceRoute<TSearch extends TraceSearchState>(
  route: TraceRoute<TSearch>,
  options?: { readonly allProjects?: boolean },
) {
  const allProjects = options?.allProjects ?? false
  const search = route.useSearch()
  const navigate = route.useNavigate()
  const { now } = route.useLoaderData()
  const { projects, project } = useProjects(search.projectId)
  const router = useRouter()
  const queryClient = useQueryClient()
  const refresh = (patch: (next: { readonly offset: undefined }) => void) => {
    if (project === undefined) return
    if (search.range === "custom") {
      void queryClient.invalidateQueries({
        queryKey: allProjects
          ? traceQueries.organizationAll(project.organizationId)
          : traceQueries.all(project.projectId),
      })
    } else if (search.pageEnd !== undefined || (search.offset ?? 0) !== 0) {
      patch({ offset: undefined })
    } else {
      void router.invalidate({ filter: (match) => match.routeId === route.id })
    }
  }
  return { search, navigate, now, projects, project, refresh }
}

export function withTraceLoader(
  context: { readonly project?: { readonly projectId: ProjectId } | undefined },
  deps: TraceWindowFiltersInput,
  load: (projectId: ProjectId, filters: ReturnType<typeof traceWindowFilters>) => void,
): { readonly now: number } {
  const now = epochSecondsNow()
  const projectId = context.project?.projectId
  if (projectId !== undefined) load(projectId, traceWindowFilters(deps, now))
  return { now }
}

export function createTracePatch<TSearch extends Record<string, unknown>>(
  navigate: (options: {
    readonly search: (prev: TSearch) => TSearch
    readonly replace: true
    readonly resetScroll: false
  }) => Promise<void>,
  parse: (input: Record<string, unknown>) => TSearch,
  now: number,
) {
  return (next: SearchPatch<TSearch>, keepOffset = false) => {
    void navigate({
      search: (prev) => {
        const search: Record<string, unknown> = { ...prev, ...next }
        if (!keepOffset) search.offset = undefined
        search.pageEnd = keepOffset && search.range !== "custom" ? (prev.pageEnd ?? now) : undefined
        return parse(search)
      },
      replace: true,
      resetScroll: false,
    })
  }
}

export function traceTableHandlers<Sort extends string>(
  patch: (
    next: {
      readonly sort?: Sort | undefined
      readonly direction?: SortDirection | undefined
      readonly offset?: number | undefined
    },
    keepOffset?: boolean,
  ) => void,
) {
  return {
    onSort: (sort: Sort, direction: SortDirection) => {
      patch({ sort, direction })
    },
    onOffsetChange: (offset: number) => {
      patch({ offset: offset === 0 ? undefined : offset }, true)
    },
  }
}
