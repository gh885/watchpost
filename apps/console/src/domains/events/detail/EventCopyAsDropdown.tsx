import { IconChevron } from "@sentry/icons/chevron"
import { IconCopy } from "@sentry/icons/copy"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button.tsx"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu.tsx"

export function EventCopyAsDropdown({
  children,
  menu = false,
  size = "sm",
}: {
  readonly children: ReactNode
  readonly menu?: boolean
  readonly size?: "sm" | "default"
}) {
  const { t } = useTranslation("issues")
  const iconClassName = size === "sm" ? "size-3" : "size-4"
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button size={size} variant="outline" aria-label={t("detail.event.copyAs")} />}
      >
        <span className="flex items-center gap-1.5">
          <IconCopy aria-hidden="true" className={iconClassName} />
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
