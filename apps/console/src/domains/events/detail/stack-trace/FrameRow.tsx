import { IconChevron } from "@sentry/icons/chevron"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { formatUnknownValue } from "#/domains/events/detail/event-view.ts"
import { useHighlightedLines } from "#/domains/events/detail/HighlightedCode.tsx"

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
  const lines =
    frame.context_line === undefined
      ? []
      : [...pre, frame.context_line, ...(frame.post_context ?? [])]
  const first = (frame.lineno ?? pre.length + 1) - pre.length
  const { lines: highlighted, keys } = useHighlightedLines(
    lines.join("\n"),
    languageOf(frame.filename ?? frame.abs_path),
  )
  const vars = Object.entries(frame.vars ?? {})
  return (
    <div className="console-issue-detail-frame-content">
      {frame.context_line !== undefined && (
        <div className="console-issue-detail-frame-source">
          {highlighted.map((line, index) => (
            <div
              key={keys[index] ?? ""}
              className="console-issue-detail-frame-source-row"
              data-current={index === pre.length || undefined}
            >
              <div className="console-issue-detail-frame-source-number">{first + index}</div>
              <code className="console-issue-detail-frame-source-code">{line}</code>
            </div>
          ))}
        </div>
      )}
      {vars.length > 0 && (
        <div className="console-issue-detail-frame-locals">
          <div className="console-issue-detail-frame-locals-title">{t("detail.event.locals")}</div>
          <div className="console-issue-detail-frame-locals-list">
            {vars.map(([name, entry]) => (
              <div key={name} className="console-issue-detail-frame-locals-row">
                <span className="console-issue-detail-frame-locals-name">{name}</span>
                <span className="console-issue-detail-frame-locals-value">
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
  return (
    <div data-in-app={frame.in_app === true}>
      <button
        type="button"
        className="console-issue-detail-frame-header"
        aria-expanded={hasDetails ? expanded : undefined}
        data-expandable={hasDetails || undefined}
        onClick={() => {
          if (hasDetails) setExpanded((open) => !open)
        }}
      >
        <span className="console-issue-detail-frame-main">
          <span className="console-issue-detail-frame-path">{frameLocation(frame)}</span>
          {frame.function !== undefined && (
            <span className="console-issue-detail-frame-context">
              <span className="console-issue-detail-frame-in">{t("detail.event.frameIn")}</span>
              <span className="console-issue-detail-frame-function">{frame.function}</span>
            </span>
          )}
        </span>
        <span className="console-issue-detail-frame-trailing">
          {frame.in_app === true && (
            <span className="console-issue-detail-in-app">{t("detail.event.inApp")}</span>
          )}
          <span className="console-issue-detail-frame-chevron">
            <IconChevron direction={expanded ? "down" : "right"} aria-hidden="true" />
          </span>
        </span>
      </button>
      {expanded && hasDetails && <FrameDetails frame={frame} />}
    </div>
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
        return (
          <div key={block.id} className="console-issue-detail-frame-group">
            <button
              type="button"
              className="console-issue-detail-frame-header"
              aria-expanded={expanded}
              data-expandable="true"
              aria-label={
                expanded
                  ? t("detail.event.hideHiddenFrames", { count: block.frames.length })
                  : t("detail.event.showHiddenFrames", { count: block.frames.length })
              }
              onClick={() => {
                setExpandedGroups((current) => {
                  const next = new Set(current)
                  if (next.has(block.id)) next.delete(block.id)
                  else next.add(block.id)
                  return next
                })
              }}
            >
              <span className="console-issue-detail-frame-main">
                <span className="console-issue-detail-frame-path">
                  {expanded
                    ? t("detail.event.hideHiddenFrames", { count: block.frames.length })
                    : t("detail.event.showHiddenFrames", { count: block.frames.length })}
                </span>
              </span>
              <span className="console-issue-detail-frame-trailing">
                <span className="console-issue-detail-frame-chevron">
                  <IconChevron direction={expanded ? "down" : "right"} aria-hidden="true" />
                </span>
              </span>
            </button>
            {expanded &&
              groupFrames.map((ref) => (
                <FrameRow key={ref.id} frame={ref.frame} defaultExpanded={false} />
              ))}
          </div>
        )
      })}
    </div>
  )
}
