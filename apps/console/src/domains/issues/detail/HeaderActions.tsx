import { IconEllipsis } from "@sentry/icons/ellipsis"
import type { Issue, IssuePriority } from "@watchpost/contract"
import { Option } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import type { OrganizationMember } from "#/auth/organization.ts"
import { IssueArchiveMenu } from "#/domains/issues/controls/ArchiveMenu.tsx"
import { AssigneeMenu } from "#/domains/issues/controls/AssigneeMenu.tsx"
import { PriorityMenu } from "#/domains/issues/controls/PriorityMenu.tsx"
import { SplitActionButton } from "#/domains/issues/controls/SplitActionButton.tsx"
import { formatIssueShortId } from "#/domains/issues/format.ts"
import type { IssueStatusUpdate } from "#/domains/issues/queries.ts"
import { ConfirmDialog } from "@/components/confirm-dialog.tsx"
import { Button } from "@/components/ui/button.tsx"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu.tsx"

export function IssueDetailActions({
  issue,
  projectSlug,
  members,
  currentUserId,
  disabled,
  deletePending,
  onStatusChange,
  onPriorityChange,
  onAssigneeChange,
  onDelete,
  onCopyLink,
  onCopyText,
}: {
  readonly issue: Issue
  readonly projectSlug: string
  readonly members: readonly OrganizationMember[]
  readonly currentUserId: string | undefined
  readonly disabled: boolean
  readonly deletePending: boolean
  readonly onStatusChange: (input: IssueStatusUpdate["status"] | IssueStatusUpdate) => void
  readonly onPriorityChange: (priority: IssuePriority) => void
  readonly onAssigneeChange: (assigneeId: string | null) => void
  readonly onDelete: () => void
  readonly onCopyLink: () => void
  readonly onCopyText: (value: string) => void
}) {
  const { t } = useTranslation("issues")
  const [deleteOpen, setDeleteOpen] = useState(false)
  const setStatus = (input: IssueStatusUpdate["status"] | IssueStatusUpdate) => () => {
    onStatusChange(input)
  }

  return (
    <>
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
              render={<Button variant="secondary" size="icon" aria-label={t("feed.moreActions")} />}
            >
              <IconEllipsis aria-hidden="true" size="xs" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem onClick={onCopyLink}>{t("feed.copyIssueLinks")}</DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  onCopyText(formatIssueShortId(projectSlug, issue.id))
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
