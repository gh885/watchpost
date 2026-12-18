import { IconExpand } from "@sentry/icons/expand"
import { IconInfo } from "@sentry/icons/info"
import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import type { IssueRelease, RecordedAction } from "@watchpost/contract"
import { Option } from "effect"
import { Fragment, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import {
  issueActivitiesQueryOptions,
  useMergedIssues,
  useUnmergeIssue,
} from "#/domains/issues/queries.ts"
import type { OrganizationMember } from "#/domains/organizations/queries.ts"
import { CommitHeading } from "#/domains/releases/CommitHeading.tsx"
import { commitAuthor, relativeTime } from "#/domains/releases/format.ts"
import { useIssueReleases, useReleaseCommits } from "#/domains/releases/queries.ts"
import type { Issue } from "#/shared/api/client.ts"
import { LoadMoreButton, QueryBoundary } from "#/shared/query/QueryState.tsx"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
  Button,
  Item,
  ItemActions,
  ItemTitle,
  Separator,
  toast,
} from "@/index.ts"

const DIVIDER = "console-issue-detail-rail-divider"
const RELEASE_VALUE =
  "text-sm underline decoration-dotted decoration-border-strong underline-offset-2"

function Section({
  id,
  title,
  aside,
  children,
}: {
  readonly id: string
  readonly title: string
  readonly aside?: ReactNode
  readonly children: ReactNode
}) {
  return (
    <>
      <Separator className={DIVIDER} />
      <Accordion defaultValue={[id]}>
        <AccordionItem value={id}>
          <AccordionTrigger>
            <span>{title}</span>
            {aside}
          </AccordionTrigger>
          <AccordionContent>
            <div className="flex flex-col gap-2 py-2 ps-5.5">{children}</div>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </>
  )
}

