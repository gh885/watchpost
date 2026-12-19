import { useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute, Link } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"

import { ensureProject } from "#/app/context.ts"
import { eventQueries } from "#/domains/events/queries.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import { parseProjectSearch, useSyncDefaultProject } from "#/domains/projects/search.ts"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { pageTitle } from "#/shared/lib/route.ts"
import { formatTime } from "#/shared/lib/time.ts"
import { JsonCodeBlock } from "#/shared/ui/JsonCodeBlock.tsx"
import {
  Badge,
  Card,
  CardContent,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/index.ts"

export const Route = createFileRoute("/events/$eventId")({
  validateSearch: parseProjectSearch,
  loaderDeps: ({ search }) => ({ projectId: search.projectId }),
  loader: async ({ context, params, deps }) => {
    const project = await ensureProject(context.queryClient, deps.projectId)
    if (project === undefined) return
    await context.queryClient.query(eventQueries.detail(project.projectId, params.eventId))
  },
  head: ({ match }) => ({ meta: [{ title: pageTitle(match.context.i18n, "events:title") }] }),
  component: EventDetailRoute,
})

function EventDetailRoute() {
  const { eventId } = Route.useParams()
  const { t } = useTranslation("events")
  const { t: tc } = useTranslation("common")
  const { projectId } = Route.useSearch()
  const projects = useProjects(projectId)
  useSyncDefaultProject(projectId, projects.project)

  return (
    <>
      <PageHeader crumbs={[t("title")]} title={eventId} />
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-4">
        {projects.project === undefined ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{tc("projects.empty")}</EmptyTitle>
              <EmptyDescription>{tc("projects.emptyDescription")}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <EventDetailContent projectId={projects.project.projectId} eventId={eventId} />
        )}
      </div>
    </>
  )
}

function EventDetailContent({
  projectId,
  eventId,
}: {
  readonly projectId: string
  readonly eventId: string
}) {
  const { t, i18n } = useTranslation("events")
  const { data } = useSuspenseQuery(eventQueries.detail(projectId, eventId))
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
          <Link to="/issues/$issueId" params={{ issueId: data.issue_id }} search={{ projectId }}>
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
}
