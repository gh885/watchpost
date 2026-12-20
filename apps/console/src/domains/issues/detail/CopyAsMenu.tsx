import { IconChevron } from "@sentry/icons/chevron"
import { IconCopy } from "@sentry/icons/copy"
import type { Issue, StoredEvent } from "@watchpost/contract"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { eventMarkdown } from "#/domains/issues/detail/markdown.ts"
import { copyWithToast } from "#/shared/lib/clipboard.ts"
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/index.ts"

export function IssueCopyAsMenu({
  issue,
  slug,
  event,
}: {
  readonly issue: Issue
  readonly slug: string
  readonly event: StoredEvent
}) {
  const { t, i18n } = useTranslation("issues")
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            className="flex h-7 cursor-pointer items-center gap-1 rounded-sm border-0 bg-embossed-neutral px-2 py-1.5 text-caption leading-4 font-medium whitespace-nowrap text-embossed-neutral-content shadow-embossed"
            aria-label={t("detail.tabs.copyAs")}
          />
        }
      >
        {t("detail.tabs.copyAs")}
        <IconChevron direction="down" aria-hidden="true" size="xs" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          onClick={() => {
            void copyWithToast(
              eventMarkdown({ issue, slug, event, locale: i18n.language, t }),
              t("feed.copied"),
              t("feed.copyError"),
            )
          }}
        >
          {t("detail.copyAs.markdown")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function EventCopyAsDropdown({
  children,
  menu = false,
}: {
  readonly children: ReactNode
  readonly menu?: boolean
}) {
  const { t } = useTranslation("issues")
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button size="sm" variant="outline" aria-label={t("detail.event.copyAs")} />}
      >
        <span className="flex items-center gap-1.5">
          <IconCopy aria-hidden="true" className="size-3" />
          {t("detail.event.copyAs")}
          <IconChevron direction="down" aria-hidden="true" className="size-3" />
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={6}>
        {menu ? <div className="console-issue-detail-stack-menu">{children}</div> : children}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
