import { IconCheckmark } from "@sentry/icons/checkmark"
import { IconChevron } from "@sentry/icons/chevron"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@watchpost/ui"

export function AssigneeMenu() {
  const { t } = useTranslation("issues")
  const [assigned, setAssigned] = useState(false)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            className="inline-flex w-10 h-6 items-center justify-center gap-0.75 border rounded-full text-muted-foreground cursor-pointer"
            aria-label={t("feed.assign")}
          />
        }
      >
        <span
          className="flex size-4 items-center justify-center rounded-full bg-surface data-[assigned=true]:text-accent-foreground"
          data-assigned={assigned}
        >
          {assigned && <IconCheckmark aria-hidden="true" className="size-2.5" />}
        </span>
        <IconChevron aria-hidden="true" direction="down" className="size-2.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => setAssigned(!assigned)}>
          {assigned ? t("feed.unassign") : t("feed.assignMe")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
