import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import type { Issue } from "@watchpost/contract"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

import { occurrenceKeys } from "#/domains/events/detail/event-view.ts"
import { frameLocation } from "#/domains/events/detail/stack-trace/frames.ts"
import { eventQueries } from "#/domains/events/queries.ts"
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/index.ts"

function StackPreview({ issue, projectId }: { readonly issue: Issue; readonly projectId: string }) {
  const { t } = useTranslation("issues")
  const events = useInfiniteQuery(eventQueries.list(projectId, { issueId: issue.id }))
  const latest = events.data?.[0]?.event_id
  const event = useQuery({
    ...eventQueries.detail(projectId, latest ?? ""),
    enabled: latest !== undefined,
  })
  if (events.isError || event.isError)
    return (
      <div data-slot="issue-preview-message" className="p-4 text-muted-foreground">
        {t("feed.stackError")}
      </div>
    )
  if (events.isPending || (latest !== undefined && event.isPending))
    return (
      <output data-slot="issue-preview-message" className="block p-4 text-muted-foreground">
        {t("common:search.loading")}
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
  const keys = occurrenceKeys(
    frames,
    (frame) =>
      `${frame.filename ?? frame.abs_path ?? ""}:${frame.lineno ?? ""}:${frame.function ?? ""}`,
  )
  return (
    <div data-slot="issue-stack-preview">
      {frames.map((frame, index) => {
        const location = frameLocation(frame)
        return (
          <div
            key={keys[index]}
            data-slot="issue-stack-frame"
            data-in-app={frame.in_app ?? undefined}
            className="border-b border-border-secondary px-3 py-2 text-left text-xs wrap-anywhere last:border-b-0"
          >
            <div className="flex items-center gap-1 font-mono">
              <span>{location === "" ? "—" : location}</span>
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

function PerformancePreview({ issue }: { readonly issue: Issue }) {
  const { t } = useTranslation("issues")
  const evidence = Option.getOrElse(issue.evidence_display, () => [])
  if (evidence.length === 0) {
    return (
      <div data-slot="issue-preview-message" className="p-4 text-xs text-muted-foreground">
        {Option.getOrElse(issue.subtitle, () => t("feed.noStackTrace"))}
      </div>
    )
  }
  return (
    <div data-slot="issue-performance-preview" className="flex flex-col text-left">
      {evidence.map((item) => (
        <div
          key={`${item.name}:${item.value}`}
          data-slot="issue-stack-frame"
          data-in-app={item.important || undefined}
          className="flex flex-col gap-1 border-b border-border-secondary px-3 py-2 text-xs last:border-b-0"
        >
          <span className="font-medium text-muted-foreground">{item.name}</span>
          <span className="font-mono break-all text-foreground">{item.value}</span>
        </div>
      ))}
    </div>
  )
}

export function IssuePreview({
  issue,
  projectId,
  title,
}: {
  readonly issue: Issue
  readonly projectId: string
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
        {issue.issue_category === "performance" ? (
          <PerformancePreview issue={issue} />
        ) : (
          <StackPreview issue={issue} projectId={projectId} />
        )}
      </HoverCardContent>
    </HoverCard>
  )
}
