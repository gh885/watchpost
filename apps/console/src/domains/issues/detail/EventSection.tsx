import { IconChevron } from "@sentry/icons/chevron"
import type { ReactNode } from "react"

import { Separator } from "@/index.ts"

export function EventSection({
  id,
  title,
  actions,
  empty,
  deferred = false,
  children,
}: {
  readonly id: string
  readonly title: string
  readonly actions?: ReactNode
  readonly empty?: string | undefined
  readonly deferred?: boolean
  readonly children?: ReactNode
}) {
  return (
    <>
      <Separator className="console-issue-detail-event-rule" />
      <section id={id} className="scroll-mt-34" data-deferred={deferred || undefined}>
        <div className="flex items-center justify-between gap-2 pr-1">
          <h3 className="flex items-center gap-2 py-2 pr-4 pl-1 text-base leading-5 font-medium text-foreground">
            <IconChevron direction="down" aria-hidden="true" className="size-3.5" />
            {title}
          </h3>
          {actions !== undefined && <div className="flex items-center gap-1.5">{actions}</div>}
        </div>
        <div className="py-2 pr-2 pl-6.5">
          {empty === undefined ? (
            children
          ) : (
            <p className="text-xs text-muted-foreground">{empty}</p>
          )}
        </div>
      </section>
    </>
  )
}
