import { useQueryClient } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { useDeferredValue, useState } from "react"
import { useTranslation } from "react-i18next"

import { EventsList } from "#/domains/events/EventsList.tsx"
import { EventsToolbar } from "#/domains/events/EventsToolbar.tsx"
import { eventQueries } from "#/domains/events/queries.ts"
import { parseEventsSearch } from "#/domains/events/search.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import { useSyncDefaultProject } from "#/domains/projects/search.ts"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { pageTitle } from "#/shared/lib/route.ts"
import { resolveRangeWindow } from "#/shared/lib/time.ts"
import { AsyncBoundary } from "#/shared/query/feedback.tsx"
import { Button, Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/index.ts"

export const Route = createFileRoute("/events/")({
  validateSearch: parseEventsSearch,
  head: ({ match }) => ({ meta: [{ title: pageTitle(match.context.i18n, "events:title") }] }),
  component: EventsRoute,
})

function EventsRoute() {
  const search = Route.useSearch()
  const { t } = useTranslation("events")
  const { t: tc } = useTranslation("common")
  const projects = useProjects(search.projectId)
  useSyncDefaultProject(search.projectId, projects.project)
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

  return (
    <>
      <PageHeader
        title={t("title")}
        actions={
          <Button
            variant="outline"
            disabled={projects.project === undefined}
            onClick={() => {
              setNow(new Date())
              void queryClient.invalidateQueries({
                queryKey: eventQueries.all(projects.project?.projectId),
              })
            }}
          >
            {tc("actions.refresh")}
          </Button>
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
        <EventsToolbar
          search={search}
          projects={projects.projects}
          projectId={projects.project?.projectId}
          onChange={(next) =>
            void navigate({
              search: (prev) => parseEventsSearch({ ...prev, ...next }),
              replace: next.projectId === undefined,
            })
          }
        />
        {projects.project === undefined ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{tc("projects.empty")}</EmptyTitle>
              <EmptyDescription>{tc("projects.emptyDescription")}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <AsyncBoundary resetKey={`${projects.project.projectId}:${JSON.stringify(filters)}`}>
            <EventsList projectId={projects.project.projectId} filters={filters} />
          </AsyncBoundary>
        )}
      </div>
    </>
  )
}
