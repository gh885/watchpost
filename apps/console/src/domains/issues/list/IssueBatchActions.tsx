import { IconCopy } from "@sentry/icons/copy"
import { IconEllipsis } from "@sentry/icons/ellipsis"
import type { IssueId, IssuePriority, ProjectId } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { IssueArchiveMenu } from "#/domains/issues/controls/ArchiveMenu.tsx"
import { PriorityMenu } from "#/domains/issues/controls/PriorityMenu.tsx"
import { SplitActionButton } from "#/domains/issues/controls/SplitActionButton.tsx"
import { formatIssueShortId, issueUrl } from "#/domains/issues/format.ts"
import type { IssueStatusUpdate } from "#/domains/issues/queries.ts"
import { copyWithToast } from "#/shared/clipboard.ts"
import { Button } from "@/components/ui/button.tsx"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu.tsx"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip.tsx"

export function IssueBatchActions({
  busy,
  canMerge,
  selected,
  projectId,
  projectSlug,
  onStatus,
  onPriority,
  onMerge,
  onClear,
  onMarkRead,
}: {
  readonly busy: boolean
  readonly canMerge: boolean
  readonly selected: readonly IssueId[]
  readonly projectId: ProjectId
  readonly projectSlug: string
  readonly onStatus: (status: IssueStatusUpdate) => void
  readonly onPriority: (priority: IssuePriority) => void
  readonly onMerge: () => void
  readonly onClear: () => void
  readonly onMarkRead: () => void
}) {
  const { t } = useTranslation("issues")
  const setStatus = (status: IssueStatusUpdate["status"]) => () => {
    onStatus({ status })
  }
  const copy = (links: boolean) => () =>
    void copyWithToast(
      selected
        .map((id) =>
          links
            ? issueUrl(window.location.origin, projectId, id)
            : formatIssueShortId(projectSlug, id),
        )
        .join("\n"),
      t("feed.copied"),
      t("feed.copyError"),
    )

  return (
    <div
      data-slot="issue-batch-actions"
      className="flex h-10 items-center gap-2 overflow-x-auto"
      aria-label={t("feed.selected", { count: selected.length })}
    >
      <SplitActionButton
        variant="outline"
        size="xs"
        disabled={busy}
        label={t("detail.actions.resolve")}
        onClick={setStatus("resolved")}
        menuLabel={t("feed.resolveOptions")}
        items={[
          { label: t("feed.resolveNow"), onSelect: setStatus("resolved") },
          { label: t("detail.actions.unresolve"), onSelect: setStatus("unresolved") },
        ]}
      />
      <IssueArchiveMenu
        variant="outline"
        size="xs"
        disabled={busy}
        onArchive={(options) => {
          onStatus({ status: "ignored", ...options })
        }}
      />
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="outline"
              size="xs"
              disabled={busy || !canMerge || selected.length < 2}
              onClick={onMerge}
            />
          }
        >
          {t("feed.merge")}
        </TooltipTrigger>
        <TooltipContent>{t("feed.mergeHint")}</TooltipContent>
      </Tooltip>
      <PriorityMenu priority={undefined} batch disabled={busy} onChange={onPriority} />
      <SplitActionButton
        variant="outline"
        size="xs"
        label={
          <>
            <IconCopy aria-hidden="true" size="xs" />
            {t("feed.copyShortIds")}
          </>
        }
        onClick={copy(false)}
        menuLabel={t("feed.copyOptions")}
        items={[
          { label: t("feed.copyIssueIds"), onSelect: copy(false) },
          { label: t("feed.copyIssueLinks"), onSelect: copy(true) },
        ]}
      />
      <DropdownMenu>
        <DropdownMenuTrigger
          data-slot="button"
          render={<Button variant="outline" size="icon-xs" aria-label={t("feed.moreActions")} />}
        >
          <IconEllipsis aria-hidden="true" size="xs" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuItem onClick={onMarkRead}>{t("feed.markRead")}</DropdownMenuItem>
          <DropdownMenuItem onClick={onClear}>{t("feed.clearSelection")}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
