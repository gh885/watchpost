import { IconChevron } from "@sentry/icons/chevron"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { formatUnknownValue } from "#/domains/events/detail/raw-fields.ts"
import { Badge } from "@/components/ui/badge.tsx"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible.tsx"
import { useHighlightedCode } from "@/hooks/use-highlighted-code.ts"

import {
  buildBlocks,
  frameLocation,
  languageOf,
  type Frame,
  type FrameDisplay,
  type FrameOrder,
} from "./frames.ts"

function FrameDetails({ frame }: { readonly frame: Frame }) {
  const { t } = useTranslation("issues")
  const pre = frame.pre_context ?? []
  const post = frame.post_context ?? []
  const lines = frame.context_line === undefined ? [] : [...pre, frame.context_line, ...post]
  const first = (frame.lineno ?? pre.length + 1) - pre.length
  const highlighted = useHighlightedCode(
    lines.join("\n"),
    languageOf(frame.filename ?? frame.abs_path),
    "sentry",
  )
  const vars = Object.entries(frame.vars ?? {})
  return (
    <div className="overflow-x-hidden overflow-y-auto bg-card">
      {frame.context_line !== undefined && (
        <div className="console-issue-detail-frame-source">
          {highlighted.map((line, index) => (
            <div
              key={line.key}
              className="console-issue-detail-frame-source-row"
              data-current={index === pre.length || undefined}
            >
              <div className="console-issue-detail-frame-source-number">{first + index}</div>
              <code className="block px-2 font-mono whitespace-pre text-foreground">
                {line.content}
              </code>
            </div>
          ))}
        </div>
      )}
      {vars.length > 0 && (
        <div className="flex flex-col gap-1 border-t border-border p-2 font-mono text-xs leading-4.5">
          <div className="font-sans text-xs leading-4 font-medium text-muted-foreground">
            {t("detail.event.locals")}
          </div>
          <div className="flex flex-col gap-0.5">
            {vars.map(([name, entry]) => (
              <div key={name} className="flex gap-3">
                <span className="shrink-0 text-muted-foreground">{name}</span>
                <span className="min-w-0 break-all text-foreground">
                  {formatUnknownValue(entry)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function FrameRow({
  frame,
  defaultExpanded,
}: {
  readonly frame: Frame
  readonly defaultExpanded: boolean
}) {
  const { t } = useTranslation("issues")
  const [expanded, setExpanded] = useState(defaultExpanded)
  const hasDetails = frame.context_line !== undefined || Object.keys(frame.vars ?? {}).length > 0
  const headerBody = (
    <>
      <span className="flex min-w-0 items-baseline gap-x-1.5 gap-y-0.5 overflow-hidden">
        <span className="truncate text-xs leading-4.5 text-foreground">{frameLocation(frame)}</span>
        {frame.function !== undefined && (
          <span className="flex min-w-0 items-baseline gap-1.5 overflow-hidden">
            <span className="shrink-0 font-mono text-micro leading-4 text-muted-foreground">
              {t("detail.event.frameIn")}
            </span>
            <span className="truncate text-xs leading-4.5 text-foreground">{frame.function}</span>
          </span>
        )}
      </span>
      <span className="flex h-7 items-center gap-0.5">
        {frame.in_app === true && <Badge variant="secondary">{t("detail.event.inApp")}</Badge>}
        <span className="flex size-6 items-center justify-center rounded-sm text-foreground">
          <IconChevron
            direction={expanded ? "down" : "right"}
            aria-hidden="true"
            className="size-3"
          />
        </span>
      </span>
    </>
  )
  if (!hasDetails) {
    return (
      <div data-in-app={frame.in_app === true}>
        <div className="console-issue-detail-frame-header">{headerBody}</div>
      </div>
    )
  }
  return (
    <Collapsible open={expanded} onOpenChange={setExpanded} data-in-app={frame.in_app === true}>
      <CollapsibleTrigger
        render={
          <button
            type="button"
            className="console-issue-detail-frame-header"
            data-expandable="true"
            data-frame-header="true"
            aria-label={frameLocation(frame)}
          />
        }
      >
        {headerBody}
      </CollapsibleTrigger>
      <CollapsibleContent>
        <FrameDetails frame={frame} />
      </CollapsibleContent>
    </Collapsible>
  )
}

export function FramesPanel({
  frames,
  display,
  order,
}: {
  readonly frames: readonly Frame[]
  readonly display: FrameDisplay
  readonly order: FrameOrder
}) {
  const { t } = useTranslation("issues")
  const [expandedGroups, setExpandedGroups] = useState<ReadonlySet<string>>(() => new Set())
  const blocks = buildBlocks(frames, display, order)
  const crashFrame = frames.at(-1)
  return (
    <div className="console-issue-detail-frames">
      {blocks.map((block) => {
        if (block.kind === "frame") {
          return (
            <FrameRow
              key={block.id}
              frame={block.ref.frame}
              defaultExpanded={block.ref.frame === crashFrame}
            />
          )
        }
        const expanded = expandedGroups.has(block.id)
        const groupFrames = order === "newest" ? block.frames.toReversed() : block.frames
        const label = expanded
          ? t("detail.event.hideHiddenFrames", { count: block.frames.length })
          : t("detail.event.showHiddenFrames", { count: block.frames.length })
        return (
          <div key={block.id} className="flex flex-col">
            <Collapsible
              open={expanded}
              onOpenChange={(nextOpen) => {
                setExpandedGroups((current) => {
                  const next = new Set(current)
                  if (nextOpen) next.add(block.id)
                  else next.delete(block.id)
                  return next
                })
              }}
            >
              <CollapsibleTrigger
                render={
                  <button
                    type="button"
                    className="console-issue-detail-frame-header"
                    data-expandable="true"
                    aria-label={label}
                  />
                }
              >
                <span className="flex min-w-0 items-baseline gap-x-1.5 gap-y-0.5 overflow-hidden">
                  <span className="truncate text-xs leading-4.5 text-foreground">{label}</span>
                </span>
                <span className="flex h-7 items-center gap-0.5">
                  <span className="flex size-6 items-center justify-center rounded-sm text-foreground">
                    <IconChevron
                      direction={expanded ? "down" : "right"}
                      aria-hidden="true"
                      className="size-3"
                    />
                  </span>
                </span>
              </CollapsibleTrigger>
              <CollapsibleContent>
                {groupFrames.map((ref) => (
                  <FrameRow key={ref.id} frame={ref.frame} defaultExpanded={false} />
                ))}
              </CollapsibleContent>
            </Collapsible>
          </div>
        )
      })}
    </div>
  )
}
