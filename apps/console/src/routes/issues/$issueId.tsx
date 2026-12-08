import { useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from "@watchpost/ui"
import { Option } from "effect"
import { JsonCodeBlock } from "#/shared/ui/JsonCodeBlock.tsx"
import { EventsList } from "#/domains/events/EventsList.tsx"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { QueryState } from "#/shared/query/QueryState.tsx"
import { useProjects } from "#/domains/projects/queries.ts"
import type { IssueStatus } from "#/shared/api/client.ts"
import { formatTime } from "#/shared/lib/time.ts"
import { IssueStatusBadge } from "#/domains/issues/IssueStatusBadge.tsx"
import { issueQueryOptions, useIssueStatus } from "#/domains/issues/queries.ts"
import { parseProjectSearch } from "#/domains/projects/search.ts"
import { pageTitle } from "#/shared/lib/route.ts"

export const Route = createFileRoute("/issues/$issueId")({
  validateSearch: parseProjectSearch,
  head: ({ match }) => ({
    meta: [{ title: pageTitle(match.context.i18n, "issues:title") }],
  }),
  component: IssueDetailRoute,
})

function Stat({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <div>
      <p className="text-muted-foreground">{label}</p>
      <p>{value}</p>
    </div>
  )
}

function StatusActions({
  userId,
  projectId,
  issueId,
  status,
  canWrite,
}: {
  readonly userId: string | undefined
  readonly projectId: string
  readonly issueId: string
  readonly status: IssueStatus
  readonly canWrite: boolean
}) {
  const { t } = useTranslation("issues")
  const mutation = useIssueStatus(Option.fromUndefinedOr(userId), projectId, issueId)
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        size="xs"
        disabled={!canWrite || mutation.isPending}
        onClick={() => {
          mutation.mutate(status === "resolved" ? "unresolved" : "resolved")
        }}
      >
        {status === "resolved" ? t("detail.actions.reopen") : t("detail.actions.resolve")}
      </Button>
      <Button
        size="xs"
        variant="outline"
        disabled={!canWrite || mutation.isPending || status === "ignored"}
        onClick={() => {
          mutation.mutate("ignored")
        }}
      >
        {t("detail.actions.archive")}
      </Button>
      {mutation.isError ? (
        <span role="alert" className="text-xs text-destructive">
          {t("detail.updateError")}
        </span>
      ) : null}
    </div>
  )
}

function IssueDetailRoute() {
  const { issueId } = Route.useParams()
  const { projectId } = Route.useSearch()
  const { t, i18n } = useTranslation("issues")
  const projects = useProjects(projectId)
  const query = useQuery(
    issueQueryOptions(
      Option.fromUndefinedOr(projects.userId),
      projects.project?.projectId ?? "",
      issueId,
    ),
  )
  const issue = query.data
  return (
    <>
      <PageHeader
        crumbs={[t("title")]}
        title={issue?.title ?? issueId}
        actions={
          issue && projects.project ? (
            <StatusActions
              userId={projects.userId}
              projectId={projects.project.projectId}
              issueId={issueId}
              status={issue.status}
              canWrite={projects.project.canWrite}
            />
          ) : undefined
        }
      />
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
              <CardHeader>
                <CardTitle className="flex flex-wrap items-center gap-2 text-sm">
                  <Badge variant="outline">
                    {Option.getOrElse(query.data.level, () => query.data.type)}
                  </Badge>
                  <span className="break-all">{query.data.title}</span>
                  <IssueStatusBadge status={query.data.status} />
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-6 text-xs">
                <Stat
                  label={t("columns.eventCount")}
                  value={query.data.count.toLocaleString(i18n.language)}
                />
                <Stat
                  label={t("detail.firstSeen")}
                  value={formatTime(query.data.first_seen, i18n.language)}
                />
                <Stat
                  label={t("columns.lastSeen")}
                  value={formatTime(query.data.last_seen, i18n.language)}
                />
                {Option.match(query.data.location, {
                  onNone: () => null,
                  onSome: (location) => (
                    <JsonCodeBlock
                      code={JSON.stringify(location, null, 2)}
                      size="sm"
                      className="w-full max-w-full"
                    />
                  ),
                })}
              </CardContent>
            </Card>
            <h2 className="text-sm font-medium">{t("detail.tabs.events")}</h2>
            <EventsList
              userId={projects.userId}
              projectId={projects.project.projectId}
              filters={{ issueId }}
            />
          </>
        )}
      </div>
    </>
  )
}
