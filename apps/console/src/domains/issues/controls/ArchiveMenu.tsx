import type { Issue } from "@watchpost/contract"
import { Option } from "effect"
import { useState, type ComponentProps } from "react"
import { useTranslation } from "react-i18next"

import type { IssueArchiveOptions } from "#/domains/issues/queries.ts"
import { formatTime } from "#/shared/format.ts"
import { compact } from "#/shared/object.ts"
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu.tsx"

import {
  archiveDurationLabel,
  archiveWindowLabel,
  IGNORE_COUNTS,
  IGNORE_DURATIONS,
  IGNORE_WINDOWS,
} from "./archive-labels.ts"
import { IgnoreCountDialog, IgnoreDurationDialog } from "./ArchiveDialogs.tsx"
import { SplitActionButton } from "./SplitActionButton.tsx"

type DialogState = "none" | "duration" | "count" | "userCount"

function DurationSubmenu({
  onArchive,
  onCustom,
}: {
  readonly onArchive: (options: IssueArchiveOptions) => void
  readonly onCustom: () => void
}) {
  const { t } = useTranslation("issues")
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>{t("feed.archive.for")}</DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        {IGNORE_DURATIONS.map((minutes) => (
          <DropdownMenuItem
            key={minutes}
            onClick={() => {
              onArchive({ ignoreDuration: minutes })
            }}
          >
            {archiveDurationLabel(t, minutes)}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onCustom}>{t("feed.archive.custom")}</DropdownMenuItem>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}

function CountSubmenu({
  kind,
  onArchive,
  onCustom,
}: {
  readonly kind: ComponentProps<typeof IgnoreCountDialog>["kind"]
  readonly onArchive: (options: IssueArchiveOptions) => void
  readonly onCustom: () => void
}) {
  const { t } = useTranslation("issues")
  const countLabel = (count: number) =>
    kind === "count"
      ? count === 1
        ? t("feed.archive.oneTime")
        : t("feed.archive.times", { count })
      : count === 1
        ? t("feed.archive.oneUser")
        : t("feed.archive.users", { count })
  const apply = (count: number, window?: number) => {
    onArchive(
      kind === "count"
        ? compact({ ignoreCount: count, ignoreWindow: window })
        : compact({ ignoreUserCount: count, ignoreUserWindow: window }),
    )
  }
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        {kind === "count" ? t("feed.archive.untilOccurs") : t("feed.archive.untilAffects")}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        {IGNORE_COUNTS.map((count) => (
          <DropdownMenuSub key={count}>
            <DropdownMenuSubTrigger>{countLabel(count)}</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuItem
                onClick={() => {
                  apply(count)
                }}
              >
                {t("feed.archive.fromNow")}
              </DropdownMenuItem>
              {IGNORE_WINDOWS.map((minutes) => (
                <DropdownMenuItem
                  key={minutes}
                  onClick={() => {
                    apply(count, minutes)
                  }}
                >
                  {archiveWindowLabel(t, minutes)}
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onCustom}>{t("feed.archive.custom")}</DropdownMenuItem>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}

export function IssueArchiveMenu({
  variant = "secondary",
  size = "default",
  disabled,
  onArchive,
}: {
  readonly variant?: ComponentProps<typeof SplitActionButton>["variant"]
  readonly size?: ComponentProps<typeof SplitActionButton>["size"]
  readonly disabled?: boolean
  readonly onArchive: (options: IssueArchiveOptions) => void
}) {
  const { t } = useTranslation("issues")
  const [dialog, setDialog] = useState<DialogState>("none")
  const closeDialog = () => {
    setDialog("none")
  }
  const select = (options: IssueArchiveOptions) => {
    onArchive(options)
  }
  return (
    <>
      <SplitActionButton
        variant={variant}
        size={size}
        disabled={disabled}
        label={t("detail.actions.archive")}
        onClick={() => {
          select({})
        }}
        menuLabel={t("feed.archiveOptions")}
        menuTitle={t("detail.actions.archive")}
        menuContent={
          <>
            <DropdownMenuItem
              onClick={() => {
                select({})
              }}
            >
              {t("feed.forever")}
            </DropdownMenuItem>
            <DurationSubmenu
              onArchive={select}
              onCustom={() => {
                setDialog("duration")
              }}
            />
            <CountSubmenu
              kind="count"
              onArchive={select}
              onCustom={() => {
                setDialog("count")
              }}
            />
            <CountSubmenu
              kind="userCount"
              onArchive={select}
              onCustom={() => {
                setDialog("userCount")
              }}
            />
          </>
        }
      />
      {dialog === "duration" && <IgnoreDurationDialog onClose={closeDialog} onSelected={select} />}
      {(dialog === "count" || dialog === "userCount") && (
        <IgnoreCountDialog kind={dialog} onClose={closeDialog} onSelected={select} />
      )}
    </>
  )
}

export function IssueArchiveDetails({ issue }: { readonly issue: Issue }) {
  const { t, i18n } = useTranslation("issues")
  const until = Option.getOrUndefined(issue.ignore_until)
  const count = Option.getOrUndefined(issue.ignore_count)
  const window = Option.getOrUndefined(issue.ignore_window)
  const userCount = Option.getOrUndefined(issue.ignore_user_count)
  const userWindow = Option.getOrUndefined(issue.ignore_user_window)
  if (until !== undefined) {
    const date = formatTime(until, i18n.language)
    return <span>{t("detail.archive.untilDate", { date })}</span>
  }
  if (count !== undefined) {
    return (
      <span>
        {window === undefined
          ? t("detail.archive.untilOccurrences", { count })
          : t("detail.archive.untilOccurrencesWindow", {
              count,
              window: archiveDurationLabel(t, window),
            })}
      </span>
    )
  }
  if (userCount !== undefined) {
    return (
      <span>
        {userWindow === undefined
          ? t("detail.archive.untilUsers", { count: userCount })
          : t("detail.archive.untilUsersWindow", {
              count: userCount,
              window: archiveDurationLabel(t, userWindow),
            })}
      </span>
    )
  }
  return <span>{t("detail.archive.forever")}</span>
}
