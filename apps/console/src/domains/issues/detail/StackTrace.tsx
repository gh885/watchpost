import { IconCheckmark } from "@sentry/icons/checkmark"
import { IconChevron } from "@sentry/icons/chevron"
import { IconCopy } from "@sentry/icons/copy"
import { IconSettings } from "@sentry/icons/settings"
import { Link } from "@tanstack/react-router"
import type { StoredEvent } from "@watchpost/contract"
import { Option } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { diagnosticsFrom } from "#/domains/issues/detail/event-view.ts"
import { EventSection } from "#/domains/issues/detail/EventSection.tsx"
import { copyWithToast } from "#/shared/lib/clipboard.ts"
import { useHighlightedCode } from "@/hooks/use-highlighted-code.ts"
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/index.ts"

type ExceptionValue = NonNullable<StoredEvent["event"]["exception"]>["values"][number]
type Frame = NonNullable<ExceptionValue["stacktrace"]>["frames"][number]
type FrameDisplay = "relevant" | "full"
type FrameOrder = "newest" | "oldest"
type FrameSource = "original" | "minified"

type FrameRef = {
  readonly frame: Frame
  readonly id: string
}

type StackBlock =
  | { readonly kind: "frame"; readonly ref: FrameRef; readonly id: string }
  | { readonly kind: "group"; readonly frames: readonly FrameRef[]; readonly id: string }

const LANGUAGE_BY_EXTENSION: Readonly<Record<string, string>> = {
  bash: "bash",
  cjs: "javascript",
  css: "css",
  html: "html",
  js: "javascript",
  json: "json",
  jsx: "jsx",
  md: "markdown",
  mjs: "javascript",
  py: "python",
  sh: "bash",
  sql: "sql",
  ts: "typescript",
  tsx: "tsx",
  yaml: "yaml",
  yml: "yaml",
}

