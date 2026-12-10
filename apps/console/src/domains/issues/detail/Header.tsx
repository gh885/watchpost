import { IconCopy } from "@sentry/icons/copy"
import { IconChevron } from "@sentry/icons/chevron"
import { IconEllipsis } from "@sentry/icons/ellipsis"
import { IconMegaphone } from "@sentry/icons/megaphone"
import { IconSeer } from "@sentry/icons/seer"
import { Link } from "@tanstack/react-router"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
  Button,
  ButtonGroup,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  toast,
} from "@/index.ts"
import { AssigneeMenu } from "#/domains/issues/AssigneeMenu.tsx"
import { PriorityMenu } from "#/domains/issues/PriorityMenu.tsx"
import { ProjectIcon } from "#/domains/issues/ProjectIcon.tsx"
import { useIssueAssignee, useIssuePriority, useIssueStatus } from "#/domains/issues/queries.ts"
import type { OrganizationMember } from "#/domains/organizations/queries.ts"
import type { Issue } from "#/shared/api/client.ts"

export type IssueProject = {
  readonly projectId: string
  readonly slug: string
  readonly platform: Option.Option<string>
}

function splitTitle(title: string): { readonly heading: string; readonly message?: string } {
  const separator = title.indexOf(": ")
  if (separator === -1) return { heading: title }
  return { heading: title.slice(0, separator), message: title.slice(separator + 2) }
}

function Count({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <span className="flex items-baseline gap-1">
      <span className="text-xs font-medium text-link">{label}</span>
      <span className="text-base font-medium text-foreground">{value}</span>
    </span>
  )
}

