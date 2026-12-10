import { IconBarAntennaOne } from "@sentry/icons/barAntennaOne"
import { IconBarAntennaTwo } from "@sentry/icons/barAntennaTwo"
import { IconBarAntennaThree } from "@sentry/icons/barAntennaThree"
import { IconChevron } from "@sentry/icons/chevron"
import { useTranslation } from "react-i18next"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/index.ts"
import type { IssuePriority } from "#/shared/api/client.ts"

export function PriorityMenu({
  priority,
  disabled,
  onChange,
  batch = false,
  size = "sm",
}: {
  readonly priority: IssuePriority | undefined
  readonly batch?: boolean
  readonly disabled: boolean
  readonly onChange: (value: IssuePriority) => void
  readonly size?: "sm" | "default"
}) {
  const { t } = useTranslation("issues")
  const medium = { value: "medium" as const, label: t("feed.mediumShort"), Icon: IconBarAntennaTwo }
  const priorities = [
    { value: "high" as const, label: t("feed.high"), Icon: IconBarAntennaThree },
    medium,
    { value: "low" as const, label: t("feed.low"), Icon: IconBarAntennaOne },
  ]
  const current = priorities.find((option) => option.value === priority) ?? medium

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger
          data-slot={batch ? "issue-batch-priority" : "issue-priority"}
          data-size={size}
          render={
            <DropdownMenuTrigger
              disabled={disabled}
              render={<button type="button" aria-label={t("feed.modifyPriority")} />}
            />
          }
        >
          {batch ? t("feed.setPriority") : <current.Icon aria-hidden="true" size="xs" />}
          <IconChevron aria-hidden="true" direction="down" size="xs" />
        </TooltipTrigger>
        <TooltipContent>{t("feed.priorityTooltip")}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" data-issue-menu="priority" sideOffset={4}>
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t("feed.setPriority")}</DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuRadioGroup
          value={priority ?? ""}
          onValueChange={(value: unknown) => {
            if (value === "high" || value === "medium" || value === "low") onChange(value)
          }}
        >
          {priorities.map((option) => (
            <DropdownMenuRadioItem key={option.value} value={option.value}>
              <span data-slot="issue-priority-label">
                <option.Icon aria-hidden="true" size="xs" />
                {option.label}
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
