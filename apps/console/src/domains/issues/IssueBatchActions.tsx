import { IconChevron } from "@sentry/icons/chevron"
import { IconCopy } from "@sentry/icons/copy"
import { IconEllipsis } from "@sentry/icons/ellipsis"
import { useTranslation } from "react-i18next"
import {
  Button,
  ButtonGroup,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  toast,
} from "@/index.ts"
import type { IssuePriority, IssueStatus } from "#/shared/api/client.ts"
import { PriorityMenu } from "./PriorityMenu.tsx"

export function IssueBatchActions({
  busy,
  selected,
  projectId,
  projectSlug,
  onStatus,
  onPriority,
  onClear,
  onMarkRead,
}: {
  readonly busy: boolean
  readonly selected: readonly string[]
  readonly projectId: string
  readonly projectSlug: string
  readonly onStatus: (status: IssueStatus) => void
  readonly onPriority: (priority: IssuePriority) => void
  readonly onClear: () => void
  readonly onMarkRead: () => void
}) {
  const { t } = useTranslation("issues")
  async function copy(links: boolean) {
    try {
      await navigator.clipboard.writeText(
        selected
          .map((id) =>
            links
              ? `${window.location.origin}/issues/${id}?projectId=${encodeURIComponent(JSON.stringify(projectId))}`
              : `${projectSlug.toUpperCase()}-${id.slice(0, 8)}`,
          )
          .join("\n"),
      )
      toast.add({ title: t("feed.copied"), type: "success" })
    } catch {
      toast.add({ title: t("feed.copyError"), type: "error" })
    }
  }
  return (
    <div
      data-slot="issue-batch-actions"
      aria-label={t("feed.selected", { count: selected.length })}
    >
      <ButtonGroup>
        <Button
          variant="outline"
          size="xs"
          disabled={busy}
          onClick={() => {
            onStatus("resolved")
          }}
        >
          {t("detail.actions.resolve")}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger
            data-slot="button"
            render={
              <Button
                variant="outline"
                size="icon-xs"
                disabled={busy}
                aria-label={t("feed.resolveOptions")}
              />
            }
          >
            <IconChevron aria-hidden="true" direction="down" size="xs" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem
              onClick={() => {
                onStatus("resolved")
              }}
            >
              {t("feed.resolveNow")}
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                onStatus("unresolved")
              }}
            >
              {t("detail.actions.reopen")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </ButtonGroup>
      <ButtonGroup>
        <Button
          variant="outline"
          size="xs"
          disabled={busy}
          onClick={() => {
            onStatus("ignored")
          }}
        >
          {t("detail.actions.archive")}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger
            data-slot="button"
            render={
              <Button
                variant="outline"
                size="icon-xs"
                disabled={busy}
                aria-label={t("feed.archiveOptions")}
              />
            }
          >
            <IconChevron aria-hidden="true" direction="down" size="xs" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem
              onClick={() => {
                onStatus("ignored")
              }}
            >
              {t("feed.forever")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </ButtonGroup>
      <Tooltip>
        <TooltipTrigger render={<span />}>
          <Button variant="outline" size="xs" disabled>
            {t("feed.merge")}
          </Button>
        </TooltipTrigger>
        <TooltipContent>{t("feed.mergeUnavailable")}</TooltipContent>
      </Tooltip>
      <PriorityMenu priority={undefined} batch disabled={busy} onChange={onPriority} />
      <ButtonGroup>
        <Button
          variant="outline"
          size="xs"
          onClick={() => {
            void copy(false)
          }}
        >
          <IconCopy aria-hidden="true" size="xs" />
          {t("feed.copyShortIds")}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger
            data-slot="button"
            render={<Button variant="outline" size="icon-xs" aria-label={t("feed.copyOptions")} />}
          >
            <IconChevron aria-hidden="true" direction="down" size="xs" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem
              onClick={() => {
                void copy(false)
              }}
            >
              {t("feed.copyIssueIds")}
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                void copy(true)
              }}
            >
              {t("feed.copyIssueLinks")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </ButtonGroup>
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
