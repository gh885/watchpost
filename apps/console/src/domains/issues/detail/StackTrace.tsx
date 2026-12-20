import { IconChevron } from "@sentry/icons/chevron"
import { IconSort } from "@sentry/icons/sort"
import { Link } from "@tanstack/react-router"
import type { StoredEvent } from "@watchpost/contract"
import { Option } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { diagnosticsFrom } from "#/domains/issues/detail/event-view.ts"
import { copyWithToast } from "#/shared/lib/clipboard.ts"
import { useHighlightedCode } from "@/hooks/use-highlighted-code.ts"
import {
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  ToggleGroup,
  ToggleGroupItem,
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

const exceptionLabel = (value: ExceptionValue, unknown: string): string => {
  const parts = [value.type, value.value].filter(
    (part): part is string => part !== undefined && part !== "",
  )
  return parts.length === 0 ? unknown : parts.join(": ")
}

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
      return [
        exceptionLabel(value, unknown),
        ...ordered.map(
          (frame) => `    at ${frame.function ?? "anonymous"} (${frameLocation(frame)})`,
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
  )
  const keys = lineKeys(lines)
  const vars = Object.entries(frame.vars ?? {})
  return (
    <div className="flex flex-col gap-2 pb-1 pl-5">
      {frame.context_line !== undefined && (
        <table className="console-issue-detail-frame-source border-collapse overflow-x-auto text-xs whitespace-pre">
          <tbody>
            {highlighted.map((line, index) => (
              <tr key={keys[index] ?? ""} data-current={index === pre.length}>
                <td className="console-issue-detail-frame-source-number pr-2 pl-1.5 text-right text-muted-foreground select-none">
                  {first + index}
                </td>
                <td className="p-0">{line}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {vars.length > 0 && (
        <div className="flex flex-col gap-1 rounded-md border bg-surface px-3 py-2 text-xs">
          <span className="font-sans font-medium text-muted-foreground">
            {t("detail.event.locals")}
          </span>
          <div className="flex flex-col gap-0.5 font-mono">
            {vars.map(([name, entry]) => (
              <div key={name} className="flex gap-3">
                <span className="shrink-0 text-muted-foreground">{name}</span>
                <span className="min-w-0 break-all text-foreground">{formatValue(entry)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function FrameItem({
  frame,
  defaultExpanded,
}: {
  readonly frame: Frame
  readonly defaultExpanded: boolean
}) {
  const [expanded, setExpanded] = useState(defaultExpanded)
  const hasDetails = frame.context_line !== undefined || Object.keys(frame.vars ?? {}).length > 0
  const location = frameLocation(frame)
  const heading = (
    <>
      <span className="font-medium text-foreground">{frame.function ?? "anonymous"}</span>
      <span className="min-w-0 truncate text-muted-foreground">{location}</span>
    </>
  )
  return (
    <li className="rounded-xs data-[in-app=true]:bg-surface" data-in-app={frame.in_app === true}>
      {hasDetails ? (
        <button
          type="button"
          className="flex w-full cursor-pointer items-baseline gap-2 rounded-xs px-2 py-1 text-left font-mono text-xs hover:bg-hover"
          onClick={() => {
            setExpanded((open) => !open)
          }}
        >
          <IconChevron
            direction={expanded ? "down" : "right"}
            size="xs"
            aria-hidden="true"
            className="shrink-0 self-center text-muted-foreground"
          />
          {heading}
        </button>
      ) : (
        <div className="flex items-baseline gap-2 px-2 py-1 font-mono text-xs">
          <span className="size-3 shrink-0" aria-hidden="true" />
          {heading}
        </div>
      )}
      {expanded && hasDetails && <FrameDetails frame={frame} />}
    </li>
  )
}

function ExceptionStack({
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
    <ol className="flex flex-col gap-0.5">
      {blocks.map((block) => {
        if (block.kind === "frame") {
          return (
            <FrameItem
              key={block.id}
              frame={block.ref.frame}
              defaultExpanded={block.ref.frame === crashFrame}
            />
          )
        }
        const expanded = expandedGroups.has(block.id)
        const groupFrames = order === "newest" ? block.frames.toReversed() : block.frames
        return (
          <li key={block.id} className="flex flex-col gap-0.5">
            <button
              type="button"
              className="flex h-6 cursor-pointer items-center gap-1.5 rounded-xs px-2 text-left text-xs text-muted-foreground hover:bg-hover hover:text-foreground"
              onClick={() => {
                setExpandedGroups((current) => {
                  const next = new Set(current)
                  if (next.has(block.id)) next.delete(block.id)
                  else next.add(block.id)
                  return next
                })
              }}
            >
              <IconChevron direction={expanded ? "down" : "right"} size="xs" aria-hidden="true" />
              {expanded
                ? t("detail.event.hideHiddenFrames", { count: block.frames.length })
                : t("detail.event.showHiddenFrames", { count: block.frames.length })}
            </button>
            {expanded &&
              groupFrames.map((ref) => (
                <FrameItem key={ref.id} frame={ref.frame} defaultExpanded={false} />
              ))}
          </li>
        )
      })}
    </ol>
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
    <div className="console-issue-detail-stack-toolbar flex flex-wrap items-center justify-end gap-2 pr-1 pb-1">
      {hasMinified && (
        <ToggleGroup
          aria-label={t("detail.event.display")}
          value={[source]}
          onValueChange={([next]) => {
            if (next === "original" || next === "minified") onSourceChange(next)
          }}
        >
          <ToggleGroupItem value="original">{t("detail.event.original")}</ToggleGroupItem>
          <ToggleGroupItem value="minified">{t("detail.event.minified")}</ToggleGroupItem>
        </ToggleGroup>
      )}
      <ToggleGroup
        aria-label={t("detail.event.display")}
        value={[display]}
        onValueChange={([next]) => {
          if (next === "relevant" || next === "full") onDisplayChange(next)
        }}
      >
        <ToggleGroupItem value="relevant">{t("detail.event.mostRelevant")}</ToggleGroupItem>
        <ToggleGroupItem value="full">{t("detail.event.fullStackTrace")}</ToggleGroupItem>
      </ToggleGroup>
      <Button
        size="xs"
        variant="outline"
        onClick={() => {
          onOrderChange(order === "newest" ? "oldest" : "newest")
        }}
      >
        <IconSort size="xs" aria-hidden="true" rotated={order === "oldest"} />
        {order === "newest" ? t("detail.event.newestFirst") : t("detail.event.oldestFirst")}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button size="xs" variant="outline" aria-label={t("detail.event.copyAs")} />}
        >
          {t("detail.event.copyAs")}
          <IconChevron direction="down" size="xs" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={onCopyText}>{t("detail.event.copyAsText")}</DropdownMenuItem>
          <DropdownMenuItem onClick={onCopyJson}>{t("detail.event.json")}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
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

  return (
    <div className="flex flex-col gap-2">
      {hasFrames && (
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
      )}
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
      {values.length > 0 && (
        <div className="flex flex-col gap-4">
          {values.map((value, index) => {
            const frames = stackFrames(value, source)
            const mechanism = value.mechanism
            const mechanismEntries = Object.entries(mechanism?.data ?? {})
            const hasMechanism =
              mechanism?.type !== undefined ||
              mechanism?.description !== undefined ||
              mechanismEntries.length > 0
            return (
              <div
                key={exceptionKey(value)}
                className={
                  index === 0
                    ? "flex flex-col gap-1.5"
                    : "flex flex-col gap-1.5 border-t border-border-secondary pt-4"
                }
              >
                <div className="flex flex-wrap items-center gap-2 px-2 text-xs leading-5">
                  <span className="font-medium text-foreground">
                    {exceptionLabel(value, unknown)}
                  </span>
                  {mechanism?.handled !== undefined && (
                    <Badge variant={mechanism.handled ? "default" : "destructive"}>
                      {mechanism.handled
                        ? t("detail.event.handledTag")
                        : t("detail.event.unhandledTag")}
                    </Badge>
                  )}
                </div>
                {hasMechanism && (
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 px-2 text-xs text-muted-foreground">
                    <span>{t("detail.event.mechanism")}</span>
                    {mechanism?.type !== undefined && (
                      <span className="font-mono text-foreground">{mechanism.type}</span>
                    )}
                    {mechanism?.description !== undefined && <span>{mechanism.description}</span>}
                    {mechanismEntries.map(([key, entry]) => (
                      <span key={key} className="font-mono">
                        {key}={formatValue(entry)}
                      </span>
                    ))}
                  </div>
                )}
                {frames.length > 0 && (
                  <ExceptionStack frames={frames} display={display} order={order} />
                )}
              </div>
            )
          })}
        </div>
      )}
      {(!hasFrames || values.length === 0) && (
        <p className="px-2 text-xs text-muted-foreground">{t("detail.event.noFrames")}</p>
      )}
    </div>
  )
}
