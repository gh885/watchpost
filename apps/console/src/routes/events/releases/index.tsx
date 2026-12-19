import { IconChevron } from "@sentry/icons/chevron"
import { IconInfo } from "@sentry/icons/info"
import { IconReleases } from "@sentry/icons/releases"
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { ensureProject } from "#/app/context.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import { releaseQueries, useReleases } from "#/domains/releases/queries.ts"
import { DisabledFilter } from "#/domains/releases/ReleaseTableCard.tsx"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { numberFormat } from "#/shared/lib/intl.ts"
import { pageTitle } from "#/shared/lib/route.ts"
import { formatRelativeTime } from "#/shared/lib/time.ts"
import { LoadMoreButton, QueryError } from "#/shared/query/feedback.tsx"
import { SearchInput } from "#/shared/ui/SearchInput.tsx"
import {
  Button,
  buttonVariants,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
  Skeleton,
  Tabs,
  TabsList,
  TabsTrigger,
} from "@/index.ts"

export const Route = createFileRoute("/events/releases/")({
  validateSearch: (search: Record<string, unknown>) => ({
    ...(typeof search.query === "string" && search.query !== "" ? { query: search.query } : {}),
    ...(typeof search.projectId === "string" ? { projectId: search.projectId } : {}),
  }),
  loaderDeps: ({ search }) => ({ projectId: search.projectId, query: search.query }),
  loader: async ({ context, deps }) => {
    const project = await ensureProject(context.queryClient, deps.projectId)
    if (project === undefined) return
    await context.queryClient.infiniteQuery(releaseQueries.list(project.projectId, deps.query))
  },
  head: ({ match }) => ({ meta: [{ title: pageTitle(match.context.i18n, "releases:title") }] }),
  component: ReleasesRoute,
})

