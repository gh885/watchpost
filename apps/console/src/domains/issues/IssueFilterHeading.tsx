import { IconInfo } from "@sentry/icons/info"
import type { ReactNode } from "react"
import { Tooltip, TooltipContent, TooltipTrigger } from "@watchpost/ui"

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
    <div data-slot="issue-filter-heading">
      <span data-slot="issue-filter-title">{title}</span>
      {hint === undefined ? null : (
        <Tooltip>
          <TooltipTrigger
            data-slot="issue-filter-info"
            aria-label={hint}
            render={<span role="img" tabIndex={0} />}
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
