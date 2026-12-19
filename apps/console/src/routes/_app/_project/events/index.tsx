import { useQueryClient } from "@tanstack/react-query"
import { createFileRoute, stripSearchParams } from "@tanstack/react-router"
import { useDeferredValue, useState } from "react"
import { useTranslation } from "react-i18next"

import { EventsList } from "#/domains/events/EventsList.tsx"
import { EventsToolbar } from "#/domains/events/EventsToolbar.tsx"
import { eventQueries } from "#/domains/events/queries.ts"
import { parseEventsSearch } from "#/domains/events/search.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { pageTitle } from "#/shared/lib/route.ts"
import { resolveRangeWindow } from "#/shared/lib/time.ts"
import { AsyncBoundary } from "#/shared/query/feedback.tsx"
import { Button } from "@/index.ts"

const noop = () => {}

export const Route = createFileRoute("/_app/_project/events/")({
  validateSearch: parseEventsSearch,
  search: { middlewares: [stripSearchParams({ range: "14d" })] },
  loaderDeps: ({ search }) => ({
    projectId: search.projectId,
    environment: search.environment,
    release: search.release,
    range: search.range,
  }),
  loader: ({ context, deps }) => {
    const { project } = context
    if (project === undefined) return
    const start =
      deps.range === "all"
        ? undefined
        : resolveRangeWindow(deps.range ?? "14d", undefined, undefined).start
    const filters = {
      ...(deps.environment === undefined ? {} : { environment: deps.environment }),
      ...(deps.release === undefined ? {} : { release: deps.release }),
      ...(start === undefined ? {} : { start }),
    }
    void context.queryClient
      .infiniteQuery(eventQueries.list(project.projectId, filters))
      .catch(noop)
  },
  head: ({ match }) => ({
    meta: [{ title: pageTitle(match.context.i18n, match.context.i18n.t("events:title")) }],
  }),
  component: EventsRoute,
})

function EventsRoute() {
  const search = Route.useSearch()
  const { t } = useTranslation("events")
  const { t: tc } = useTranslation("common")
  const projects = useProjects(search.projectId)
  const queryClient = useQueryClient()
  const navigate = Route.useNavigate()
  const [now, setNow] = useState(() => new Date())
  const environment = useDeferredValue(search.environment)
  const release = useDeferredValue(search.release)
  const start =
    search.range === "all"
      ? undefined
      : resolveRangeWindow(search.range ?? "14d", undefined, undefined, now).start
  const filters = {
    ...(environment === undefined ? {} : { environment }),
    ...(release === undefined ? {} : { release }),
    ...(start === undefined ? {} : { start }),
  }

  if (projects.project === undefined) return null
  const { project } = projects

  return (
    <>
      <PageHeader
        title={t("title")}
        actions={
          <Button
            variant="outline"
            onClick={() => {
              setNow(new Date())
              void queryClient.invalidateQueries({
                queryKey: eventQueries.all(project.projectId),
              })
            }}
          >
            {tc("actions.refresh")}
          </Button>
        }
      />
      <div
        data-scroll-restoration-id="console-scroll"
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4"
      >
        <EventsToolbar
          search={search}
          projects={projects.projects}
          projectId={project.projectId}
          onChange={(next) =>
            void navigate({
              search: (prev) => parseEventsSearch({ ...prev, ...next }),
              replace: next.projectId === undefined,
              resetScroll: false,
            })
          }
        />
        <AsyncBoundary resetKey={`${project.projectId}:${JSON.stringify(filters)}`}>
          <EventsList projectId={project.projectId} filters={filters} />
        </AsyncBoundary>
      </div>
    </>
  )
}
