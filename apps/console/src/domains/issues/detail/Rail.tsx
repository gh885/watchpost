import { IconExpand } from "@sentry/icons/expand"
import { IconInfo } from "@sentry/icons/info"
import { Link } from "@tanstack/react-router"
import { Option } from "effect"
import { type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { relativeTime } from "#/domains/releases/format.ts"
import { useIssueReleases, useReleaseCommits } from "#/domains/releases/queries.ts"
import type { Issue } from "#/shared/api/client.ts"
import { QueryState } from "#/shared/query/QueryState.tsx"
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
  Textarea,
} from "@/index.ts"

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
    <Accordion defaultValue={[id]}>
      <AccordionItem value={id}>
        <AccordionTrigger>
          <span>{title}</span>
          {aside}
        </AccordionTrigger>
        <AccordionContent>
          <div className="console-issue-detail-rail-content">{children}</div>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  )
}

export function IssueDetailRail({
  issue,
  projectId,
}: {
  readonly issue: Issue
  readonly projectId: string
}) {
  const { t, i18n } = useTranslation("issues")
  const releases = useIssueReleases(projectId, issue.id)
  const releaseList = releases.data?.releases ?? []
  const newestRelease = releaseList[0]
  const firstRelease = releaseList.reduce<(typeof releaseList)[number] | undefined>(
    (earliest, release) =>
      earliest === undefined || release.first_seen < earliest.first_seen ? release : earliest,
    undefined,
  )
  const commits = useReleaseCommits(projectId, firstRelease?.version)
  const seen = [
    {
      id: "lastSeen",
      label: t("detail.rail.lastSeen"),
      value: relativeTime(issue.last_seen, i18n.language),
      release: newestRelease?.version,
    },
    {
      id: "firstSeen",
      label: t("detail.rail.firstSeen"),
      value: relativeTime(issue.first_seen, i18n.language),
      release: firstRelease?.version,
    },
  ] as const
  const commitList = commits.data?.commits ?? []

  return (
    <aside className="console-issue-detail-rail" id="issue-detail-rail">
      <div className="console-issue-detail-seen">
        {seen.map((item) => (
          <div key={item.id} className="console-issue-detail-seen-group">
            <p className="console-issue-detail-seen-row">
              <span className="console-issue-detail-seen-label">{item.label}</span>
              <span>{item.value}</span>
            </p>
            <p className="console-issue-detail-seen-release">
              <span>{t("detail.rail.inRelease")}</span>
              {item.release === undefined ? (
                <span className="console-issue-detail-seen-release-value">
                  {t("detail.rail.noReleases")}
                </span>
              ) : (
                <Link
                  to="/events/releases/$version"
                  params={{ version: item.release }}
                  search={{ projectId }}
                  className="console-issue-detail-seen-release-value"
                >
                  {item.release}
                </Link>
              )}
            </p>
          </div>
        ))}
      </div>

      <Separator className="console-issue-detail-rail-divider" />

      <Section id="commits" title={t("detail.rail.suspectCommits")}>
        {firstRelease === undefined ? (
          <span className="console-issue-detail-rail-link">{t("detail.rail.noReleases")}</span>
        ) : commits.isPending ? (
          <QueryState pending />
        ) : commits.isError ? (
          <QueryState
            error={commits.error}
            onRetry={() => {
              void commits.refetch()
            }}
          />
        ) : commitList.length === 0 ? (
          <span className="console-issue-detail-rail-link">
            {t("detail.rail.noSuspectCommits")}
          </span>
        ) : (
          <ul className="flex flex-col gap-2">
            {commitList.map((commit) => {
              const message = Option.getOrNull(commit.message)
              const [title] = (message ?? "").split("\n")
              const author = [
                Option.getOrNull(commit.author_name),
                Option.getOrNull(commit.author_email),
              ]
                .filter((part): part is string => part !== null && part !== "")
                .join(" ")
              return (
                <li key={`${commit.repository}:${commit.id}`} className="flex flex-col gap-0.5">
                  <span className="flex items-baseline gap-1.5">
                    <code className="shrink-0 text-xs text-muted-foreground">
                      {commit.id.slice(0, 7)}
                    </code>
                    <span className="min-w-0 truncate" title={message ?? commit.id}>
                      {title === undefined || title === "" ? commit.id : title}
                    </span>
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    {author === "" ? commit.repository : `${author} · ${commit.repository}`}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </Section>

      <Separator className="console-issue-detail-rail-divider" />

      <Section
        id="seer"
        title={t("detail.rail.seerAutofix")}
        aside={<IconInfo aria-hidden="true" size="sm" className="console-issue-detail-rail-info" />}
      >
        <div className="console-issue-detail-seer">
          <p className="console-issue-detail-seer-title">{t("detail.rail.seerTitle")}</p>
          <p className="console-issue-detail-seer-text">{t("detail.rail.seerText")}</p>
          <div>
            <Button size="sm" variant="outline">
              <IconExpand aria-hidden="true" size="xs" />
              {t("detail.rail.seerAction")}
            </Button>
          </div>
        </div>
      </Section>

      <Separator className="console-issue-detail-rail-divider" />

      <Section id="links" title={t("detail.rail.externalLinks")}>
        <span className="console-issue-detail-rail-link">{t("detail.rail.externalLinksHint")}</span>
      </Section>

      <Separator className="console-issue-detail-rail-divider" />

      <Section id="activity" title={t("detail.rail.activity")}>
        <div className="console-issue-detail-activity">
          <Textarea
            aria-label={t("detail.rail.addComment")}
            placeholder={t("detail.rail.addComment")}
            rows={2}
          />
          <div className="console-issue-detail-activity-item">
            <span className="console-issue-detail-activity-avatar" aria-hidden="true" />
            <div className="console-issue-detail-activity-content">
              <p className="console-issue-detail-activity-text">
                <strong>{t("detail.rail.firstSeen")}</strong>{" "}
                <span>{t("detail.rail.withPriority")}</span>
                <span className="console-issue-detail-activity-badge">
                  {t("detail.rail.priorityHigh")}
                </span>
              </p>
              <p className="console-issue-detail-activity-time">{t("detail.rail.timeAgo")}</p>
            </div>
          </div>
          <div>
            <Button size="xs" variant="outline">
              {t("detail.rail.expand")}
            </Button>
          </div>
        </div>
      </Section>

      <Separator className="console-issue-detail-rail-divider" />

      <Item size="xs">
        <ItemTitle>{t("detail.rail.similar")}</ItemTitle>
        <ItemActions className="ml-auto">
          <Button size="xs" variant="ghost">
            {t("detail.rail.view")}
          </Button>
        </ItemActions>
      </Item>

      <Separator className="console-issue-detail-rail-divider" />

      <Item size="xs">
        <ItemTitle>{t("detail.rail.merged")}</ItemTitle>
        <ItemActions className="ml-auto">
          <Button size="xs" variant="ghost">
            {t("detail.rail.view")}
          </Button>
        </ItemActions>
      </Item>

      <Separator className="console-issue-detail-rail-divider" />
    </aside>
  )
}
