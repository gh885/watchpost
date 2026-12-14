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
  const events = useInfiniteQuery(
    eventsQueryOptions(Option.fromUndefinedOr(userId), projectId, { issueId: issue.id }),
  )
  const latest = events.data?.[0]?.event_id
  const event = useQuery(eventQueryOptions(Option.fromUndefinedOr(userId), projectId, latest ?? ""))
  if (events.isError || event.isError)
    return <div data-slot="issue-preview-message">{t("feed.stackError")}</div>
  if (events.isPending || (latest !== undefined && event.isPending)) {
    return <output data-slot="issue-preview-message">{t("search.loading")}</output>
  }
  const frames =
    event.data?.event.exception?.values.flatMap((value) => value.stacktrace?.frames ?? []) ?? []
  if (frames.length === 0)
    return <div data-slot="issue-preview-message">{t("feed.noStackTrace")}</div>
  const occurrences = new Map<string, number>()
  const frameKeys = frames
    .slice(-8)
    .toReversed()
    .map((frame) => {
      const identity = `${frame.filename ?? frame.abs_path ?? ""}:${frame.lineno ?? ""}:${frame.function ?? ""}`
      const occurrence = occurrences.get(identity) ?? 0
      occurrences.set(identity, occurrence + 1)
      return `${identity}:${occurrence}`
    })
  return (
    <div data-slot="issue-stack-preview">
      {frames
        .slice(-8)
        .toReversed()
        .map((frame, index) => (
          <div
            key={frameKeys[index]}
            data-slot="issue-stack-frame"
            data-in-app={frame.in_app ?? undefined}
          >
            <div>
              <span>
                {frame.filename ?? frame.abs_path ?? "—"}
                {frame.lineno === undefined ? "" : `:${frame.lineno}`}
                {frame.colno === undefined ? "" : `:${frame.colno}`}
              </span>
            </div>
            <div>
              {frame.function === undefined || frame.function === "" ? (
                "—"
              ) : (
                <>
                  {t("feed.inFunction")} <strong>{frame.function}</strong>
                </>
              )}
              {frame.in_app === true ? <span>{t("feed.inApp")}</span> : null}
            </div>
          </div>
        ))}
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
      <HoverCardTrigger delay={400} render={<strong data-slot="issue-title" />}>
        {title}
      </HoverCardTrigger>
      <HoverCardContent side="top" align="start" sideOffset={8}>
        <StackPreview issue={issue} projectId={projectId} userId={userId} />
      </HoverCardContent>
    </HoverCard>
  )
}
