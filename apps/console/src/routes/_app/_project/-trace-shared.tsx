import { useQueryClient } from "@tanstack/react-query"
import type { OrganizationId, ProjectId, SortDirection } from "@watchpost/contract"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { useProjects } from "#/domains/projects/queries.ts"
import { traceQueries } from "#/domains/traces/queries.ts"
import { traceWindowFilters, type TraceWindowFiltersInput } from "#/domains/traces/search.ts"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { Button } from "@/index.ts"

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

function useTracePage(search: { readonly projectId?: ProjectId | undefined }) {
  const { t } = useTranslation("traces")
  const projects = useProjects(search.projectId)
  return { t, projects: projects.projects, project: projects.project }
}

export function useTraceRoute<
  Search extends { readonly projectId?: ProjectId | undefined },
  Navigate,
>(search: Search, navigate: Navigate, now: number) {
  const { t, projects, project } = useTracePage(search)
  return { search, navigate, now, t, projects, project }
}

export function withTraceLoader(
  context: { readonly project?: { readonly projectId: ProjectId } | undefined },
  deps: TraceWindowFiltersInput,
  load: (projectId: ProjectId, filters: ReturnType<typeof traceWindowFilters>) => void,
): { readonly now: number } {
  const now = Math.floor(Date.now() / 1000)
  const projectId = context.project?.projectId
  if (projectId !== undefined) load(projectId, traceWindowFilters(deps, now))
  return { now }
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
