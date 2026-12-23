import { IconChevron } from "@sentry/icons/chevron"
import { IconSettings } from "@sentry/icons/settings"
import { Link } from "@tanstack/react-router"
import type { ProjectId, StoredEvent } from "@watchpost/contract"
import { cn } from "cn"
import { Option } from "effect"
import type { TFunction } from "i18next"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { diagnosticsFrom } from "#/domains/events/detail/event-view.ts"
import { EventCopyAsDropdown } from "#/domains/events/detail/EventCopyAsDropdown.tsx"
import { EventSection } from "#/domains/events/detail/EventSection.tsx"
import { formatUnknownValue } from "#/domains/events/detail/raw-fields.ts"
import { copyWithToast } from "#/shared/clipboard.ts"
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert.tsx"
import { Button } from "@/components/ui/button.tsx"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible.tsx"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu.tsx"

import { FramesPanel } from "./FrameRow.tsx"
import {
  exceptionKey,
  exceptionType,
  stackFrames,
  stackTraceText,
  type ExceptionValue,
  type Frame,
  type FrameDisplay,
  type FrameOrder,
  type FrameSource,
} from "./frames.ts"

function diagnosticMessage(t: TFunction<"issues">, code: string): string {
  switch (code) {
    case "bundle_missing":
      return t("detail.event.diagnostics.bundle_missing")
    case "frame_without_debug_id":
      return t("detail.event.diagnostics.frame_without_debug_id")
    case "position_not_found":
      return t("detail.event.diagnostics.position_not_found")
    case "source_missing":
      return t("detail.event.diagnostics.source_missing")
    case "sourcemap_invalid":
      return t("detail.event.diagnostics.sourcemap_invalid")
    case "sourcemap_missing":
      return t("detail.event.diagnostics.sourcemap_missing")
    default:
      return t("detail.event.diagnostics.unknown", { code })
  }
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
      value: formatUnknownValue(entry),
      tone: undefined,
    })),
  ]
  return (
    <ul className="m-0 flex list-none flex-wrap p-0">
      {pills.map((pill) => (
        <li key={pill.id} className="console-issue-detail-pill">
          <span className="px-2 py-1">{pill.name}</span>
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
    <div className="flex flex-col gap-1.5">
      {showType && (
        <h5 className="m-0 font-sans text-sm leading-snug font-medium text-foreground">
          {exceptionType(value, unknown)}
        </h5>
      )}
      {(hasValue || value.mechanism !== undefined) && (
        <div className={cn("flex flex-col", showType ? "gap-1.5" : "gap-3")}>
          {hasValue && (
            <pre className="m-0 overflow-auto font-mono text-xs leading-relaxed font-normal break-words whitespace-pre-wrap text-foreground">
              {value.value}
            </pre>
          )}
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
    <div className="flex flex-col">
      <Collapsible open={expanded} onOpenChange={setExpanded}>
        <CollapsibleTrigger
          render={
            <button
              type="button"
              className="flex w-full cursor-pointer items-center gap-2 rounded-lg border-0 bg-transparent py-2 pr-4 pl-1 text-left font-sans text-base leading-5 font-medium text-foreground"
              aria-label={exceptionType(value, unknown)}
            />
          }
        >
          <IconChevron
            direction={expanded ? "down" : "right"}
            aria-hidden="true"
            className="size-3.5 shrink-0"
          />
          <span>{exceptionType(value, unknown)}</span>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="py-2 pr-2 pl-6.5">
            <ExceptionBody
              value={value}
              frames={frames}
              display={display}
              order={order}
              unknown={unknown}
              showType={false}
            />
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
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
        <DropdownMenuContent align="end" sideOffset={6} className="min-w-44">
          <DropdownMenuGroup>
            <DropdownMenuLabel>{t("detail.event.view")}</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={display}
              onValueChange={(next: string) => {
                if (next === "relevant" || next === "full") onDisplayChange(next)
              }}
            >
              <DropdownMenuRadioItem value="relevant" closeOnClick>
                {t("detail.event.mostRelevant")}
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="full" closeOnClick>
                {t("detail.event.fullStackTrace")}
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuLabel>{t("detail.event.sort")}</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={order}
              onValueChange={(next: string) => {
                if (next === "newest" || next === "oldest") onOrderChange(next)
              }}
            >
              <DropdownMenuRadioItem value="newest" closeOnClick>
                {t("detail.event.newestFirst")}
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="oldest" closeOnClick>
                {t("detail.event.oldestFirst")}
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuLabel>{t("detail.event.display")}</DropdownMenuLabel>
            <DropdownMenuCheckboxItem
              checked={source === "minified"}
              disabled={!hasMinified}
              onCheckedChange={(checked) => {
                onSourceChange(checked ? "minified" : "original")
              }}
            >
              {t("detail.event.minified")}
            </DropdownMenuCheckboxItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <EventCopyAsDropdown>
        <DropdownMenuItem onClick={onCopyText}>{t("detail.event.copyAsText")}</DropdownMenuItem>
        <DropdownMenuItem onClick={onCopyJson}>{t("detail.event.json")}</DropdownMenuItem>
      </EventCopyAsDropdown>
    </>
  )
}

export function EventStackTrace({
  event,
  projectId,
}: {
  readonly event: StoredEvent
  readonly projectId: ProjectId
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
      persistKey="stacktrace"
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
      <div className="flex flex-col gap-3">
        {diagnostics.length > 0 && (
          <Alert variant="warning">
            <AlertDescription>
              <ul className="flex flex-col gap-1 text-xs">
                {diagnostics.map((d) => (
                  <li
                    key={`${d.code}-${Option.getOrElse(d.filename, () => "")}`}
                    className="flex flex-wrap gap-1.5"
                  >
                    <span className="text-foreground">{diagnosticMessage(t, d.code)}</span>
                    <span className="font-mono text-muted-foreground">
                      {Option.getOrElse(d.filename, () => "")}
                    </span>
                  </li>
                ))}
              </ul>
            </AlertDescription>
            <AlertAction>
              <Link
                to="/settings/projects/$projectId/source-maps"
                params={{ projectId }}
                className="shrink-0 text-xs underline underline-offset-2"
              >
                {t("detail.event.diagnosticsAction")}
              </Link>
            </AlertAction>
          </Alert>
        )}
        {values.length > 1 && (
          <p className="m-0 text-sm leading-snug text-muted-foreground">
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
          <div className="flex flex-col gap-3">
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
          <p className="m-0 px-2 text-xs leading-4 text-muted-foreground">
            {t("detail.event.noFrames")}
          </p>
        )}
      </div>
    </EventSection>
  )
}
