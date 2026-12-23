import { IconBarAntennaOne } from "@sentry/icons/barAntennaOne"
import { IconBarAntennaThree } from "@sentry/icons/barAntennaThree"
import { IconBarAntennaTwo } from "@sentry/icons/barAntennaTwo"
import { IconChevron } from "@sentry/icons/chevron"
import type { IssuePriority } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu.tsx"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip.tsx"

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
  const priorities = [
    { value: "high", label: t("feed.high"), icon: IconBarAntennaThree },
    { value: "medium", label: t("feed.mediumShort"), icon: IconBarAntennaTwo },
    { value: "low", label: t("feed.low"), icon: IconBarAntennaOne },
  ] as const
  const current = priorities.find((item) => item.value === priority) ?? priorities[1]
  const CurrentIcon = current.icon

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger
          data-slot={batch ? "issue-batch-priority" : "issue-priority"}
          data-size={size}
          render={
            <DropdownMenuTrigger
              disabled={disabled}
              render={
                <button
                  type="button"
                  aria-label={t("feed.modifyPriority")}
                  className={
                    batch
                      ? "inline-flex h-6 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-background px-1.5 text-caption font-medium text-foreground shadow-low hover:bg-hover"
                      : size === "default"
                        ? "relative z-1 inline-flex h-6 cursor-pointer items-center justify-center gap-1 rounded-full border-0 bg-neutral-muted px-1.5 text-foreground hover:bg-hover disabled:cursor-default disabled:opacity-50"
                        : "relative z-1 inline-flex h-6 cursor-pointer items-center justify-center gap-0.5 rounded-full border-0 bg-transparent px-1 text-muted-foreground hover:bg-hover hover:text-foreground disabled:cursor-default disabled:opacity-50"
                  }
                />
              }
            />
          }
        >
          {batch ? t("feed.setPriority") : <CurrentIcon aria-hidden="true" size="xs" />}
          <IconChevron aria-hidden="true" direction="down" size="xs" />
        </TooltipTrigger>
        <TooltipContent>{t("feed.priorityTooltip")}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent
        align="end"
        data-issue-menu="priority"
        sideOffset={4}
        className="min-w-56"
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t("feed.setPriority")}</DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuRadioGroup
          value={priority ?? ""}
          onValueChange={(value: unknown) => {
            if (value === "high" || value === "medium" || value === "low") onChange(value)
          }}
        >
          {priorities.map(({ value, label, icon: Icon }) => (
            <DropdownMenuRadioItem key={value} value={value}>
              <span
                data-slot="issue-priority-label"
                className="inline-flex h-6 items-center gap-1 rounded-md bg-neutral-muted px-1 text-xs text-muted-foreground"
              >
                <Icon aria-hidden="true" size="xs" />
                {label}
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
