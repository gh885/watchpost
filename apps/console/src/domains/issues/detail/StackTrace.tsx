import { IconChevron } from "@sentry/icons/chevron"
import { IconSort } from "@sentry/icons/sort"
import { Link } from "@tanstack/react-router"
import type { StoredEvent } from "@watchpost/contract"
import { Option } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { diagnosticsFrom } from "#/domains/issues/detail/event-view.ts"
import { copyWithToast } from "#/shared/lib/clipboard.ts"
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

const exceptionLabel = (value: ExceptionValue, unknown: string): string => {
  const parts = [value.type, value.value].filter(
    (part): part is string => part !== undefined && part !== "",
  )
  return parts.length === 0 ? unknown : parts.join(": ")
}

const frameLocation = (frame: Frame): string => {
  const file = frame.filename ?? frame.abs_path
  if (file === undefined) return frame.lineno === undefined ? "" : String(frame.lineno)
  const line = frame.lineno === undefined ? "" : `:${frame.lineno}`
  const column = frame.lineno !== undefined && frame.colno !== undefined ? `:${frame.colno}` : ""
  return `${file}${line}${column}`
}

const arrangeFrames = (
  frames: readonly Frame[],
  display: FrameDisplay,
  order: FrameOrder,
): { readonly frames: readonly Frame[]; readonly hidden: number } => {
  const inApp = frames.filter((frame) => frame.in_app === true)
  const shown = display === "full" || inApp.length === 0 ? frames : inApp
  return {
    frames: order === "newest" ? shown.toReversed() : shown,
    hidden: frames.length - shown.length,
  }
}

const stackTraceText = (
  values: readonly ExceptionValue[],
  display: FrameDisplay,
  order: FrameOrder,
  unknown: string,
): string =>
  values
    .flatMap((value) => {
      const frames = arrangeFrames(value.stacktrace?.frames ?? [], display, order).frames
      return [
        exceptionLabel(value, unknown),
        ...frames.map(
          (frame) => `    at ${frame.function ?? "anonymous"} (${frameLocation(frame)})`,
        ),
      ]
    })
    .join("\n")

function StackTraceToolbar({
  display,
  order,
  onDisplayChange,
  onOrderChange,
  onCopyText,
  onCopyJson,
}: {
  readonly display: FrameDisplay
  readonly order: FrameOrder
  readonly onDisplayChange: (display: FrameDisplay) => void
  readonly onOrderChange: (order: FrameOrder) => void
  readonly onCopyText: () => void
  readonly onCopyJson: () => void
}) {
  const { t } = useTranslation("issues")
  return (
    <div className="flex flex-wrap items-center justify-end gap-2 pr-1 pb-1">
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
  const unknown = t("detail.event.unknown")
  const values = event.event.exception?.values ?? []
  const diagnostics = diagnosticsFrom(event.raw)
  const hasFrames = values.some((value) => (value.stacktrace?.frames.length ?? 0) > 0)
  const copy = (text: string) => {
    void copyWithToast(text, t("feed.copied"), t("feed.copyError"))
  }

  return (
    <div className="flex flex-col gap-2">
      {hasFrames && (
        <StackTraceToolbar
          display={display}
          order={order}
          onDisplayChange={setDisplay}
          onOrderChange={setOrder}
          onCopyText={() => {
            copy(stackTraceText(values, display, order, unknown))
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
            const frames = value.stacktrace?.frames ?? []
            const { frames: shown, hidden } = arrangeFrames(frames, display, order)
            return (
              <div
                key={`${value.type ?? ""}:${value.value ?? ""}:${value.mechanism?.type ?? ""}:${value.stacktrace?.frames.length ?? 0}`}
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
                  {value.mechanism?.handled !== undefined && (
                    <Badge variant={value.mechanism.handled ? "default" : "destructive"}>
                      {value.mechanism.handled
                        ? t("detail.event.handledTag")
                        : t("detail.event.unhandledTag")}
                    </Badge>
                  )}
                </div>
                {frames.length > 0 && (
                  <ol className="flex flex-col gap-0.5">
                    {shown.map((frame, frameIndex) => {
                      const pre = frame.pre_context ?? []
                      const first = (frame.lineno ?? pre.length + 1) - pre.length
                      return (
                        <li
                          key={`${frameIndex}-${frame.filename ?? frame.abs_path ?? ""}-${frame.lineno ?? ""}`}
                          className="flex flex-col gap-1 rounded-xs px-2 py-1 font-mono text-xs data-[in-app=true]:bg-surface"
                          data-in-app={frame.in_app === true}
                        >
                          <div className="flex items-baseline gap-2">
                            <span className="font-medium text-foreground">
                              {frame.function ?? "anonymous"}
                            </span>
                            <span className="text-muted-foreground">{frameLocation(frame)}</span>
                          </div>
                          {frame.context_line !== undefined && (
                            <table className="console-issue-detail-frame-source border-collapse overflow-x-auto text-xs whitespace-pre">
                              <tbody>
                                {[...pre, frame.context_line, ...(frame.post_context ?? [])].map(
                                  (line, lineIndex) => (
                                    <tr
                                      key={first + lineIndex}
                                      data-current={lineIndex === pre.length}
                                    >
                                      <td className="console-issue-detail-frame-source-number pr-2 pl-1.5 text-right text-muted-foreground select-none">
                                        {first + lineIndex}
                                      </td>
                                      <td className="p-0">{line}</td>
                                    </tr>
                                  ),
                                )}
                              </tbody>
                            </table>
                          )}
                        </li>
                      )
                    })}
                  </ol>
                )}
                {hidden > 0 && (
                  <p className="px-2 text-xs text-muted-foreground">
                    {t("detail.event.hiddenFrames", { count: hidden })}
                  </p>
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
