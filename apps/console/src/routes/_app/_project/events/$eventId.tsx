import { useQuery, useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute, Link } from "@tanstack/react-router"
import type { EventId, ProjectId } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { AttachmentList } from "#/domains/events/detail/AttachmentList.tsx"
import { eventQueries } from "#/domains/events/queries.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import { parseEventIdParam } from "#/shared/api/ids.ts"
import { formatTime } from "#/shared/format.ts"
import { pageHead, queryOrNotFound } from "#/shared/router/route.ts"
import { PageHeader } from "@/components/page-header.tsx"
import { Badge } from "@/components/ui/badge.tsx"
import { Card, CardContent } from "@/components/ui/card.tsx"
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockLine,
} from "@/components/ui/code-block.tsx"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs.tsx"
import { useHighlightedCode } from "@/hooks/use-highlighted-code.ts"

export const Route = createFileRoute("/_app/_project/events/$eventId")({
  params: { parse: ({ eventId }) => parseEventIdParam(eventId) },
  loaderDeps: ({ search }) => ({ projectId: search.projectId }),
  loader: async ({ context, params }) => {
    const { project } = context
    if (project === undefined) return
    await queryOrNotFound(
      context.queryClient.query(eventQueries.detail(project.projectId, params.eventId)),
    )
  },
  remountDeps: ({ params }) => params.eventId,
  head: pageHead("events:title"),
  component: EventDetailRoute,
})

function EventDetailRoute() {
  const { eventId } = Route.useParams()
  const { t } = useTranslation("events")
  const { projectId } = Route.useSearch()
  const projects = useProjects(projectId)
  if (projects.project === undefined) return null

  return (
    <>
      <PageHeader crumbs={[t("title")]} title={eventId} />
      <div
        data-scroll-restoration-id="console-scroll"
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-4"
      >
        <EventDetailContent
          projectId={projects.project.projectId}
          eventId={eventId}
          canWrite={projects.project.canWrite}
        />
      </div>
    </>
  )
}

function JsonCodeBlock({ code }: { readonly code: string }) {
  const lines = useHighlightedCode(code, "json")

  return (
    <CodeBlock>
      <CodeBlockActions>
        <CodeBlockCopyButton value={code} />
      </CodeBlockActions>
      <CodeBlockContent wrap>
        {lines.map((line) => (
          <CodeBlockLine key={line.key}>{line.content}</CodeBlockLine>
        ))}
      </CodeBlockContent>
    </CodeBlock>
  )
}

function EventDetailContent({
  projectId,
  eventId,
  canWrite,
}: {
  readonly projectId: ProjectId
  readonly eventId: EventId
  readonly canWrite: boolean
}) {
  const { t, i18n } = useTranslation("events")
  const { data } = useSuspenseQuery(eventQueries.detail(projectId, eventId))
  const attachmentsQuery = useQuery(eventQueries.attachments(projectId, eventId))
  const attachments = attachmentsQuery.data?.attachments ?? []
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
          <TabsTrigger value="attachments">
            {t("attachments.title")} ({attachments.length})
          </TabsTrigger>
        </TabsList>
        {tabs.map(([value, , content]) => (
          <TabsContent key={value} value={value}>
            <JsonCodeBlock code={JSON.stringify(content, null, 2)} />
          </TabsContent>
        ))}
        <TabsContent value="attachments">
          <AttachmentList projectId={projectId} attachments={attachments} canWrite={canWrite} />
        </TabsContent>
      </Tabs>
    </>
  )
}
