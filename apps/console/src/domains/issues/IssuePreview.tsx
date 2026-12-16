import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

import { eventQueryOptions, eventsQueryOptions } from "#/domains/events/queries.ts"
import type { Issue } from "#/shared/api/client.ts"
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/index.ts"

function StackPreview({
  issue,
  projectId,
  userId,
}: {
  readonly issue: Issue
  readonly projectId: string
  readonly userId: string | undefined
}) {
  const { t } = useTranslation("issues")
  const userOption = Option.fromUndefinedOr(userId)
  const events = useInfiniteQuery(eventsQueryOptions(userOption, projectId, { issueId: issue.id }))
  const latest = events.data?.[0]?.event_id
  const event = useQuery(eventQueryOptions(userOption, projectId, latest ?? ""))
  if (events.isError || event.isError)
    return (
      <div data-slot="issue-preview-message" className="p-4 text-muted-foreground">
        {t("feed.stackError")}
      </div>
    )
  if (events.isPending || (latest !== undefined && event.isPending))
    return (
      <output data-slot="issue-preview-message" className="block p-4 text-muted-foreground">
        {t("search.loading")}
      </output>
    )
  const frames = (
    event.data?.event.exception?.values.flatMap((v) => v.stacktrace?.frames ?? []) ?? []
  )
    .slice(-8)
    .toReversed()
  if (frames.length === 0)
    return (
      <div data-slot="issue-preview-message" className="p-4 text-muted-foreground">
        {t("feed.noStackTrace")}
      </div>
    )
  const occurrences = new Map<string, number>()
  return (
    <div data-slot="issue-stack-preview">
      {frames.map((frame) => {
        const identity = `${frame.filename ?? frame.abs_path ?? ""}:${frame.lineno ?? ""}:${frame.function ?? ""}`
        const count = occurrences.get(identity) ?? 0
        occurrences.set(identity, count + 1)
        return (
          <div
            key={`${identity}:${count}`}
            data-slot="issue-stack-frame"
            data-in-app={frame.in_app ?? undefined}
            className="border-b border-border-secondary px-3 py-2 text-left text-xs wrap-anywhere last:border-b-0"
          >
            <div className="flex items-center gap-1 font-mono">
              <span>
                {frame.filename ?? frame.abs_path ?? "—"}
                {frame.lineno === undefined ? "" : `:${frame.lineno}`}
                {frame.colno === undefined ? "" : `:${frame.colno}`}
              </span>
            </div>
            <div className="flex items-center gap-1 text-muted-foreground">
              {frame.function !== undefined && frame.function !== "" ? (
                <>
                  {t("feed.inFunction")} <strong className="font-medium">{frame.function}</strong>
                </>
              ) : (
                "—"
              )}
              {frame.in_app === true && <span className="ml-auto">{t("feed.inApp")}</span>}
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function IssuePreview({
  issue,
  projectId,
  userId,
  title,
}: {
  readonly issue: Issue
  readonly projectId: string
  readonly userId: string | undefined
  readonly title: string
}) {
  return (
    <HoverCard>
      <HoverCardTrigger
        delay={400}
        render={<strong data-slot="issue-title" className="relative font-medium" />}
      >
        {title}
      </HoverCardTrigger>
      <HoverCardContent side="top" align="start" sideOffset={8}>
        <StackPreview issue={issue} projectId={projectId} userId={userId} />
      </HoverCardContent>
    </HoverCard>
  )
}
