import { IconInfo } from "@sentry/icons/info"
import type { ReactNode } from "react"

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip.tsx"

export function IssueFilterHeading({
  title,
  hint,
  action,
}: {
  readonly title: string
  readonly hint?: string
  readonly action?: ReactNode
}) {
  return (
    <div
      data-slot="issue-filter-heading"
      className="flex h-7 items-center gap-1.5 px-2 text-foreground"
    >
      <span data-slot="issue-filter-title" className="text-xs leading-4 font-medium">
        {title}
      </span>
      {hint === undefined ? null : (
        <Tooltip>
          <TooltipTrigger
            data-slot="issue-filter-info"
            render={
              <button
                type="button"
                aria-label={hint}
                className="-m-1.5 inline-flex size-6 cursor-default items-center justify-center rounded-xs text-muted-foreground"
              />
            }
          >
            <IconInfo aria-hidden="true" size="xs" />
          </TooltipTrigger>
          <TooltipContent side="top">{hint}</TooltipContent>
        </Tooltip>
      )}
      {action}
    </div>
  )
}
