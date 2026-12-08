import { useQuery } from "@tanstack/react-query"
import { createFileRoute, Link } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { Option } from "effect"
import { Badge, Card, CardContent, Tabs, TabsContent, TabsList, TabsTrigger } from "@watchpost/ui"
import { JsonCodeBlock } from "#/shared/ui/JsonCodeBlock.tsx"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { QueryState } from "#/shared/query/QueryState.tsx"
import { useProjects } from "#/domains/projects/queries.ts"
import type { StoredEvent } from "#/shared/api/client.ts"
import { formatTime } from "#/shared/lib/time.ts"
import { eventQueryOptions } from "#/domains/events/queries.ts"
import { parseProjectSearch } from "#/domains/projects/search.ts"
import { pageTitle } from "#/shared/lib/route.ts"

export const Route = createFileRoute("/events/$eventId")({
  validateSearch: parseProjectSearch,
  head: ({ match }) => ({
    meta: [{ title: pageTitle(match.context.i18n, "events:title") }],
  }),
  component: EventDetailRoute,
})

function EventDetailRoute() {
  const { eventId } = Route.useParams()
  const { projectId } = Route.useSearch()
  const { t, i18n } = useTranslation("events")
  const projects = useProjects(projectId)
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
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain flex flex-col gap-4 p-4">
        {projects.isPending || projects.isError || !projects.project ? (
          <QueryState
            pending={projects.isPending}
            error={projects.error}
            onRetry={() => {
              void projects.refetch()
            }}
          />
        ) : query.isPending ? (
          <QueryState pending />
        ) : query.isError ? (
          <QueryState
            error={query.error}
            onRetry={() => {
              void query.refetch()
            }}
          />
        ) : (
          <>
            <Card>
              <CardContent className="flex flex-wrap items-center gap-4 text-sm">
                <Badge variant="outline">{query.data.event.level ?? query.data.event.type}</Badge>
                <Link
                  to="/issues/$issueId"
                  params={{ issueId: query.data.issue_id }}
                  search={{ projectId: projects.project.projectId }}
                >
                  {t("detail.viewIssue")}
                </Link>
                <span>{formatTime(query.data.event.timestamp, i18n.language)}</span>
                <span>{query.data.event.environment}</span>
                <span>{query.data.event.release}</span>
              </CardContent>
            </Card>
            <Payload data={query.data} />
          </>
        )}
      </div>
    </>
  )
}

function Payload({ data }: { readonly data: StoredEvent }) {
  const { t } = useTranslation("events")
  const tabs = {
    event: data.event,
    grouping: { config_revision: data.config_revision, grouping: data.grouping },
  }
  return (
    <Tabs defaultValue="event">
      <TabsList variant="line">
        <TabsTrigger value="event">{t("detail.payload")}</TabsTrigger>
        <TabsTrigger value="grouping">{t("detail.grouping")}</TabsTrigger>
      </TabsList>
      {Object.entries(tabs).map(([value, content]) => {
        const code = JSON.stringify(content, null, 2)
        return (
          <TabsContent key={value} value={value}>
            <JsonCodeBlock code={code} />
          </TabsContent>
        )
      })}
    </Tabs>
  )
}
