import { IconChevron } from "@sentry/icons/chevron"
import { IconEdit } from "@sentry/icons/edit"
import { IconGlobe } from "@sentry/icons/globe"
import { IconTag } from "@sentry/icons/tag"
import { IconTerminal } from "@sentry/icons/terminal"
import { IconWindow } from "@sentry/icons/window"
import { Link } from "@tanstack/react-router"
import { Option } from "effect"
import { useRef, type MouseEvent, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import {
  breadcrumbsFrom,
  contextsFrom,
  diagnosticsFrom,
  extraFrom,
  handledFrom,
  tagsFrom,
  traceFrom,
  type EntryView,
} from "#/domains/issues/detail/event-view.ts"
import { scrollElementIntoView } from "#/domains/issues/detail/scroll.ts"
import { useStuck } from "#/domains/issues/detail/stuck.ts"
import type { StoredEvent } from "#/shared/api/client.ts"
import { API_BASE_URL } from "#/shared/lib/env.ts"
import { formatTime } from "#/shared/lib/time.ts"
import { Button, Separator } from "@/index.ts"

type HighlightItem = EntryView & { readonly label?: string; readonly tone?: "plain" }

const STICKY_HEADER_TOP = 91

const jumpTo = (id: string) => (event: MouseEvent<HTMLAnchorElement>) => {
  event.preventDefault()
  const target = document.getElementById(id)
  if (target === null) return
  scrollElementIntoView(target)
  window.history.replaceState(null, "", `#${id}`)
}

function EventSection({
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
  readonly empty?: string
  readonly deferred?: boolean
  readonly children?: ReactNode
}) {
  return (
    <>
      <Separator className="console-issue-detail-event-rule" />
      <section id={id} className="scroll-mt-34" data-deferred={deferred || undefined}>
        <div className="flex items-center justify-between gap-2 pr-1">
          <h3 className="flex items-center gap-2 py-2 pr-4 pl-1 text-base leading-snug font-medium text-foreground">
            <IconChevron direction="down" size="xs" aria-hidden="true" />
            {title}
          </h3>
          {actions !== undefined && <div className="flex items-center gap-1">{actions}</div>}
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

function HighlightColumns({
  items,
  onSelect,
}: {
  readonly items: readonly HighlightItem[]
  readonly onSelect?: (key: string) => void
}) {
  const middle = Math.ceil(items.length / 2)
  return (
    <div className="grid grid-cols-2 gap-3">
      {[items.slice(0, middle), items.slice(middle)].map((group, col) => (
        <div key={col} className="flex flex-col gap-0.5">
          {group.map((item) => {
            const inner = (
              <>
                <span className="w-24 shrink-0 truncate text-muted-foreground">
                  {item.label ?? item.key}
                </span>
                <span className="min-w-0 truncate text-foreground group-hover:text-link">
                  {item.value}
                </span>
              </>
            )
            return onSelect === undefined ? (
              <div
                key={item.key}
                className="flex h-6 items-center gap-3 rounded-xs border-0 bg-card px-2 text-start text-xs leading-snug odd:bg-surface data-[tone=plain]:bg-transparent"
                data-tone={item.tone}
              >
                {inner}
              </div>
            ) : (
              <button
                key={item.key}
                type="button"
                className="group flex h-6 cursor-pointer items-center gap-3 rounded-xs border-0 bg-card px-2 text-start text-xs leading-snug odd:bg-surface data-[tone=plain]:bg-transparent"
                data-tone={item.tone}
                onClick={() => {
                  onSelect(item.key)
                }}
              >
                {inner}
              </button>
            )
          })}
        </div>
      ))}
    </div>
  )
}

export function IssueEventBody({
  event,
  projectId,
  onShowTag,
}: {
  readonly event: StoredEvent
  readonly projectId: string
  readonly onShowTag: (key: string) => void
}) {
  const { t, i18n } = useTranslation("issues")
  const headerRef = useRef<HTMLElement | null>(null)
  const stuck = useStuck(headerRef, STICKY_HEADER_TOP)
  const data = event.event
  const unknown = t("detail.event.unknown")
  const breadcrumbs = breadcrumbsFrom(event.raw, i18n.language)
  const tags = tagsFrom(event.raw)
  const contexts = contextsFrom(event.raw)
  const extra = extraFrom(event.raw)
  const trace = traceFrom(event.raw)
  const diagnostics = diagnosticsFrom(event.raw)
  const handled = Option.match(handledFrom(event.raw), {
    onNone: () => "--",
    onSome: (v) => (v ? t("detail.event.handledYes") : t("detail.event.handledNo")),
  })
  const frames = data.exception?.values[0]?.stacktrace?.frames ?? []
  const jumpLinks = [
    ["highlights", t("detail.event.highlights")],
    ["stack-trace", t("detail.event.stackTrace")],
    ["breadcrumbs", t("detail.event.breadcrumbs")],
    ["trace", t("detail.event.trace")],
    ["tags", t("detail.event.tags")],
    ["context", t("detail.event.context")],
  ] as const
  const chips = [
    ["platform", data.platform, IconTerminal],
    ["release", data.release, IconTag],
    ["environment", data.environment, IconGlobe],
    ["level", data.level ?? unknown, IconWindow],
  ] as const

  return (
    <article className="mt-0.5 rounded-md border bg-card">
      <header
        ref={headerRef}
        data-stuck={stuck}
        className="console-issue-detail-event-header sticky z-1 grid min-h-11.25 items-center gap-2 border-b border-border-secondary bg-card px-3"
      >
        <span data-slot="sticky-backdrop" aria-hidden="true" />
        <div className="flex min-w-0 items-center gap-1.5 leading-snug">
          <span className="font-medium text-foreground">
            {t("detail.event.id", { id: data.event_id.slice(0, 8) })}
          </span>
          <span className="ml-3 text-foreground underline decoration-border-strong underline-offset-2">
            {formatTime(data.timestamp, i18n.language)}
          </span>
          <span className="h-3.5 w-px bg-border-strong" aria-hidden="true" />
          <a
            className="text-foreground underline decoration-border-strong underline-offset-2 hover:text-heading"
            href={`${API_BASE_URL}/api/${projectId}/events/${data.event_id}/json`}
            target="_blank"
            rel="noreferrer"
          >
            {t("detail.event.json")}
          </a>
        </div>
        <nav
          className="flex items-center gap-1 text-xs leading-snug"
          aria-label={t("detail.event.jumpTo")}
        >
          <span className="text-muted-foreground">{t("detail.event.jumpTo")}</span>
          {jumpLinks.map(([id, label]) => (
            <a
              key={id}
              href={`#${id}`}
              className="rounded-sm px-2 py-1.5 text-foreground transition-colors hover:bg-hover"
              onClick={jumpTo(id)}
            >
              {label}
            </a>
          ))}
        </nav>
      </header>
      <div className="px-3 py-2">
        <div className="flex h-6 items-center gap-4 text-foreground">
          {data.user !== undefined && (
            <span className="flex items-center gap-2">
              <span
                className="flex size-5 items-center justify-center rounded-full bg-accent-muted text-xs font-medium uppercase"
                aria-hidden="true"
              >
                {(data.user.username ?? "?").slice(0, 1)}
              </span>
              <span className="console-issue-detail-event-user-name font-medium">
                {data.user.username ?? t("detail.event.anonymous")}
              </span>
            </span>
          )}
          {chips.map(
            ([key, value, Icon]) =>
              value !== undefined && (
                <span key={key} className="flex items-center gap-1 font-medium">
                  <span
                    className="flex size-4 items-center justify-center text-muted-foreground"
                    aria-hidden="true"
                  >
                    <Icon size="xs" />
                  </span>
                  {value}
                </span>
              ),
          )}
        </div>
        <EventSection
          id="highlights"
          title={t("detail.event.highlights")}
          actions={
            <Button size="xs" variant="outline">
              <IconEdit size="xs" aria-hidden="true" />
              {t("detail.event.edit")}
            </Button>
          }
        >
          <HighlightColumns
            items={[
              { key: "handled", label: t("detail.event.handled"), value: handled },
              { key: "level", label: t("detail.event.level"), value: data.level ?? unknown },
              {
                key: "platform",
                label: t("detail.event.platform"),
                value: data.platform ?? unknown,
              },
              {
                key: "release",
                label: t("detail.event.release"),
                value: data.release ?? unknown,
                tone: "plain",
              },
              {
                key: "environment",
                label: t("detail.event.environment"),
                value: data.environment ?? unknown,
                tone: "plain",
              },
            ]}
          />
        </EventSection>
        <EventSection
          id="stack-trace"
          title={t("detail.event.stackTrace")}
          actions={
            <>
              <Button size="xs" variant="outline">
                {t("detail.event.display")}
              </Button>
              <Button size="xs" variant="outline">
                {t("detail.event.copyAs")}
              </Button>
            </>
          }
          {...(diagnostics.length === 0 && frames.length === 0
            ? { empty: t("detail.event.noFrames") }
            : {})}
        >
          {diagnostics.length > 0 && (
            <div className="console-issue-detail-diagnostics mb-2 flex flex-wrap items-center justify-between gap-2 rounded-md border bg-surface px-3 py-2">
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
          {frames.length === 0 ? (
            diagnostics.length > 0 && (
              <p className="text-xs text-muted-foreground">{t("detail.event.noFrames")}</p>
            )
          ) : (
            <ol className="flex flex-col gap-0.5">
              {frames.map((frame) => {
                const pre = frame.pre_context ?? []
                const first = (frame.lineno ?? pre.length + 1) - pre.length
                return (
                  <li
                    key={`${frame.filename ?? frame.abs_path ?? ""}-${frame.lineno ?? ""}-${frame.function ?? ""}`}
                    className="flex flex-col gap-1 rounded-xs px-2 py-1 font-mono text-xs data-[in-app=true]:bg-surface"
                    data-in-app={frame.in_app === true}
                  >
                    <div className="flex items-baseline gap-2">
                      <span className="font-medium text-foreground">
                        {frame.function ?? "anonymous"}
                      </span>
                      <span className="text-muted-foreground">
                        {frame.filename ?? ""}
                        {frame.lineno === undefined ? "" : `:${frame.lineno}`}
                      </span>
                    </div>
                    {frame.context_line !== undefined && (
                      <table className="console-issue-detail-frame-source border-collapse overflow-x-auto text-xs whitespace-pre">
                        <tbody>
                          {[...pre, frame.context_line, ...(frame.post_context ?? [])].map(
                            (line, index) => (
                              <tr key={first + index} data-current={index === pre.length}>
                                <td className="console-issue-detail-frame-source-number pr-2 pl-1.5 text-right text-muted-foreground select-none">
                                  {first + index}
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
        </EventSection>
        <EventSection
          id="breadcrumbs"
          title={t("detail.event.breadcrumbs")}
          deferred
          {...(breadcrumbs.length === 0 ? { empty: t("detail.event.noBreadcrumbs") } : {})}
        >
          <div className="rounded-md border bg-surface p-3">
            <ol className="flex flex-col gap-0.5 text-xs leading-5">
              {breadcrumbs.map((crumb) => (
                <li key={crumb.id} className="flex items-center gap-2 font-mono">
                  <span className="w-16 shrink-0 text-muted-foreground">{crumb.time}</span>
                  <span className="w-22.5 shrink-0 text-muted-foreground">{crumb.category}</span>
                  <span className="min-w-0 truncate text-foreground">{crumb.message}</span>
                  {Option.match(crumb.level, {
                    onNone: () => null,
                    onSome: (level) => (
                      <span className="shrink-0 rounded-xs bg-neutral-muted px-1.5 text-micro leading-4 text-muted-foreground uppercase">
                        {level}
                      </span>
                    ),
                  })}
                </li>
              ))}
            </ol>
          </div>
        </EventSection>
        <EventSection id="trace" title={t("detail.event.trace")} deferred>
          <div className="flex flex-col gap-1 rounded-md border bg-surface p-3">
            <p className="flex h-5 items-center gap-1 leading-5 text-foreground">
              <span className="w-24 shrink-0 truncate text-muted-foreground">
                {t("detail.event.traceId")}
              </span>
              {Option.match(trace.traceId, {
                onNone: () => <span className="font-mono text-accent-foreground">{unknown}</span>,
                onSome: (traceId) =>
                  /^[0-9a-f]{32}$/u.test(traceId) ? (
                    <Link
                      to="/traces/$traceId"
                      params={{ traceId }}
                      search={{ projectId }}
                      className="min-w-0 truncate font-mono text-link hover:underline"
                    >
                      {traceId}
                    </Link>
                  ) : (
                    <span className="min-w-0 truncate font-mono text-accent-foreground">
                      {traceId}
                    </span>
                  ),
              })}
            </p>
            <p className="flex h-5 items-center gap-1 leading-5 text-foreground">
              <span className="w-24 shrink-0 truncate text-muted-foreground">
                {t("detail.event.spanId")}
              </span>
              <span className="min-w-0 truncate font-mono text-accent-foreground">
                {Option.getOrElse(trace.spanId, () => unknown)}
              </span>
            </p>
          </div>
        </EventSection>
        <EventSection id="tags" title={t("detail.event.tags")} deferred>
          <HighlightColumns items={tags} onSelect={onShowTag} />
        </EventSection>
        <EventSection
          id="context"
          title={t("detail.event.context")}
          deferred
          {...(contexts.length === 0 ? { empty: t("detail.event.noContext") } : {})}
        >
          <div className="flex flex-col gap-3 rounded-md border bg-surface p-3">
            {contexts.map((context) => (
              <div key={context.name} className="flex flex-col gap-1.5">
                <h4 className="text-caption leading-snug font-medium text-muted-foreground capitalize">
                  {context.name}
                </h4>
                <HighlightColumns items={context.entries} />
              </div>
            ))}
          </div>
        </EventSection>
        {extra.length > 0 && (
          <EventSection id="additional-data" title={t("detail.event.additionalData")} deferred>
            <HighlightColumns items={extra} />
          </EventSection>
        )}
      </div>
    </article>
  )
}
