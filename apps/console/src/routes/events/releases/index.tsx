import { IconChevron } from "@sentry/icons/chevron"
import { IconInfo } from "@sentry/icons/info"
import { IconReleases } from "@sentry/icons/releases"
import { IconSearch } from "@sentry/icons/search"
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { useProjects } from "#/domains/projects/queries.ts"
import { relativeTime } from "#/domains/releases/format.ts"
import { useReleases } from "#/domains/releases/queries.ts"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { numberFormat } from "#/shared/lib/intl.ts"
import { pageTitle } from "#/shared/lib/route.ts"
import { QueryState } from "#/shared/query/QueryState.tsx"
import {
  Button,
  buttonVariants,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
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
  head: ({ match }) => ({
    meta: [{ title: pageTitle(match.context.i18n, "releases:title") }],
  }),
  component: ReleasesRoute,
})

function DisabledFilter({ label }: { readonly label: string }) {
  return (
    <Button variant="outline" size="lg" disabled>
      {label}
      <IconChevron aria-hidden="true" direction="down" className="size-2.5" />
    </Button>
  )
}

function ReleasesRoute() {
  const search = Route.useSearch()
  const navigate = useNavigate()
  const { t, i18n } = useTranslation("releases")
  const projects = useProjects(search.projectId, { autoSelect: false })
  const projectId = projects.project?.projectId
  const releases = useReleases(projectId, search.query)
  const [draft, setDraft] = useState(search.query ?? "")

  const applyQuery = (next: string) => {
    void navigate({
      to: "/events/releases",
      search: () => (next === "" ? {} : { query: next }),
    })
  }

  const rows = releases.data?.pages.flatMap((page) => page.releases) ?? []

  return (
    <>
      <PageHeader title={t("title")} />
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger
                data-slot="button"
                className="console-project-filter"
                render={<Button variant="outline" size="lg" />}
              >
                <span className="truncate">{projects.project?.slug ?? t("filters.project")}</span>
                <IconChevron aria-hidden="true" direction="down" className="size-2.5" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" sideOffset={6}>
                {projects.projects.map((project) => (
                  <DropdownMenuItem
                    key={project.projectId}
                    onClick={() => {
                      void navigate({
                        to: "/events/releases",
                        search: { projectId: project.projectId },
                      })
                    }}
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
            <InputGroup className="h-9 flex-1">
              <InputGroupAddon>
                <IconSearch />
              </InputGroupAddon>
              <InputGroupInput
                value={draft}
                placeholder={t("search.placeholder")}
                onChange={(event) => {
                  setDraft(event.target.value)
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") applyQuery(draft.trim())
                }}
              />
            </InputGroup>
            <DisabledFilter label={t("filters.statusActive")} />
            <DisabledFilter label={t("filters.sortCreated")} />
            <DisabledFilter label={t("filters.displaySessions")} />
          </div>

          {projectId === undefined ? (
            <QueryState
              pending={projects.isPending}
              error={projects.error}
              onRetry={() => {
                void projects.refetch()
              }}
            />
          ) : releases.isPending ? (
            <div className="flex flex-col gap-2">
              {[0, 1, 2].map((index) => (
                <Skeleton key={index} className="h-20 w-full" />
              ))}
            </div>
          ) : releases.isError ? (
            <QueryState
              pending={false}
              error={releases.error}
              onRetry={() => {
                void releases.refetch()
              }}
            />
          ) : rows.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-md border border-dashed px-6 py-12 text-center">
              <IconReleases aria-hidden="true" className="size-6 text-muted-foreground" />
              <p className="text-sm font-medium">
                {search.query === undefined ? t("empty.title") : t("empty.noMatch")}
              </p>
              <p className="max-w-md text-sm text-muted-foreground">
                {search.query === undefined ? t("empty.description") : t("empty.clear")}
              </p>
              {search.query === undefined ? null : (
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
          ) : (
            <div className="flex flex-col gap-2">
              <div className="hidden items-center gap-3 px-4 text-xs font-medium text-muted-foreground lg:flex">
                <span className="flex-1">{t("columns.release")}</span>
                <span className="w-40 shrink-0">{t("columns.project")}</span>
                <span className="w-32 shrink-0">{t("columns.adoption")}</span>
                <span className="w-28 shrink-0">{t("columns.crashFreeRate")}</span>
                <span className="w-24 shrink-0">{t("columns.crashes")}</span>
                <span className="w-20 shrink-0">{t("columns.newIssues")}</span>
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
                      {projects.project?.slug} · {relativeTime(release.created_at, i18n.language)}
                    </span>
                  </div>
                  <div className="flex w-40 min-w-0 shrink-0 items-center gap-1.5 text-sm">
                    <span className="size-2 rounded-full bg-chart-4" aria-hidden="true" />
                    <span className="truncate">{projects.project?.slug}</span>
                  </div>
                  <div className="flex w-32 shrink-0 items-center gap-1 text-sm">
                    <span className="tabular-nums">{t("metrics.adoptionPlaceholder")}</span>
                    <span className="h-px flex-1 bg-chart-5" aria-hidden="true" />
                  </div>
                  <span className="w-28 shrink-0 text-sm text-muted-foreground">
                    {t("metrics.notAvailable")}
                  </span>
                  <span className="w-24 shrink-0 text-sm text-muted-foreground">
                    {t("metrics.notAvailable")}
                  </span>
                  <span className="w-20 shrink-0 text-sm tabular-nums">
                    {numberFormat(i18n.language).format(release.new_groups)}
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
              {releases.hasNextPage ? (
                <div className="flex justify-center">
                  <Button
                    variant="outline"
                    disabled={releases.isFetchingNextPage}
                    onClick={() => {
                      void releases.fetchNextPage()
                    }}
                  >
                    {t("actions.loadMore")}
                  </Button>
                </div>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </>
  )
}
