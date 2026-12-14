import { IconChevron } from "@sentry/icons/chevron"
import { IconCopy } from "@sentry/icons/copy"
import { IconEllipsis } from "@sentry/icons/ellipsis"
import { Link, useNavigate } from "@tanstack/react-router"
import { Option } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { AssigneeMenu } from "#/domains/issues/AssigneeMenu.tsx"
import { IssueAssistantActions } from "#/domains/issues/IssueAssistantActions.tsx"
import { PriorityMenu } from "#/domains/issues/PriorityMenu.tsx"
import { ProjectIcon } from "#/domains/issues/ProjectIcon.tsx"
import {
  useDeleteIssue,
  useIssueAssignee,
  useIssuePriority,
  useIssueStatus,
} from "#/domains/issues/queries.ts"
import type { OrganizationMember } from "#/domains/organizations/queries.ts"
import { PageHeader } from "#/layout/PageHeader.tsx"
import type { Issue } from "#/shared/api/client.ts"
import { numberFormat } from "#/shared/lib/intl.ts"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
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
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  toast,
} from "@/index.ts"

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

function Count({
  label,
  value,
  onClick,
}: {
  readonly label: string
  readonly value: string
  readonly onClick: () => void
}) {
  return (
    <button type="button" className="console-issue-detail-count" onClick={onClick}>
      <span className="console-issue-detail-count-label">{label}</span>
      <span className="console-issue-detail-count-value">{value}</span>
    </button>
  )
}

export function IssueDetailHeader({
  issue,
  project,
  period,
  members,
  userId,
  canWrite,
  onShowEvents,
  onShowUsers,
}: {
  readonly issue: Issue
  readonly project: IssueProject
  readonly period: string
  readonly members: readonly OrganizationMember[]
  readonly userId: Option.Option<string>
  readonly canWrite: boolean
  readonly onShowEvents: () => void
  readonly onShowUsers: () => void
}) {
  const { t, i18n } = useTranslation("issues")
  const { t: tc } = useTranslation("common")
  const navigate = useNavigate()
  const [deleteOpen, setDeleteOpen] = useState(false)
  const status = useIssueStatus(userId, project.projectId, issue.id)
  const remove = useDeleteIssue(userId, project.projectId, issue.id)
  const priority = useIssuePriority(userId, project.projectId)
  const assignee = useIssueAssignee(userId, project.projectId)
  const busy = status.isPending || priority.isPending || assignee.isPending || remove.isPending
  const disabled = !canWrite || busy
  const { heading, message } = splitTitle(issue.title)
  const location = Option.getOrUndefined(issue.location)?.filename
  const statusLabel =
    issue.status === "unresolved"
      ? t("feed.new")
      : issue.status === "resolved"
        ? tc("status.resolved")
        : tc("status.ignored")
  const formatter = numberFormat(i18n.language)
  const format = (count: number) => formatter.format(count)
  const link = `/issues/${issue.id}?projectId=${encodeURIComponent(project.projectId)}`

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(new URL(value, window.location.origin).href)
      toast.add({ title: t("feed.copied"), type: "success" })
    } catch {
      toast.add({ title: t("feed.copyError"), type: "error" })
    }
  }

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
                <span className="console-page-icon">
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
        }
        actions={<IssueAssistantActions />}
      />
      <header className="console-issue-detail-header">
        <div className="console-issue-detail-summary">
          <div className="console-issue-detail-heading-row">
            <h1 className="console-issue-detail-heading">{heading}</h1>
          </div>
          <div className="console-issue-detail-counts">
            <Count
              label={t("detail.summary.events")}
              value={format(Option.getOrElse(issue.period_count, () => issue.count))}
              onClick={() => {
                onShowEvents()
              }}
            />
            <Count
              label={t("detail.summary.users", { period })}
              value={format(Option.getOrElse(issue.period_user_count, () => 0))}
              onClick={() => {
                onShowUsers()
              }}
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
                      status.mutate({ status: "resolved", resolvedInNextRelease: true })
                    }}
                  >
                    {t("feed.resolveInNextRelease")}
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
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  disabled={disabled}
                  onClick={() => {
                    setDeleteOpen(true)
                  }}
                >
                  {t("detail.delete.action")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <div className="console-issue-detail-action-group console-issue-detail-fields">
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
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("detail.delete.title")}</AlertDialogTitle>
            <AlertDialogDescription>{t("detail.delete.description")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("detail.delete.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                remove.mutate(undefined, {
                  onSuccess: () => {
                    void navigate({ to: "/issues", search: { projectId: project.projectId } })
                  },
                })
              }}
            >
              {t("detail.delete.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
