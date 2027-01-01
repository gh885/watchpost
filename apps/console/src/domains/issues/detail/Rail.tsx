import { IconExpand } from "@sentry/icons/expand"
import { IconInfo } from "@sentry/icons/info"
import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import type { Issue, IssueId, ProjectId } from "@watchpost/contract"
import { Fragment, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import type { OrganizationMember } from "#/auth/organization.ts"
import { issueQueries, useUnmergeIssue } from "#/domains/issues/queries.ts"
import { commitAuthor, CommitHeading } from "#/domains/releases/CommitHeading.tsx"
import { releaseQueries } from "#/domains/releases/queries.ts"
import { formatRelativeTime } from "#/shared/format.ts"
import { mutationToast } from "#/shared/query/mutations.ts"
import { LoadMoreButton, QueryError } from "#/shared/query/QueryFeedback.tsx"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion.tsx"
import { Button } from "@/components/ui/button.tsx"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"
import { Item, ItemActions, ItemTitle } from "@/components/ui/item.tsx"
import { Separator } from "@/components/ui/separator.tsx"
import { Skeleton } from "@/components/ui/skeleton.tsx"

import { describeIssueActivity, earliestRelease } from "./activity.ts"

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

function SuspectCommitsSection({
  projectId,
  firstReleaseVersion,
}: {
  readonly projectId: ProjectId
  readonly firstReleaseVersion: string | undefined
}) {
  const { t } = useTranslation("issues")
  const commits = useQuery(releaseQueries.commits(projectId, firstReleaseVersion))

  let content: ReactNode
  if (firstReleaseVersion === undefined) {
    content = <span className="text-link">{t("detail.rail.noReleases")}</span>
  } else if (commits.isPending) {
    content = <Skeleton className="h-8 w-full" />
  } else if (commits.isLoadingError) {
    content = (
      <QueryError
        onRetry={() => {
          void commits.refetch()
        }}
      />
    )
  } else if (commits.data.commits.length === 0) {
    content = <span className="text-link">{t("detail.rail.noSuspectCommits")}</span>
  } else {
    content = (
      <ul className="flex flex-col gap-2">
        {commits.data.commits.map((commit) => {
          const author = commitAuthor(commit)
          return (
            <li key={`${commit.repository}:${commit.id}`} className="flex flex-col gap-0.5">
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
  return (
    <Section id="commits" title={t("detail.rail.suspectCommits")}>
      {content}
    </Section>
  )
}

function ActivitySection({
  projectId,
  issueId,
  members,
}: {
  readonly projectId: ProjectId
  readonly issueId: IssueId
  readonly members: readonly OrganizationMember[]
}) {
  const { t, i18n } = useTranslation("issues")
  const { t: tc } = useTranslation("common")
  const activities = useInfiniteQuery(issueQueries.activities(projectId, issueId))
  const records = activities.data?.pages.flatMap((page) => page.activities) ?? []
  let content: ReactNode
  if (activities.isPending) {
    content = <Skeleton className="h-12 w-full" />
  } else if (activities.isLoadingError) {
    content = (
      <QueryError
        onRetry={() => {
          void activities.refetch()
        }}
      />
    )
  } else if (records.length === 0) {
    content = (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>{t("detail.activity.empty")}</EmptyTitle>
        </EmptyHeader>
      </Empty>
    )
  } else {
    const memberById = new Map(members.map((member) => [member.id, member.name] as const))
    const memberName = (id: string) => memberById.get(id) ?? id
    content = (
      <div className="flex flex-col gap-3">
        <ul className="flex flex-col gap-3">
          {records.map((record) => {
            const text = describeIssueActivity(record, memberName, t, tc)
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
                    {formatRelativeTime(record.position.occurredAt, i18n.language, "short")}
                  </p>
                </div>
              </li>
            )
          })}
        </ul>
        <LoadMoreButton query={activities} label={t("detail.rail.expand")} />
      </div>
    )
  }
  return (
    <Section id="activity" title={t("detail.rail.activity")}>
      {content}
    </Section>
  )
}

function MergedIssuesSection({
  projectId,
  issueId,
  canWrite,
}: {
  readonly projectId: ProjectId
  readonly issueId: IssueId
  readonly canWrite: boolean
}) {
  const { t } = useTranslation("issues")
  const mergedQuery = useQuery(issueQueries.merges(projectId, issueId))
  const unmerge = useUnmergeIssue(projectId, issueId)

  let content: ReactNode
  if (mergedQuery.isPending) {
    content = <Skeleton className="h-8 w-full" />
  } else if (mergedQuery.isLoadingError) {
    content = (
      <QueryError
        onRetry={() => {
          void mergedQuery.refetch()
        }}
      />
    )
  } else if (mergedQuery.data.merged.length === 0) {
    content = <span className="text-link">{t("detail.rail.noMerged")}</span>
  } else {
    content = (
      <ul className="flex flex-col gap-2">
        {mergedQuery.data.merged.map((merged) => (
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
                  unmerge.mutate(
                    merged.id,
                    mutationToast({
                      success: t("detail.rail.unmerged"),
                      error: t("detail.rail.unmergeError"),
                    }),
                  )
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
  return (
    <Section id="merged" title={t("detail.rail.merged")}>
      {content}
    </Section>
  )
}

export function IssueDetailRail({
  issue,
  projectId,
  members,
  canWrite,
}: {
  readonly issue: Issue
  readonly projectId: ProjectId
  readonly members: readonly OrganizationMember[]
  readonly canWrite: boolean
}) {
  const { t, i18n } = useTranslation("issues")
  const releaseList = useQuery(releaseQueries.forIssue(projectId, issue.id)).data?.releases ?? []
  const firstRelease = earliestRelease(releaseList)
  const seen = [
    [
      "lastSeen",
      t("detail.rail.lastSeen"),
      formatRelativeTime(issue.last_seen, i18n.language, "short"),
      releaseList[0]?.version,
    ],
    [
      "firstSeen",
      t("detail.rail.firstSeen"),
      formatRelativeTime(issue.first_seen, i18n.language, "short"),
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

      <SuspectCommitsSection projectId={projectId} firstReleaseVersion={firstRelease?.version} />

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

      <ActivitySection projectId={projectId} issueId={issue.id} members={members} />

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
      <MergedIssuesSection projectId={projectId} issueId={issue.id} canWrite={canWrite} />
      <Separator className={DIVIDER} />
    </aside>
  )
}
