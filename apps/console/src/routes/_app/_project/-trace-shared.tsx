import { useQueryClient } from "@tanstack/react-query"
import { getRouteApi } from "@tanstack/react-router"
import {
  epochSecondsNow,
  type OrganizationId,
  type ProjectId,
  type SortDirection,
} from "@watchpost/contract"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { useProjects } from "#/domains/projects/queries.ts"
import { traceQueries } from "#/domains/traces/queries.ts"
import { traceWindowFilters, type TraceWindowFiltersInput } from "#/domains/traces/search.ts"
import type { SearchPatch } from "#/shared/router/search.ts"
import { PageHeader } from "@/components/page-header.tsx"
import { Button } from "@/components/ui/button.tsx"

function TraceRefreshButton({
  projectId,
  organizationId,
}: {
  readonly projectId: ProjectId
  readonly organizationId?: OrganizationId | undefined
}) {
  const { t } = useTranslation("traces")
  const queryClient = useQueryClient()
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => {
        void queryClient.invalidateQueries({
          queryKey:
            organizationId === undefined
              ? traceQueries.all(projectId)
              : traceQueries.organizationAll(organizationId),
        })
      }}
    >
      {t("actions.refresh")}
    </Button>
  )
}

export function TracePage({
  projectId,
  organizationId,
  title,
  crumbs,
  toolbar,
  filters,
  children,
}: {
  readonly projectId: ProjectId
  readonly organizationId?: OrganizationId | undefined
  readonly title: ReactNode
  readonly crumbs?: readonly string[] | undefined
  readonly toolbar?: ReactNode
  readonly filters: ReactNode
  readonly children: ReactNode
}) {
  const refresh = <TraceRefreshButton projectId={projectId} organizationId={organizationId} />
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

export function useTraceRoute<
  const TId extends
    | "/_app/_project/performance/"
    | "/_app/_project/performance/summary"
    | "/_app/_project/traces/",
>(from: TId) {
  const api = getRouteApi(from)
  const search = api.useSearch()
  const navigate = api.useNavigate()
  const { now } = api.useLoaderData()
  const { projects, project } = useProjects(search.projectId)
  return { search, navigate, now, projects, project }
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
) {
  return (next: SearchPatch<TSearch>, keepOffset = false) => {
    void navigate({
      search: (prev) => {
        const search: Record<string, unknown> = { ...prev, ...next }
        if (!keepOffset) search.offset = undefined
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