export function IssueDetailRail({
  issue,
  projectId,
  userId,
  members,
  canWrite,
}: {
  readonly issue: Issue
  readonly projectId: string
  readonly userId: Option.Option<string>
  readonly members: readonly OrganizationMember[]
  readonly canWrite: boolean
}) {
  const { t, i18n } = useTranslation("issues")
  const { t: tc } = useTranslation("common")
  const activities = useInfiniteQuery(issueActivitiesQueryOptions(userId, projectId, issue.id))
  const mergedQuery = useQuery(useMergedIssues(userId, projectId, issue.id))
  const unmerge = useUnmergeIssue(userId, projectId, issue.id)
  const releaseList = useIssueReleases(projectId, issue.id).data?.releases ?? []
  const firstRelease = releaseList.reduce<IssueRelease | undefined>(
    (earliest, release) =>
      earliest === undefined || release.first_seen < earliest.first_seen ? release : earliest,
    undefined,
  )
  const commits = useReleaseCommits(projectId, firstRelease?.version)
  const memberName = (id: string) => members.find((member) => member.id === id)?.name ?? id
  const statusLabel = (status: "unresolved" | "resolved" | "ignored") =>
    status === "unresolved"
      ? t("detail.activity.unresolved")
      : status === "resolved"
        ? tc("status.resolved")
        : tc("status.ignored")
  const priorityLabel = (priority: "high" | "medium" | "low") =>
    priority === "high"
      ? t("feed.high")
      : priority === "medium"
        ? t("feed.mediumShort")
        : t("feed.low")
  const assigneeLabel = (assignee: Option.Option<string>) =>
    Option.match(assignee, {
      onNone: () => t("feed.unassigned"),
      onSome: memberName,
    })
  const describe = (record: RecordedAction): string | null => {
    const actor = Option.match(record.actorId, {
      onNone: () => t("detail.activity.system"),
      onSome: memberName,
    })
    const action = record.action
    switch (action.type) {
      case "event_counted":
        return null
      case "issue_created":
        return t("detail.activity.issueCreated", { actor })
      case "issue_regressed":
        return t("detail.activity.issueRegressed", { actor })
      case "status_changed":
        return t("detail.activity.statusChanged", {
          actor,
          from: statusLabel(action.previousStatus),
          to: statusLabel(action.status),
        })
      case "priority_changed":
        return t("detail.activity.priorityChanged", {
          actor,
          from: priorityLabel(action.previousPriority),
          to: priorityLabel(action.priority),
        })
      case "assignee_changed":
        return t("detail.activity.assigneeChanged", {
          actor,
          from: assigneeLabel(action.previousAssigneeId),
          to: assigneeLabel(action.assigneeId),
        })
      case "issue_deleted":
        return t("detail.activity.issueDeleted", { actor })
      case "issues_merged":
        return t("detail.activity.issuesMerged", { actor, count: action.childIssueIds.length })
      case "issues_unmerged":
        return t("detail.activity.issuesUnmerged", { actor })
    }
    return null
  }
  const seen = [
    [
      "lastSeen",
      t("detail.rail.lastSeen"),
      relativeTime(issue.last_seen, i18n.language),
      releaseList[0]?.version,
    ],
    [
      "firstSeen",
      t("detail.rail.firstSeen"),
      relativeTime(issue.first_seen, i18n.language),
      firstRelease?.version,
    ],
  ] as const

  return (
    <aside
      className="console-issue-detail-rail flex min-w-0 flex-col border-l border-border bg-card px-4 py-3"
      id="issue-detail-rail"
    >
      <div className="flex flex-col gap-1.5 ps-5.5">
        {seen.map(([id, label, value, release]) => (
          <div key={id} className="flex flex-col">
            <p className="flex h-5 items-center gap-1 leading-5 text-foreground">
              <span className="font-medium">{label}</span>
              <span>{value}</span>
            </p>
            <p className="flex h-5 items-center gap-1.25 text-xs leading-5 text-muted-foreground">
              <span>{t("detail.rail.inRelease")}</span>
              {release === undefined ? (
                <span className={RELEASE_VALUE}>{t("detail.rail.noReleases")}</span>
              ) : (
                <Link
                  to="/events/releases/$version"
                  params={{ version: release }}
                  search={{ projectId }}
                  className={RELEASE_VALUE}
                >
                  {release}
                </Link>
              )}
            </p>
          </div>
        ))}
      </div>

      <Section id="commits" title={t("detail.rail.suspectCommits")}>
        {firstRelease === undefined ? (
          <span className="text-link">{t("detail.rail.noReleases")}</span>
        ) : (
          <QueryBoundary query={commits}>
            {(data) =>
              data.commits.length === 0 ? (
                <span className="text-link">{t("detail.rail.noSuspectCommits")}</span>
              ) : (
                <ul className="flex flex-col gap-2">
                  {data.commits.map((commit) => {
                    const author = commitAuthor(commit)
                    return (
                      <li
                        key={`${commit.repository}:${commit.id}`}
                        className="flex flex-col gap-0.5"
                      >
                        <CommitHeading commit={commit} />
                        <span className="truncate text-xs text-muted-foreground">
                          {author === "" ? commit.repository : `${author} · ${commit.repository}`}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              )
            }
          </QueryBoundary>
        )}
      </Section>

      <Section
        id="seer"
        title={t("detail.rail.seerAutofix")}
        aside={<IconInfo aria-hidden="true" size="sm" className="text-muted-foreground" />}
      >
        <div className="flex flex-col items-start gap-3 rounded-md border p-3">
          <p className="font-medium">{t("detail.rail.seerTitle")}</p>
          <p className="text-muted-foreground">{t("detail.rail.seerText")}</p>
          <Button size="sm" variant="outline">
            <IconExpand aria-hidden="true" size="xs" />
            {t("detail.rail.seerAction")}
          </Button>
        </div>
      </Section>

      <Section id="links" title={t("detail.rail.externalLinks")}>
        <span className="text-link">{t("detail.rail.externalLinksHint")}</span>
      </Section>

      <Section id="activity" title={t("detail.rail.activity")}>
        <QueryBoundary
          query={activities}
          isEmpty={(data) => data.pages.every((page) => page.activities.length === 0)}
          emptyTitle={t("detail.activity.empty")}
          emptyDescription=""
        >
          {(data) => {
            const entries = data.pages.flatMap((page) => page.activities)
            return (
              <div className="flex flex-col gap-3">
                <ul className="flex flex-col gap-3">
                  {entries.map((record) => {
                    const text = describe(record)
                    if (text === null) return null
                    return (
                      <li
                        key={record.position.id}
                        className="console-issue-detail-activity-row grid items-start gap-2"
                      >
                        <span
                          className="mx-2 my-1.75 size-2 rounded-full bg-border-strong"
                          aria-hidden="true"
                        />
                        <div className="flex flex-col gap-0.5">
                          <p className="text-muted-foreground">{text}</p>
                          <p className="text-muted-foreground">
                            {relativeTime(record.position.occurredAt, i18n.language)}
                          </p>
                        </div>
                      </li>
                    )
                  })}
                </ul>
                <LoadMoreButton
                  hasNextPage={activities.hasNextPage}
                  isFetchingNextPage={activities.isFetchingNextPage}
                  onLoadMore={() => {
                    void activities.fetchNextPage()
                  }}
                  label={t("detail.rail.expand")}
                />
              </div>
            )
          }}
        </QueryBoundary>
      </Section>

      <Fragment>
        <Separator className={DIVIDER} />
        <Item size="xs">
          <ItemTitle>{t("detail.rail.similar")}</ItemTitle>
          <ItemActions className="ml-auto">
            <Button size="xs" variant="ghost">
              {t("detail.rail.view")}
            </Button>
          </ItemActions>
        </Item>
      </Fragment>
      <Section id="merged" title={t("detail.rail.merged")}>
        <QueryBoundary query={mergedQuery}>
          {(data) =>
            data.merged.length === 0 ? (
              <span className="text-link">{t("detail.rail.noMerged")}</span>
            ) : (
              <ul className="flex flex-col gap-2">
                {data.merged.map((merged) => (
                  <li key={merged.id} className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate" title={merged.title}>
                      {merged.title}
                    </span>
                    {canWrite && (
                      <Button
                        size="xs"
                        variant="outline"
                        disabled={unmerge.isPending}
                        onClick={() => {
                          unmerge.mutate(merged.id, {
                            onSuccess: () => {
                              toast.add({ title: t("detail.rail.unmerged") })
                            },
                            onError: () => {
                              toast.add({
                                title: t("detail.rail.unmergeError"),
                                type: "error",
                              })
                            },
                          })
                        }}
                      >
                        {t("detail.rail.unmerge")}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )
          }
        </QueryBoundary>
      </Section>
      <Separator className={DIVIDER} />
    </aside>
  )
}