function ReleasesRoute() {
  const search = Route.useSearch()
  const navigate = useNavigate()
  const { t, i18n } = useTranslation("releases")
  const { t: tc } = useTranslation("common")
  const projects = useProjects(search.projectId)
  const releases = useReleases(projects.project?.projectId, search.query)
  const [draft, setDraft] = useState(search.query ?? "")
  const applyQuery = (next: string) =>
    void navigate({ to: "/events/releases", search: () => (next ? { query: next } : {}) })
  const columns = [
    [t("columns.release"), "flex-1"],
    [t("columns.project"), "w-40 shrink-0"],
    [t("columns.adoption"), "w-32 shrink-0"],
    [t("columns.crashFreeRate"), "w-28 shrink-0"],
    [t("columns.crashes"), "w-24 shrink-0"],
    [t("columns.newIssues"), "w-20 shrink-0"],
  ] as const

  return (
    <>
      <PageHeader title={t("title")} />
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger
                data-slot="button"
                className="min-w-36 max-w-52"
                render={<Button variant="outline" size="lg" />}
              >
                <span className="truncate">{projects.project?.slug ?? t("filters.project")}</span>
                <IconChevron aria-hidden="true" direction="down" className="size-2.5" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" sideOffset={6}>
                {projects.projects.map((project) => (
                  <DropdownMenuItem
                    key={project.projectId}
                    onClick={() =>
                      void navigate({
                        to: "/events/releases",
                        search: { projectId: project.projectId },
                      })
                    }
                  >
                    {project.slug}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <DisabledFilter label={t("filters.environmentProduction")} />
            <DisabledFilter label={t("filters.range14d")} />
          </div>

          <Tabs value="releases">
            <TabsList variant="line">
              <TabsTrigger value="releases">{t("tabs.releases")}</TabsTrigger>
              <TabsTrigger value="snapshots" disabled>
                {t("tabs.snapshots")}
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="flex items-start gap-3 rounded-md border border-chart-5 bg-accent px-4 py-3 text-sm">
            <IconInfo aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>{t("health.banner")}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <form
              className="flex-1"
              onSubmit={(e) => {
                e.preventDefault()
                applyQuery(draft.trim())
              }}
            >
              <SearchInput
                className="h-9"
                value={draft}
                onChange={setDraft}
                placeholder={t("search.placeholder")}
              />
            </form>
            <DisabledFilter label={t("filters.statusActive")} />
            <DisabledFilter label={t("filters.sortCreated")} />
            <DisabledFilter label={t("filters.displaySessions")} />
          </div>

          {projects.project === undefined ? (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>{tc("projects.empty")}</EmptyTitle>
                <EmptyDescription>{tc("projects.emptyDescription")}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : releases.isPending ? (
            <div className="flex flex-col gap-3 p-8">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-4 w-2/3" />
            </div>
          ) : releases.isLoadingError ? (
            <QueryError
              onRetry={() => {
                void releases.refetch()
              }}
            />
          ) : (
            (() => {
              const project = projects.project
              const rows = releases.data.pages.flatMap((page) => page.releases)
              if (rows.length === 0) {
                const filtered = search.query !== undefined
                return (
                  <div className="flex flex-col items-center gap-2 rounded-md border border-dashed px-6 py-12 text-center">
                    <IconReleases aria-hidden="true" className="size-6 text-muted-foreground" />
                    <p className="text-sm font-medium">
                      {filtered ? t("empty.noMatch") : t("empty.title")}
                    </p>
                    <p className="max-w-md text-sm text-muted-foreground">
                      {filtered ? t("empty.clear") : t("empty.description")}
                    </p>
                    {filtered && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setDraft("")
                          applyQuery("")
                        }}
                      >
                        {t("empty.clearAction")}
                      </Button>
                    )}
                  </div>
                )
              }
              const fmt = numberFormat(i18n.language)
              const na = t("metrics.notAvailable")
              return (
                <div className="flex flex-col gap-2">
                  <div className="hidden items-center gap-3 px-4 text-xs font-medium text-muted-foreground lg:flex">
                    {columns.map(([label, className]) => (
                      <span key={label} className={className}>
                        {label}
                      </span>
                    ))}
                    <span className="w-16 shrink-0" />
                  </div>
                  {rows.map((release) => (
                    <div
                      key={release.version}
                      className="flex flex-wrap items-center gap-3 rounded-md border px-4 py-3"
                    >
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <Link
                          to="/events/releases/$version"
                          params={{ version: release.version }}
                          className="truncate text-base font-medium hover:underline"
                        >
                          {release.version}
                        </Link>
                        <span className="text-xs text-muted-foreground">
                          {project.slug} ·{" "}
                          {formatRelativeTime(release.created_at, i18n.language, "short")}
                        </span>
                      </div>
                      <div className="flex w-40 min-w-0 shrink-0 items-center gap-1.5 text-sm">
                        <span className="size-2 rounded-full bg-chart-4" aria-hidden="true" />
                        <span className="truncate">{project.slug}</span>
                      </div>
                      <div className="flex w-32 shrink-0 items-center gap-1 text-sm">
                        <span className="tabular-nums">{t("metrics.adoptionPlaceholder")}</span>
                        <span className="h-px flex-1 bg-chart-5" aria-hidden="true" />
                      </div>
                      <span className="w-28 shrink-0 text-sm text-muted-foreground">{na}</span>
                      <span className="w-24 shrink-0 text-sm text-muted-foreground">{na}</span>
                      <span className="w-20 shrink-0 text-sm tabular-nums">
                        {fmt.format(release.new_groups)}
                      </span>
                      <Link
                        to="/events/releases/$version"
                        params={{ version: release.version }}
                        className={buttonVariants({ variant: "outline", size: "sm" })}
                      >
                        {t("actions.view")}
                      </Link>
                    </div>
                  ))}
                  <LoadMoreButton query={releases} label={t("actions.loadMore")} />
                </div>
              )
            })()
          )}
        </div>
      </div>
    </>
  )
}
