import { useQuery } from "@tanstack/react-query"
import { createFileRoute, Link } from "@tanstack/react-router"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

import { eventQueryOptions } from "#/domains/events/queries.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import { parseProjectSearch } from "#/domains/projects/search.ts"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { pageTitle } from "#/shared/lib/route.ts"
import { formatTime } from "#/shared/lib/time.ts"
import { QueryBoundary } from "#/shared/query/QueryState.tsx"
import { JsonCodeBlock } from "#/shared/ui/JsonCodeBlock.tsx"
import { Badge, Card, CardContent, Tabs, TabsContent, TabsList, TabsTrigger } from "@/index.ts"

export const Route = createFileRoute("/events/$eventId")({
  validateSearch: parseProjectSearch,
  head: ({ match }) => ({ meta: [{ title: pageTitle(match.context.i18n, "events:title") }] }),
  component: EventDetailRoute,
})

function EventDetailRoute() {
  const { eventId } = Route.useParams()
  const { t, i18n } = useTranslation("events")
  const projects = useProjects(Route.useSearch().projectId)
  const query = useQuery(
    eventQueryOptions(
      Option.fromUndefinedOr(projects.userId),
      projects.project?.projectId ?? "",
      eventId,
    ),
  )

  return (
    <>
      <PageHeader crumbs={[t("title")]} title={eventId} />
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-4">
        <QueryBoundary query={{ ...projects, data: projects.project }}>
          {(project) => (
            <QueryBoundary query={query}>
              {(data) => {
                const tabs = [
                  ["event", t("detail.payload"), data.raw],
                  [
                    "grouping",
                    t("detail.grouping"),
                    { config_revision: data.config_revision, grouping: data.grouping },
                  ],
                ] as const
                return (
                  <>
                    <Card>
                      <CardContent className="flex flex-wrap items-center gap-4 text-sm">
                        <Badge variant="outline">{data.event.level ?? data.event.type}</Badge>
                        <Link
                          to="/issues/$issueId"
                          params={{ issueId: data.issue_id }}
                          search={{ projectId: project.projectId }}
                        >
                          {t("detail.viewIssue")}
                        </Link>
                        <span>{formatTime(data.event.timestamp, i18n.language)}</span>
                        <span>{data.event.environment}</span>
                        <span>{data.event.release}</span>
                      </CardContent>
                    </Card>
                    <Tabs defaultValue="event">
                      <TabsList variant="line">
                        {tabs.map(([value, label]) => (
                          <TabsTrigger key={value} value={value}>
                            {label}
                          </TabsTrigger>
                        ))}
                      </TabsList>
                      {tabs.map(([value, , content]) => (
                        <TabsContent key={value} value={value}>
                          <JsonCodeBlock code={JSON.stringify(content, null, 2)} />
                        </TabsContent>
                      ))}
                    </Tabs>
                  </>
                )
              }}
            </QueryBoundary>
          )}
        </QueryBoundary>
      </div>
    </>
  )
}
