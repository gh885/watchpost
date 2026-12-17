import { IconCopy } from "@sentry/icons/copy"
import { IconEllipsis } from "@sentry/icons/ellipsis"
import { Link, useNavigate } from "@tanstack/react-router"
import { Option } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { IssueArchiveDetails, IssueArchiveMenu } from "#/domains/issues/ArchiveMenu.tsx"
import { AssigneeMenu } from "#/domains/issues/AssigneeMenu.tsx"
import { IssueAssistantActions } from "#/domains/issues/IssueAssistantActions.tsx"
import { splitIssueTitle } from "#/domains/issues/IssuesTable.tsx"
import { PriorityMenu } from "#/domains/issues/PriorityMenu.tsx"
import { ProjectIcon } from "#/domains/issues/ProjectIcon.tsx"
import {
  useDeleteIssue,
  useIssueAssignee,
  useIssuePriority,
  useIssueStatus,
  type IssueStatusUpdate,
} from "#/domains/issues/queries.ts"
import { SplitActionButton } from "#/domains/issues/SplitActionButton.tsx"
import type { OrganizationMember } from "#/domains/organizations/queries.ts"
import { PageHeader } from "#/layout/PageHeader.tsx"
import type { Issue } from "#/shared/api/client.ts"
import { copyWithToast } from "#/shared/lib/clipboard.ts"
import { numberFormat } from "#/shared/lib/intl.ts"
import { ConfirmDialog } from "#/shared/ui/ConfirmDialog.tsx"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/index.ts"

export type IssueProject = {
  readonly projectId: string
  readonly slug: string
  readonly platform: Option.Option<string>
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
  const disabled =
    !canWrite || status.isPending || priority.isPending || assignee.isPending || remove.isPending
  const { heading, message } = splitIssueTitle(issue.title)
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
    copy(
      new URL(
        `/issues/${issue.id}?projectId=${encodeURIComponent(project.projectId)}`,
        window.location.origin,
      ).href,
    )
  }
  const setStatus = (input: IssueStatusUpdate["status"] | IssueStatusUpdate) => () => {
    status.mutate(input)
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
                  <ProjectIcon platform={Option.getOrUndefined(project.platform)} />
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
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2">
          <div className="flex flex-wrap items-center gap-1">
            {issue.status === "resolved" ? (
              <Button variant="default" disabled={disabled} onClick={setStatus("unresolved")}>
                {t("detail.actions.unresolve")}
              </Button>
            ) : issue.status === "ignored" ? (
              <Button variant="default" disabled={disabled} onClick={setStatus("unresolved")}>
                {t("detail.actions.unarchive")}
              </Button>
            ) : (
              <>
                <SplitActionButton
                  disabled={disabled}
                  label={t("detail.actions.resolve")}
                  onClick={setStatus("resolved")}
                  menuLabel={t("feed.resolveOptions")}
                  menuTitle={t("feed.resolvedIn")}
                  items={[
                    {
                      label: t("feed.resolveInNextRelease"),
                      detail: t("feed.resolveInNextReleaseDetail"),
                      onSelect: setStatus({ status: "resolved", resolvedInNextRelease: true }),
                    },
                  ]}
                />
                <IssueArchiveMenu
                  variant="secondary"
                  disabled={disabled}
                  onArchive={(options) => {
                    status.mutate({ status: "ignored", ...options })
                  }}
                />
              </>
            )}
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
                <DropdownMenuItem onClick={copyLink}>{t("feed.copyIssueLinks")}</DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => {
                    copy(`${project.slug.toUpperCase()}-${issue.id.slice(0, 8)}`)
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
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex h-8 items-center gap-1">
              <span className="shrink-0 text-muted-foreground">{t("feed.priority")}</span>
              <PriorityMenu
                priority={issue.priority}
                size="default"
                disabled={disabled}
                onChange={(value) => {
                  priority.mutate({ issueIds: [issue.id], priority: value })
                }}
              />
            </div>
            <div className="flex h-8 items-center gap-1">
              <span className="shrink-0 text-muted-foreground">{t("feed.assignee")}</span>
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
        {status.isError && (
          <p role="alert" className="px-4 pb-2 text-xs text-destructive">
            {t("detail.updateError")}
          </p>
        )}
      </header>
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={t("detail.delete.title")}
        description={t("detail.delete.description")}
        cancelLabel={t("detail.delete.cancel")}
        confirmLabel={t("detail.delete.confirm")}
        pending={remove.isPending}
        onConfirm={() => {
          remove.mutate(undefined, {
            onSuccess: () =>
              void navigate({ to: "/issues", search: { projectId: project.projectId } }),
          })
        }}
      />
    </>
  )
}
