import { IconCopy } from "@sentry/icons/copy"
import { IconEllipsis } from "@sentry/icons/ellipsis"
import { Link } from "@tanstack/react-router"
import type { Issue, IssuePriority } from "@watchpost/contract"
import { Option } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { IssueArchiveDetails, IssueArchiveMenu } from "#/domains/issues/controls/ArchiveMenu.tsx"
import { AssigneeMenu } from "#/domains/issues/controls/AssigneeMenu.tsx"
import { IssueAssistantActions } from "#/domains/issues/controls/IssueAssistantActions.tsx"
import { PriorityMenu } from "#/domains/issues/controls/PriorityMenu.tsx"
import { SplitActionButton } from "#/domains/issues/controls/SplitActionButton.tsx"
import { formatIssueShortId, issueUrl, splitIssueTitle } from "#/domains/issues/format.ts"
import type { IssueStatusUpdate } from "#/domains/issues/queries.ts"
import type { OrganizationMember } from "#/domains/organizations/queries.ts"
import { ProjectIcon } from "#/domains/projects/ProjectIcon.tsx"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { copyWithToast } from "#/shared/lib/clipboard.ts"
import { numberFormat } from "#/shared/lib/format.ts"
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
  const [deleteOpen, setDeleteOpen] = useState(false)
  const disabled = !canWrite || busy || deletePending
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
    copy(issueUrl(window.location.origin, project.projectId, issue.id))
  }
  const setStatus = (input: IssueStatusUpdate["status"] | IssueStatusUpdate) => () => {
    onStatusChange(input)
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
                    onStatusChange({ status: "ignored", ...options })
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
                    copy(formatIssueShortId(project.slug, issue.id))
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
                onChange={onPriorityChange}
              />
            </div>
            <div className="flex h-8 items-center gap-1">
              <span className="shrink-0 text-muted-foreground">{t("feed.assignee")}</span>
              <AssigneeMenu
                assigneeId={Option.getOrUndefined(issue.assignee_id)}
                size="default"
                members={members}
                currentUserId={currentUserId}
                disabled={disabled}
                onAssign={onAssigneeChange}
              />
            </div>
          </div>
        </div>
      </header>
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={t("detail.delete.title")}
        description={t("detail.delete.description")}
        cancelLabel={t("detail.delete.cancel")}
        confirmLabel={t("detail.delete.confirm")}
        pending={deletePending}
        onConfirm={onDelete}
      />
    </>
  )
}
