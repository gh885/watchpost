import { IconChevron } from "@sentry/icons/chevron"
import { IconInfo } from "@sentry/icons/info"
import { IconReleases } from "@sentry/icons/releases"
import { useSuspenseInfiniteQuery } from "@tanstack/react-query"
import { createFileRoute, Link } from "@tanstack/react-router"
import type { ProjectListItem } from "@watchpost/contract"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { useProjects } from "#/domains/projects/queries.ts"
import { releaseQueries } from "#/domains/releases/queries.ts"
import { DisabledFilter } from "#/domains/releases/ReleaseTableCard.tsx"
import { parseReleasesSearch } from "#/domains/releases/search.ts"
import { formatRelativeTime, numberFormat } from "#/shared/format.ts"
import { LoadMoreButton } from "#/shared/query/QueryFeedback.tsx"
import { pageHead } from "#/shared/router/route.ts"
import { PageHeader } from "@/components/page-header.tsx"
import { SearchInput } from "@/components/search-input.tsx"
import { Alert, AlertDescription } from "@/components/ui/alert.tsx"
import { Button, buttonVariants } from "@/components/ui/button.tsx"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu.tsx"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty.tsx"
import { Item, ItemGroup } from "@/components/ui/item.tsx"
import { Skeleton } from "@/components/ui/skeleton.tsx"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs.tsx"

export const Route = createFileRoute("/_app/_project/events/releases/")({
  validateSearch: parseReleasesSearch,
  loaderDeps: ({ search }) => ({ projectId: search.projectId, query: search.query }),
  loader: async ({ context, deps }) => {
    const { project } = context
    if (project === undefined) return
    await context.queryClient.infiniteQuery(releaseQueries.list(project.projectId, deps.query))
  },
  head: pageHead("releases:title"),
  pendingComponent: ReleasesPending,
  component: ReleasesRoute,
})

function ReleasesPending() {
  return (
    <>
      <div className="flex h-header flex-none items-center border-b bg-surface px-4">
        <Skeleton className="h-5 w-32" />
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
        <div className="flex gap-2">
          <Skeleton className="h-9 w-36" />
          <Skeleton className="h-9 w-36" />
          <Skeleton className="h-9 w-28" />
        </div>
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-18 w-full" />
        <Skeleton className="h-18 w-full" />
        <Skeleton className="h-18 w-full" />
      </div>
    </>
  )
}

function ReleasesRoute() {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const { t } = useTranslation("releases")
  const projects = useProjects(search.projectId)
  const [draft, setDraft] = useState(search.query ?? "")
  const applyQuery = (next: string) =>
    void navigate({
      search: (prev) => parseReleasesSearch({ ...prev, query: next || undefined }),
      resetScroll: false,
    })

  if (projects.project === undefined) return null

  return (
    <>
      <PageHeader title={t("title")} />
      <div
        data-scroll-restoration-id="console-scroll"
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4"
      >
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger
                data-slot="button"
                className="min-w-36 max-w-52"
                render={<Button variant="outline" size="lg" />}
              >
                <span className="truncate">{projects.project.slug}</span>
                <IconChevron aria-hidden="true" direction="down" className="size-2.5" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" sideOffset={6}>
                {projects.projects.map((project) => (
                  <DropdownMenuItem
                    key={project.projectId}
                    onClick={() => void navigate({ search: { projectId: project.projectId } })}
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

          <Alert variant="info">
            <IconInfo aria-hidden="true" />
            <AlertDescription>{t("health.banner")}</AlertDescription>
          </Alert>

          <div className="flex flex-wrap items-center gap-2">
            <form
              noValidate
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

          <ReleasesList
            project={projects.project}
            query={search.query}
            onClear={() => {
              setDraft("")
              applyQuery("")
            }}
          />
        </div>
      </div>
    </>
  )
}

function ReleasesList({
  project,
  query,
  onClear,
}: {
  readonly project: ProjectListItem
  readonly query: string | undefined
  readonly onClear: () => void
}) {
  const { t, i18n } = useTranslation("releases")
  const releases = useSuspenseInfiniteQuery(releaseQueries.list(project.projectId, query))
  const columns = [
    [t("columns.release"), "flex-1"],
    [t("columns.project"), "w-40 shrink-0"],
    [t("columns.adoption"), "w-32 shrink-0"],
    [t("columns.crashFreeRate"), "w-28 shrink-0"],
    [t("columns.crashes"), "w-24 shrink-0"],
    [t("columns.newIssues"), "w-20 shrink-0"],
  ] as const
  const rows = releases.data.pages.flatMap((page) => page.releases)

  if (rows.length === 0) {
    const filtered = query !== undefined
    return (
      <div className="rounded-lg border border-dashed">
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <IconReleases aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>{filtered ? t("empty.noMatch") : t("empty.title")}</EmptyTitle>
            <EmptyDescription>
              {filtered ? t("empty.clear") : t("empty.description")}
            </EmptyDescription>
          </EmptyHeader>
          {filtered && (
            <EmptyContent>
              <Button variant="outline" size="sm" onClick={onClear}>
                {t("empty.clearAction")}
              </Button>
            </EmptyContent>
          )}
        </Empty>
      </div>
    )
  }

  const fmt = numberFormat(i18n.language)
  const na = t("metrics.notAvailable")

  return (
    <ItemGroup>
      <div className="hidden items-center gap-3 px-4 text-xs font-medium text-muted-foreground lg:flex">
        {columns.map(([label, className]) => (
          <span key={label} className={className}>
            {label}
          </span>
        ))}
        <span className="w-16 shrink-0" />
      </div>
      {rows.map((release) => (
        <Item key={release.version} variant="outline" size="sm">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <Link
              to="/events/releases/$version"
              params={{ version: release.version }}
              search={{ projectId: project.projectId }}
              className="truncate text-base font-medium hover:underline"
            >
              {release.version}
            </Link>
            <span className="text-xs text-muted-foreground">
              {project.slug} · {formatRelativeTime(release.created_at, i18n.language, "short")}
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
            search={{ projectId: project.projectId }}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            {t("actions.view")}
          </Link>
        </Item>
      ))}
      <LoadMoreButton query={releases} label={t("actions.loadMore")} />
    </ItemGroup>
  )
}
