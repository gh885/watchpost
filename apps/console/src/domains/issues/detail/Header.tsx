import { IconCopy } from "@sentry/icons/copy"
import { Link } from "@tanstack/react-router"
import type { Issue, IssuePriority, ProjectId } from "@watchpost/contract"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

import type { OrganizationMember } from "#/auth/organization.ts"
import { IssueArchiveDetails } from "#/domains/issues/controls/ArchiveMenu.tsx"
import { IssueAssistantActions } from "#/domains/issues/controls/IssueAssistantActions.tsx"
import { issueUrl, splitIssueHeading } from "#/domains/issues/format.ts"
import type { IssueStatusUpdate } from "#/domains/issues/queries.ts"
import { ProjectIcon } from "#/domains/projects/ProjectIcon.tsx"
import { copyWithToast } from "#/shared/clipboard.ts"
import { numberFormat } from "#/shared/format.ts"
import { PageHeader } from "@/components/page-header.tsx"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb.tsx"
import { Button } from "@/components/ui/button.tsx"

import { IssueDetailActions } from "./HeaderActions.tsx"

export type IssueProject = {
  readonly projectId: ProjectId
  readonly slug: string
  readonly platform: string | undefined
}

export function IssueDetailHeader({
  issue,
  project,
  period,
  members,
  currentUserId,
  canWrite,
  busy,
  deletePending,
  onStatusChange,
  onPriorityChange,
  onAssigneeChange,
  onDelete,
  onShowEvents,
  onShowUsers,
}: {
  readonly issue: Issue
  readonly project: IssueProject
  readonly period: string
  readonly members: readonly OrganizationMember[]
  readonly currentUserId: string | undefined
  readonly canWrite: boolean
  readonly busy: boolean
  readonly deletePending: boolean
  readonly onStatusChange: (input: IssueStatusUpdate["status"] | IssueStatusUpdate) => void
  readonly onPriorityChange: (priority: IssuePriority) => void
  readonly onAssigneeChange: (assigneeId: string | null) => void
  readonly onDelete: () => void
  readonly onShowEvents: () => void
  readonly onShowUsers: () => void
}) {
  const { t, i18n } = useTranslation("issues")
  const { t: tc } = useTranslation("common")
  const disabled = !canWrite || busy || deletePending
  const { heading, message } = splitIssueHeading(issue)
  const location = Option.getOrUndefined(issue.location)?.filename
  const statusLabel =
    issue.status === "unresolved"
      ? t("feed.new")
      : issue.status === "resolved"
        ? tc("status.resolved")
        : tc("status.ignored")
  const fmt = numberFormat(i18n.language)
  const copy = (value: string) => void copyWithToast(value, t("feed.copied"), t("feed.copyError"))
  const copyLink = () => {
    copy(issueUrl(window.location.origin, project.projectId, issue.id))
  }
  const counts = [
    [
      t("detail.summary.events"),
      fmt.format(Option.getOrElse(issue.period_count, () => issue.count)),
      onShowEvents,
    ],
    [
      t("detail.summary.users", { period }),
      fmt.format(Option.getOrElse(issue.period_user_count, () => 0)),
      onShowUsers,
    ],
  ] as const

  return (
    <>
      <PageHeader
        leading={
          <Breadcrumb>
            <BreadcrumbList>
              <BreadcrumbItem>
                <BreadcrumbLink
                  render={<Link to="/issues" search={{ projectId: project.projectId }} />}
                >
                  {t("title")}
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator>/</BreadcrumbSeparator>
              <BreadcrumbItem>
                <span className="flex size-4 flex-none items-center justify-center rounded-xs">
                  <ProjectIcon platform={project.platform} />
                </span>
                <BreadcrumbPage>{project.slug}</BreadcrumbPage>
              </BreadcrumbItem>
              <BreadcrumbItem>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={t("feed.copyIssueLinks")}
                  onClick={copyLink}
                >
                  <IconCopy aria-hidden="true" size="xs" />
                </Button>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
        }
        actions={<IssueAssistantActions />}
      />
      <header className="border-b bg-card">
        <div className="console-issue-detail-summary grid items-start gap-1.5 border-b px-4 py-2">
          <div className="flex h-8 min-w-0 items-center gap-1.5">
            <h1 className="text-base leading-tight font-medium wrap-anywhere text-foreground">
              {heading}
            </h1>
          </div>
          <div className="flex h-8 flex-nowrap items-center justify-end gap-4">
            {counts.map(([label, value, onClick]) => (
              <button
                key={label}
                type="button"
                className="group flex cursor-pointer items-baseline gap-1 border-0 bg-transparent p-0"
                onClick={onClick}
              >
                <span className="text-xs font-medium text-link group-hover:underline">{label}</span>
                <span className="text-base font-medium text-foreground">{value}</span>
              </button>
            ))}
          </div>
          <div className="col-span-full">
            {message !== undefined && (
              <div className="flex h-6 items-center gap-1.5 leading-tight text-foreground">
                <span
                  aria-hidden="true"
                  className="h-3.5 w-0.75 shrink-0 rounded-2xs bg-level-error"
                />
                <p className="min-w-0 truncate">{message}</p>
              </div>
            )}
            <div className="console-issue-detail-meta flex h-6 items-center gap-2 text-foreground">
              <span className="font-medium">{statusLabel}</span>
              {issue.status === "ignored" && (
                <span className="text-muted-foreground">
                  <IssueArchiveDetails issue={issue} />
                </span>
              )}
              {location !== undefined && <span>{location}</span>}
            </div>
          </div>
        </div>
        <IssueDetailActions
          issue={issue}
          projectSlug={project.slug}
          members={members}
          currentUserId={currentUserId}
          disabled={disabled}
          deletePending={deletePending}
          onStatusChange={onStatusChange}
          onPriorityChange={onPriorityChange}
          onAssigneeChange={onAssigneeChange}
          onDelete={onDelete}
          onCopyLink={copyLink}
          onCopyText={copy}
        />
      </header>
    </>
  )
}