export function IssueDetailHeader({
  issue,
  project,
  period,
  members,
  userId,
  canWrite,
}: {
  readonly issue: Issue
  readonly project: IssueProject
  readonly period: string
  readonly members: readonly OrganizationMember[]
  readonly userId: Option.Option<string>
  readonly canWrite: boolean
}) {
  const { t, i18n } = useTranslation("issues")
  const { t: tc } = useTranslation("common")
  const status = useIssueStatus(userId, project.projectId, issue.id)
  const priority = useIssuePriority(userId, project.projectId)
  const assignee = useIssueAssignee(userId, project.projectId)
  const busy = status.isPending || priority.isPending || assignee.isPending
  const disabled = !canWrite || busy
  const { heading, message } = splitTitle(issue.title)
  const location = Option.getOrUndefined(
    Option.flatMap(issue.location, (value) => Option.fromUndefinedOr(value.filename)),
  )
  const statusLabel =
    issue.status === "unresolved"
      ? t("feed.new")
      : issue.status === "resolved"
        ? tc("status.resolved")
        : tc("status.ignored")
  const format = (count: number) => new Intl.NumberFormat(i18n.language).format(count)
  const link = `${window.location.origin}/issues/${issue.id}?projectId=${encodeURIComponent(project.projectId)}`

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value)
      toast.add({ title: t("feed.copied"), type: "success" })
    } catch {
      toast.add({ title: t("feed.copyError"), type: "error" })
    }
  }

  return (
    <>
      <div className="console-issue-detail-breadcrumbs">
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
              <span className="console-issue-detail-project-icon">
                <ProjectIcon platform={Option.getOrUndefined(project.platform)} />
              </span>
              <BreadcrumbPage>{project.slug}</BreadcrumbPage>
            </BreadcrumbItem>
            <BreadcrumbItem>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={t("feed.copyIssueLinks")}
                onClick={() => {
                  void copy(link)
                }}
              >
                <IconCopy aria-hidden="true" size="xs" />
              </Button>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
        <div className="flex flex-none items-center gap-1.5">
          <Button
            variant="secondary"
            onClick={() => {
              toast.add({ title: t("feed.seerUnavailable") })
            }}
          >
            <IconSeer aria-hidden="true" className="size-3.5" />
            <span>{t("feed.askSeer")}</span>
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              toast.add({ title: t("feed.feedbackUnavailable") })
            }}
          >
            <IconMegaphone aria-hidden="true" className="size-3.5" />
            <span>{t("feed.feedback")}</span>
          </Button>
        </div>
      </div>
      <header className="console-issue-detail-header">
        <div className="console-issue-detail-summary">
          <div className="console-issue-detail-heading-row">
            <h1 className="console-issue-detail-heading">{heading}</h1>
          </div>
          <div className="console-issue-detail-counts">
            <Count
              label={t("detail.summary.events")}
              value={format(Option.getOrElse(issue.period_count, () => issue.count))}
            />
            <Count
              label={t("detail.summary.users", { period })}
              value={format(Option.getOrElse(issue.period_user_count, () => 0))}
            />
          </div>
          <div className="col-span-full">
            {message === undefined ? null : (
              <div className="console-issue-detail-message">
                <span aria-hidden="true" className="console-issue-detail-level-bar" />
                <p>{message}</p>
              </div>
            )}
            <div className="console-issue-detail-meta">
              <span className="font-medium">{statusLabel}</span>
              {location === undefined ? null : <span>{location}</span>}
            </div>
          </div>
        </div>
        <div className="console-issue-detail-actions">
          <div className="console-issue-detail-action-group">
            <ButtonGroup>
              <Button
                disabled={disabled}
                onClick={() => {
                  status.mutate(issue.status === "resolved" ? "unresolved" : "resolved")
                }}
              >
                {issue.status === "resolved"
                  ? t("detail.actions.reopen")
                  : t("detail.actions.resolve")}
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger
                  data-slot="button"
                  render={
                    <Button disabled={disabled} size="icon" aria-label={t("feed.resolveOptions")} />
                  }
                >
                  <IconChevron aria-hidden="true" direction="down" size="xs" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  <DropdownMenuItem
                    onClick={() => {
                      status.mutate("resolved")
                    }}
                  >
                    {t("feed.resolveNow")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => {
                      status.mutate("unresolved")
                    }}
                  >
                    {t("detail.actions.reopen")}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </ButtonGroup>
            <ButtonGroup>
              <Button
                variant="secondary"
                disabled={disabled || issue.status === "ignored"}
                onClick={() => {
                  status.mutate("ignored")
                }}
              >
                {t("detail.actions.archive")}
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger
                  data-slot="button"
                  render={
                    <Button
                      variant="secondary"
                      size="icon"
                      disabled={disabled}
                      aria-label={t("feed.archiveOptions")}
                    />
                  }
                >
                  <IconChevron aria-hidden="true" direction="down" size="xs" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  <DropdownMenuItem
                    onClick={() => {
                      status.mutate("ignored")
                    }}
                  >
                    {t("feed.forever")}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </ButtonGroup>
            <DropdownMenu>
              <DropdownMenuTrigger
                data-slot="button"
                render={
                  <Button variant="secondary" size="icon" aria-label={t("feed.moreActions")} />
                }
              >
                <IconEllipsis aria-hidden="true" size="xs" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuItem
                  onClick={() => {
                    void copy(link)
                  }}
                >
                  {t("feed.copyIssueLinks")}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => {
                    void copy(`${project.slug.toUpperCase()}-${issue.id.slice(0, 8)}`)
                  }}
                >
                  {t("feed.copyIssueIds")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <div className="console-issue-detail-action-group gap-4">
            <div className="console-issue-detail-field">
              <span className="console-issue-detail-field-label">{t("feed.priority")}</span>
              <PriorityMenu
                priority={issue.priority}
                size="default"
                disabled={disabled}
                onChange={(value) => {
                  priority.mutate({ issueIds: [issue.id], priority: value })
                }}
              />
            </div>
            <div className="console-issue-detail-field">
              <span className="console-issue-detail-field-label">{t("feed.assignee")}</span>
              <AssigneeMenu
                assigneeId={issue.assignee_id}
                size="default"
                members={members}
                currentUserId={Option.getOrUndefined(userId)}
                disabled={disabled}
                onAssign={(assigneeId) => {
                  assignee.mutate({ issueId: issue.id, assigneeId })
                }}
              />
            </div>
          </div>
        </div>
        {status.isError ? (
          <p role="alert" className="px-4 pb-2 text-xs text-destructive">
            {t("detail.updateError")}
          </p>
        ) : null}
      </header>
    </>
  )
}
