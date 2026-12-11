import { IconChevron } from "@sentry/icons/chevron"
import { useTranslation } from "react-i18next"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  toast,
} from "@/index.ts"
import { eventMarkdown } from "#/domains/issues/detail/markdown.ts"
import type { Issue, StoredEvent } from "#/shared/api/client.ts"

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
            className="console-issue-detail-tab-button"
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
            const markdown = eventMarkdown({ issue, slug, event, locale: i18n.language, t })
            void (async () => {
              try {
                await navigator.clipboard.writeText(markdown)
                toast.add({ title: t("feed.copied"), type: "success" })
              } catch {
                toast.add({ title: t("feed.copyError"), type: "error" })
              }
            })()
          }}
        >
          {t("detail.copyAs.markdown")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