const languageOf = (path: string | undefined): string => {
  if (path === undefined) return "text"
  const clean = path.split(/[?#]/u)[0] ?? path
  const match = /\.([a-z0-9]+)$/iu.exec(clean)
  return match === null ? "text" : (LANGUAGE_BY_EXTENSION[match[1]?.toLowerCase() ?? ""] ?? "text")
}

const formatValue = (value: unknown): string => {
  if (typeof value === "string") return value
  if (value === undefined) return ""
  if (value === null) return "null"
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") {
    return value.toString()
  }
  try {
    return JSON.stringify(value)
  } catch {
    return ""
  }
}

const lineKeys = (lines: readonly string[]): readonly string[] => {
  const occurrences = new Map<string, number>()
  return lines.map((line) => {
    const count = occurrences.get(line) ?? 0
    occurrences.set(line, count + 1)
    return `${line}:${count}`
  })
}

const exceptionType = (value: ExceptionValue, unknown: string): string => value.type ?? unknown

const exceptionKey = (value: ExceptionValue): string =>
  `${value.type ?? ""}:${value.value ?? ""}:${value.mechanism?.type ?? ""}:${value.mechanism?.exception_id ?? ""}:${value.stacktrace?.frames.length ?? 0}:${value.raw_stacktrace?.frames.length ?? 0}`

const frameLocation = (frame: Frame): string => {
  const file = frame.filename ?? frame.abs_path
  if (file === undefined) return frame.lineno === undefined ? "" : String(frame.lineno)
  const line = frame.lineno === undefined ? "" : `:${frame.lineno}`
  const column = frame.lineno !== undefined && frame.colno !== undefined ? `:${frame.colno}` : ""
  return `${file}${line}${column}`
}

const stackFrames = (value: ExceptionValue, source: FrameSource): readonly Frame[] =>
  source === "minified" && value.raw_stacktrace !== undefined
    ? value.raw_stacktrace.frames
    : (value.stacktrace?.frames ?? [])

const frameRefs = (frames: readonly Frame[]): readonly FrameRef[] => {
  const seen = new Map<string, number>()
  return frames.map((frame) => {
    const base = `${frame.filename ?? frame.abs_path ?? ""}:${frame.lineno ?? ""}:${frame.colno ?? ""}:${frame.function ?? ""}`
    const count = seen.get(base) ?? 0
    seen.set(base, count + 1)
    return { frame, id: `${base}#${count}` }
  })
}

const buildBlocks = (
  frames: readonly Frame[],
  display: FrameDisplay,
  order: FrameOrder,
): readonly StackBlock[] => {
  const refs = frameRefs(frames)
  const hasInApp = frames.some((frame) => frame.in_app === true)
  const visible = (frame: Frame, index: number): boolean =>
    display === "full" ||
    !hasInApp ||
    frame.in_app === true ||
    index === frames.length - 1 ||
    frames[index + 1]?.in_app === true
  const blocks: StackBlock[] = []
  let hidden: FrameRef[] = []
  const flush = () => {
    const [first] = hidden
    if (first === undefined) return
    blocks.push({ kind: "group", frames: hidden, id: `group-${first.id}` })
    hidden = []
  }
  frames.forEach((frame, index) => {
    const ref = refs.at(index)
    if (ref === undefined) return
    if (visible(frame, index)) {
      flush()
      blocks.push({ kind: "frame", ref, id: ref.id })
    } else {
      hidden.push(ref)
    }
  })
  flush()
  return order === "newest" ? blocks.toReversed() : blocks
}

const stackTraceText = (
  values: readonly ExceptionValue[],
  source: FrameSource,
  order: FrameOrder,
  unknown: string,
): string =>
  values
    .flatMap((value) => {
      const frames = stackFrames(value, source)
      const ordered = order === "newest" ? frames.toReversed() : frames
      const header = [value.type, value.value]
        .filter((part): part is string => part !== undefined && part !== "")
        .join(": ")
      return [
        header === "" ? unknown : header,
        ...ordered.map(
          (frame) => `    at ${frame.function ?? "<anonymous>"} (${frameLocation(frame)})`,
        ),
      ]
    })
    .join("\n")

function FrameDetails({ frame }: { readonly frame: Frame }) {
  const { t } = useTranslation("issues")
  const pre = frame.pre_context ?? []
  const lines =
    frame.context_line === undefined
      ? []
      : [...pre, frame.context_line, ...(frame.post_context ?? [])]
  const first = (frame.lineno ?? pre.length + 1) - pre.length
  const highlighted = useHighlightedCode(
    lines.join("\n"),
    languageOf(frame.filename ?? frame.abs_path),
    "sentry",
  )
  const keys = lineKeys(lines)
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
                  {formatValue(entry)}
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

function FramesPanel({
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

function Mechanism({ value }: { readonly value: ExceptionValue }) {
  const { t } = useTranslation("issues")
  const mechanism = value.mechanism
  if (mechanism === undefined) return null
  const data = Object.entries(mechanism.data ?? {}).filter(
    ([, entry]) =>
      entry !== null &&
      entry !== undefined &&
      entry !== false &&
      entry !== "" &&
      typeof entry !== "object",
  )
  const pills = [
    {
      id: "mechanism",
      name: t("detail.event.mechanism"),
      value: mechanism.type ?? t("detail.event.unknown"),
      tone: undefined,
    },
    ...(mechanism.handled === undefined
      ? []
      : [
          {
            id: "handled",
            name: t("detail.event.handled"),
            value: String(mechanism.handled),
            tone: mechanism.handled ? "positive" : "negative",
          },
        ]),
    ...(mechanism.source === undefined
      ? []
      : [
          {
            id: "source",
            name: t("detail.event.mechanismSource"),
            value: mechanism.source,
            tone: undefined,
          },
        ]),
    ...data.map(([key, entry]) => ({
      id: `data-${key}`,
      name: key,
      value: formatValue(entry),
      tone: undefined,
    })),
  ]
  return (
    <ul className="console-issue-detail-mechanism">
      {pills.map((pill) => (
        <li key={pill.id} className="console-issue-detail-pill">
          <span className="console-issue-detail-pill-name">{pill.name}</span>
          <span className="console-issue-detail-pill-value" data-tone={pill.tone}>
            {pill.value}
          </span>
        </li>
      ))}
    </ul>
  )
}

function ExceptionBody({
  value,
  frames,
  display,
  order,
  unknown,
  showType,
}: {
  readonly value: ExceptionValue
  readonly frames: readonly Frame[]
  readonly display: FrameDisplay
  readonly order: FrameOrder
  readonly unknown: string
  readonly showType: boolean
}) {
  const hasValue = value.value !== undefined && value.value !== ""
  return (
    <div className="console-issue-detail-exception-stack">
      {showType && (
        <h5 className="console-issue-detail-exception-type">{exceptionType(value, unknown)}</h5>
      )}
      {(hasValue || value.mechanism !== undefined) && (
        <div
          className="console-issue-detail-exception-description"
          data-chained={!showType || undefined}
        >
          {hasValue && <pre className="console-issue-detail-exception-value">{value.value}</pre>}
          <Mechanism value={value} />
        </div>
      )}
      {frames.length > 0 && <FramesPanel frames={frames} display={display} order={order} />}
    </div>
  )
}

function ChainedException({
  value,
  frames,
  display,
  order,
  unknown,
  defaultExpanded,
}: {
  readonly value: ExceptionValue
  readonly frames: readonly Frame[]
  readonly display: FrameDisplay
  readonly order: FrameOrder
  readonly unknown: string
  readonly defaultExpanded: boolean
}) {
  const [expanded, setExpanded] = useState(defaultExpanded)
  return (
    <section className="console-issue-detail-chained-exception">
      <button
        type="button"
        className="console-issue-detail-fold-heading"
        aria-expanded={expanded}
        onClick={() => {
          setExpanded((open) => !open)
        }}
      >
        <IconChevron direction={expanded ? "down" : "right"} aria-hidden="true" />
        <span>{exceptionType(value, unknown)}</span>
      </button>
      {expanded && (
        <div className="console-issue-detail-fold-content">
          <ExceptionBody
            value={value}
            frames={frames}
            display={display}
            order={order}
            unknown={unknown}
            showType={false}
          />
        </div>
      )}
    </section>
  )
}

function StackMenuOption({
  selected,
  onClick,
  children,
}: {
  readonly selected: boolean
  readonly onClick: () => void
  readonly children: string
}) {
  return (
    <DropdownMenuItem data-active={selected || undefined} onClick={onClick}>
      <span className="console-issue-detail-stack-menu-check">
        {selected && <IconCheckmark aria-hidden="true" />}
      </span>
      <span>{children}</span>
    </DropdownMenuItem>
  )
}

function StackTraceToolbar({
  display,
  order,
  source,
  hasMinified,
  onDisplayChange,
  onOrderChange,
  onSourceChange,
  onCopyText,
  onCopyJson,
}: {
  readonly display: FrameDisplay
  readonly order: FrameOrder
  readonly source: FrameSource
  readonly hasMinified: boolean
  readonly onDisplayChange: (display: FrameDisplay) => void
  readonly onOrderChange: (order: FrameOrder) => void
  readonly onSourceChange: (source: FrameSource) => void
  readonly onCopyText: () => void
  readonly onCopyJson: () => void
}) {
  const { t } = useTranslation("issues")
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button size="sm" variant="outline" aria-label={t("detail.event.display")} />}
        >
          <span className="flex items-center gap-1.5">
            <IconSettings aria-hidden="true" className="size-3" />
            {t("detail.event.display")}
            <IconChevron direction="down" aria-hidden="true" className="size-3" />
          </span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={6}>
          <div className="console-issue-detail-stack-menu">
            <div className="console-issue-detail-stack-menu-label">{t("detail.event.view")}</div>
            <StackMenuOption
              selected={display === "relevant"}
              onClick={() => {
                onDisplayChange("relevant")
              }}
            >
              {t("detail.event.mostRelevant")}
            </StackMenuOption>
            <StackMenuOption
              selected={display === "full"}
              onClick={() => {
                onDisplayChange("full")
              }}
            >
              {t("detail.event.fullStackTrace")}
            </StackMenuOption>
            <hr className="console-issue-detail-stack-menu-separator" />
            <div className="console-issue-detail-stack-menu-label">{t("detail.event.sort")}</div>
            <StackMenuOption
              selected={order === "newest"}
              onClick={() => {
                onOrderChange("newest")
              }}
            >
              {t("detail.event.newestFirst")}
            </StackMenuOption>
            <StackMenuOption
              selected={order === "oldest"}
              onClick={() => {
                onOrderChange("oldest")
              }}
            >
              {t("detail.event.oldestFirst")}
            </StackMenuOption>
            <hr className="console-issue-detail-stack-menu-separator" />
            <div className="console-issue-detail-stack-menu-label">{t("detail.event.display")}</div>
            <DropdownMenuItem
              data-active={source === "minified" || undefined}
              disabled={!hasMinified}
              onClick={() => {
                onSourceChange(source === "minified" ? "original" : "minified")
              }}
            >
              <span className="console-issue-detail-stack-menu-check">
                <span
                  className="console-issue-detail-stack-menu-box"
                  data-checked={source === "minified" || undefined}
                />
              </span>
              <span>{t("detail.event.minified")}</span>
            </DropdownMenuItem>
          </div>
        </DropdownMenuContent>
      </DropdownMenu>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button size="sm" variant="outline" aria-label={t("detail.event.copyAs")} />}
        >
          <span className="flex items-center gap-1.5">
            <IconCopy aria-hidden="true" className="size-3" />
            {t("detail.event.copyAs")}
            <IconChevron direction="down" aria-hidden="true" className="size-3" />
          </span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={6}>
          <DropdownMenuItem onClick={onCopyText}>{t("detail.event.copyAsText")}</DropdownMenuItem>
          <DropdownMenuItem onClick={onCopyJson}>{t("detail.event.json")}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  )
}

export function IssueStackTrace({
  event,
  projectId,
}: {
  readonly event: StoredEvent
  readonly projectId: string
}) {
  const { t } = useTranslation("issues")
  const [display, setDisplay] = useState<FrameDisplay>("relevant")
  const [order, setOrder] = useState<FrameOrder>("newest")
  const [source, setSource] = useState<FrameSource>("original")
  const unknown = t("detail.event.unknown")
  const values = event.event.exception?.values ?? []
  const diagnostics = diagnosticsFrom(event.raw)
  const hasFrames = values.some((value) => stackFrames(value, "original").length > 0)
  const hasMinified = values.some((value) => value.raw_stacktrace !== undefined)
  const copy = (text: string) => {
    void copyWithToast(text, t("feed.copied"), t("feed.copyError"))
  }
  const orderedValues = values.length > 1 ? values.toReversed() : values

  return (
    <EventSection
      id="stack-trace"
      title={t("detail.event.stackTrace")}
      actions={
        hasFrames ? (
          <StackTraceToolbar
            display={display}
            order={order}
            source={source}
            hasMinified={hasMinified}
            onDisplayChange={setDisplay}
            onOrderChange={setOrder}
            onSourceChange={setSource}
            onCopyText={() => {
              copy(stackTraceText(values, source, order, unknown))
            }}
            onCopyJson={() => {
              copy(JSON.stringify(event.event.exception ?? null, null, 2))
            }}
          />
        ) : undefined
      }
    >
      <div className="console-issue-detail-stack">
        {diagnostics.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-surface px-3 py-2">
            <ul className="flex flex-col gap-1 text-xs">
              {diagnostics.map((d) => (
                <li
                  key={`${d.code}-${Option.getOrElse(d.filename, () => "")}`}
                  className="flex flex-wrap gap-1.5"
                >
                  <span className="text-foreground">
                    {t(`detail.event.diagnostics.${d.code}`, {
                      defaultValue: t("detail.event.diagnostics.unknown", { code: d.code }),
                    })}
                  </span>
                  <span className="font-mono text-muted-foreground">
                    {Option.getOrElse(d.filename, () => "")}
                  </span>
                </li>
              ))}
            </ul>
            <Link
              to="/settings/projects/$projectId/source-maps"
              params={{ projectId }}
              className="shrink-0 text-xs underline underline-offset-2"
            >
              {t("detail.event.diagnosticsAction")}
            </Link>
          </div>
        )}
        {values.length > 1 && (
          <p className="console-issue-detail-stack-chain-note">
            {t("detail.event.chainedExceptions", { count: values.length })}
          </p>
        )}
        {values.length === 1 && values[0] !== undefined && (
          <ExceptionBody
            value={values[0]}
            frames={stackFrames(values[0], source)}
            display={display}
            order={order}
            unknown={unknown}
            showType
          />
        )}
        {values.length > 1 && (
          <div className="console-issue-detail-chained-exceptions">
            {orderedValues.map((value, index) => (
              <ChainedException
                key={exceptionKey(value)}
                value={value}
                frames={stackFrames(value, source)}
                display={display}
                order={order}
                unknown={unknown}
                defaultExpanded={index === 0}
              />
            ))}
          </div>
        )}
        {(!hasFrames || values.length === 0) && (
          <p className="console-issue-detail-stack-empty">{t("detail.event.noFrames")}</p>
        )}
      </div>
    </EventSection>
  )
}
