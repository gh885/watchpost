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
} from "#/domains/issues/detail/event-view.ts"
import { scrollElementIntoView } from "#/domains/issues/detail/scroll.ts"
import { useStuck } from "#/domains/issues/detail/stuck.ts"
import type { StoredEvent } from "#/shared/api/client.ts"
import { API_BASE_URL } from "#/shared/lib/env.ts"
import { formatTime } from "#/shared/lib/time.ts"
import { Button, Separator } from "@/index.ts"

type EventFrame = {
  readonly function?: string | undefined
  readonly filename?: string | undefined
  readonly abs_path?: string | undefined
  readonly lineno?: number | undefined
  readonly colno?: number | undefined
  readonly in_app?: boolean | undefined
  readonly context_line?: string | undefined
  readonly pre_context?: readonly string[] | undefined
  readonly post_context?: readonly string[] | undefined
}

function FrameSource({ frame }: { readonly frame: EventFrame }) {
  const contextLine = frame.context_line
  if (contextLine === undefined) return null
  const pre = frame.pre_context ?? []
  const post = frame.post_context ?? []
  const first = (frame.lineno ?? pre.length + 1) - pre.length
  const lines = [...pre, contextLine, ...post]
  return (
    <table className="console-issue-detail-frame-source">
      <tbody>
        {lines.map((line, index) => {
          const number = first + index
          const current = index === pre.length
          return (
            <tr key={number} data-current={current}>
              <td className="console-issue-detail-frame-source-number">{number}</td>
              <td className="console-issue-detail-frame-source-code">{line}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function EventSection({
  id,
  title,
  actions,
  children,
}: {
  readonly id: string
  readonly title: string
  readonly actions?: ReactNode
  readonly children?: ReactNode
}) {
  return (
    <section id={id} className="console-issue-detail-event-section">
      <div className="console-issue-detail-event-section-header">
        <h3 className="console-issue-detail-event-section-title">
          <IconChevron direction="down" size="xs" aria-hidden="true" />
          {title}
        </h3>
        {actions === undefined ? null : (
          <div className="console-issue-detail-event-section-actions">{actions}</div>
        )}
      </div>
      {children === undefined ? null : (
        <div className="console-issue-detail-event-section-body">{children}</div>
      )}
    </section>
  )
}

function HighlightRow({
  label,
  value,
  tone,
  onClick,
}: {
  readonly label: string
  readonly value: string
  readonly tone?: "plain"
  readonly onClick?: () => void
}) {
  if (onClick === undefined) {
    return (
      <div className="console-issue-detail-highlight-row" data-tone={tone}>
        <span className="console-issue-detail-highlight-key">{label}</span>
        <span className="console-issue-detail-highlight-value">{value}</span>
      </div>
    )
  }
  return (
    <button
      type="button"
      className="console-issue-detail-highlight-row"
      data-tone={tone}
      onClick={onClick}
    >
      <span className="console-issue-detail-highlight-key">{label}</span>
      <span className="console-issue-detail-highlight-value">{value}</span>
    </button>
  )
}

function EventChip({ icon, value }: { readonly icon: ReactNode; readonly value: string }) {
  return (
    <span className="console-issue-detail-event-chip">
      <span className="console-issue-detail-event-chip-icon" aria-hidden="true">
        {icon}
      </span>
      {value}
    </span>
  )
}

const STICKY_STACK = 136

const STICKY_HEADER_TOP = 91

function splitInHalf<T>(items: readonly T[]): readonly [readonly T[], readonly T[]] {
  const middle = Math.ceil(items.length / 2)
  return [items.slice(0, middle), items.slice(middle)]
}

function jumpTo(id: string) {
  return (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault()
    const target = document.getElementById(id)
    if (target === null) return
    scrollElementIntoView(target, STICKY_STACK)
    window.history.replaceState(null, "", `#${id}`)
  }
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
  const jumpLinks = [
    { id: "highlights", label: t("detail.event.highlights") },
    { id: "stack-trace", label: t("detail.event.stackTrace") },
    { id: "breadcrumbs", label: t("detail.event.breadcrumbs") },
    { id: "trace", label: t("detail.event.trace") },
    { id: "tags", label: t("detail.event.tags") },
    { id: "context", label: t("detail.event.context") },
  ] as const
  const headerRef = useRef<HTMLElement | null>(null)
  const stuck = useStuck(headerRef, STICKY_HEADER_TOP)
  const data = event.event
  const breadcrumbs = breadcrumbsFrom(event.raw, i18n.language)
  const tags = tagsFrom(event.raw)
  const contexts = contextsFrom(event.raw)
  const extra = extraFrom(event.raw)
  const trace = traceFrom(event.raw)
  const diagnostics = diagnosticsFrom(event.raw)
  const handled = Option.map(handledFrom(event.raw), (value) =>
    value ? t("detail.event.handledYes") : t("detail.event.handledNo"),
  )
  const frames = Option.gen(function* () {
    const exception = yield* Option.fromUndefinedOr(data.exception)
    const value = yield* Option.fromUndefinedOr(exception.values[0])
    const stacktrace = yield* Option.fromUndefinedOr(value.stacktrace)
    return stacktrace.frames
  }).pipe(Option.getOrElse(() => []))
  return (
    <article className="console-issue-detail-event">
      <header ref={headerRef} data-stuck={stuck} className="console-issue-detail-event-header">
        <div className="console-issue-detail-event-id">
          <span className="console-issue-detail-event-id-label">
            {t("detail.event.id", { id: data.event_id.slice(0, 8) })}
          </span>
          <span className="console-issue-detail-event-time">
            {formatTime(data.timestamp, i18n.language)}
          </span>
          <span className="console-issue-detail-event-divider" aria-hidden="true" />
          <a
            className="console-issue-detail-event-json"
            href={`${API_BASE_URL}/api/${projectId}/events/${data.event_id}/json`}
            target="_blank"
            rel="noreferrer"
          >
            {t("detail.event.json")}
          </a>
        </div>
        <nav className="console-issue-detail-event-jump" aria-label={t("detail.event.jumpTo")}>
          <span className="console-issue-detail-event-jump-label">{t("detail.event.jumpTo")}</span>
          {jumpLinks.map((link) => (
            <a
              key={link.id}
              href={`#${link.id}`}
              className="console-issue-detail-event-jump-link"
              onClick={jumpTo(link.id)}
            >
              {link.label}
            </a>
          ))}
        </nav>
      </header>
      <div className="console-issue-detail-event-body">
        <div className="console-issue-detail-event-meta">
          {Option.match(Option.fromUndefinedOr(data.user), {
            onNone: () => null,
            onSome: (user) => (
              <span className="console-issue-detail-event-user">
                <span className="console-issue-detail-event-avatar" aria-hidden="true">
                  {Option.getOrElse(Option.fromUndefinedOr(user.username), () => "?").slice(0, 1)}
                </span>
                <span className="console-issue-detail-event-user-name">
                  {Option.getOrElse(Option.fromUndefinedOr(user.username), () =>
                    t("detail.event.anonymous"),
                  )}
                </span>
              </span>
            ),
          })}
          {Option.match(Option.fromUndefinedOr(data.platform), {
            onNone: () => null,
            onSome: (platform) => <EventChip icon={<IconTerminal size="xs" />} value={platform} />,
          })}
          {Option.match(Option.fromUndefinedOr(data.release), {
            onNone: () => null,
            onSome: (release) => <EventChip icon={<IconTag size="xs" />} value={release} />,
          })}
          {Option.match(Option.fromUndefinedOr(data.environment), {
            onNone: () => null,
            onSome: (environment) => (
              <EventChip icon={<IconGlobe size="xs" />} value={environment} />
            ),
          })}
          <EventChip
            icon={<IconWindow size="xs" />}
            value={Option.getOrElse(Option.fromUndefinedOr(data.level), () =>
              t("detail.event.unknown"),
            )}
          />
        </div>
        <Separator className="console-issue-detail-event-rule" />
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
          <div className="console-issue-detail-highlights">
            <div className="console-issue-detail-highlight-group">
              <HighlightRow
                label={t("detail.event.handled")}
                value={Option.getOrElse(handled, () => "--")}
              />
              <HighlightRow
                label={t("detail.event.level")}
                value={Option.getOrElse(Option.fromUndefinedOr(data.level), () =>
                  t("detail.event.unknown"),
                )}
              />
              <HighlightRow
                label={t("detail.event.platform")}
                value={Option.getOrElse(Option.fromUndefinedOr(data.platform), () =>
                  t("detail.event.unknown"),
                )}
              />
            </div>
            <div className="console-issue-detail-highlight-group">
              <HighlightRow
                label={t("detail.event.release")}
                value={Option.getOrElse(Option.fromUndefinedOr(data.release), () =>
                  t("detail.event.unknown"),
                )}
                tone="plain"
              />
              <HighlightRow
                label={t("detail.event.environment")}
                value={Option.getOrElse(Option.fromUndefinedOr(data.environment), () =>
                  t("detail.event.unknown"),
                )}
                tone="plain"
              />
            </div>
          </div>
        </EventSection>
        <Separator className="console-issue-detail-event-rule" />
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
        >
          {diagnostics.length === 0 ? null : (
            <div className="console-issue-detail-diagnostics">
              <ul className="console-issue-detail-diagnostic-list">
                {diagnostics.map((diagnostic) => (
                  <li
                    key={`${diagnostic.code}-${Option.getOrElse(diagnostic.filename, () => "")}`}
                    className="console-issue-detail-diagnostic"
                  >
                    <span className="console-issue-detail-diagnostic-title">
                      {t(`detail.event.diagnostics.${diagnostic.code}`, {
                        defaultValue: t("detail.event.diagnostics.unknown", {
                          code: diagnostic.code,
                        }),
                      })}
                    </span>
                    <span className="console-issue-detail-diagnostic-detail">
                      {Option.getOrElse(diagnostic.filename, () => "")}
                    </span>
                  </li>
                ))}
              </ul>
              <Link
                to="/settings/projects/$projectId/source-maps"
                params={{ projectId }}
                className="console-issue-detail-diagnostic-action"
              >
                {t("detail.event.diagnosticsAction")}
              </Link>
            </div>
          )}
          {frames.length === 0 ? (
            <p className="console-issue-detail-event-empty">{t("detail.event.noFrames")}</p>
          ) : (
            <ol className="console-issue-detail-frames">
              {frames.map((frame) => (
                <li
                  key={`${frame.filename ?? frame.abs_path ?? ""}-${frame.lineno ?? ""}-${frame.function ?? ""}`}
                  className="console-issue-detail-frame"
                  data-in-app={frame.in_app === true}
                >
                  <div className="console-issue-detail-frame-line">
                    <span className="console-issue-detail-frame-function">
                      {Option.getOrElse(Option.fromUndefinedOr(frame.function), () => "anonymous")}
                    </span>
                    <span className="console-issue-detail-frame-file">
                      {Option.getOrElse(Option.fromUndefinedOr(frame.filename), () => "")}
                      {frame.lineno === undefined ? "" : `:${frame.lineno}`}
                    </span>
                  </div>
                  <FrameSource frame={frame} />
                </li>
              ))}
            </ol>
          )}
        </EventSection>
        <Separator className="console-issue-detail-event-rule" />
        <EventSection id="breadcrumbs" title={t("detail.event.breadcrumbs")}>
          {breadcrumbs.length === 0 ? (
            <p className="console-issue-detail-event-empty">{t("detail.event.noBreadcrumbs")}</p>
          ) : (
            <div className="console-issue-detail-panel">
              <ol className="console-issue-detail-crumbs">
                {breadcrumbs.map((crumb) => (
                  <li key={crumb.id} className="console-issue-detail-crumb">
                    <span className="console-issue-detail-crumb-time">{crumb.time}</span>
                    <span className="console-issue-detail-crumb-category">{crumb.category}</span>
                    <span className="console-issue-detail-crumb-message">{crumb.message}</span>
                    {Option.match(crumb.level, {
                      onNone: () => null,
                      onSome: (level) => (
                        <span className="console-issue-detail-crumb-level">{level}</span>
                      ),
                    })}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </EventSection>
        <Separator className="console-issue-detail-event-rule" />
        <EventSection id="trace" title={t("detail.event.trace")}>
          <div className="console-issue-detail-panel console-issue-detail-trace">
            <p className="console-issue-detail-seen-row">
              <span className="console-issue-detail-highlight-key">
                {t("detail.event.traceId")}
              </span>
              <span className="console-issue-detail-trace-value">
                {Option.getOrElse(trace.traceId, () => t("detail.event.unknown"))}
              </span>
            </p>
            <p className="console-issue-detail-seen-row">
              <span className="console-issue-detail-highlight-key">{t("detail.event.spanId")}</span>
              <span className="console-issue-detail-trace-value">
                {Option.getOrElse(trace.spanId, () => t("detail.event.unknown"))}
              </span>
            </p>
          </div>
        </EventSection>
        <Separator className="console-issue-detail-event-rule" />
        <EventSection id="tags" title={t("detail.event.tags")}>
          <div className="console-issue-detail-highlights">
            {splitInHalf(tags).map((group) => (
              <div
                key={group.map((tag) => tag.key).join(":")}
                className="console-issue-detail-highlight-group"
              >
                {group.map((tag) => (
                  <HighlightRow
                    key={tag.key}
                    label={tag.key}
                    value={tag.value}
                    onClick={() => {
                      onShowTag(tag.key)
                    }}
                  />
                ))}
              </div>
            ))}
          </div>
        </EventSection>
        <Separator className="console-issue-detail-event-rule" />
        <EventSection id="context" title={t("detail.event.context")}>
          {contexts.length === 0 ? (
            <p className="console-issue-detail-event-empty">{t("detail.event.noContext")}</p>
          ) : (
            <div className="console-issue-detail-panel console-issue-detail-contexts">
              {contexts.map((context) => (
                <div key={context.name} className="console-issue-detail-context">
                  <h4 className="console-issue-detail-context-name">{context.name}</h4>
                  <div className="console-issue-detail-highlights">
                    {splitInHalf(context.entries).map((group) => (
                      <div
                        key={group.map((entry) => entry.key).join(":")}
                        className="console-issue-detail-highlight-group"
                      >
                        {group.map((entry) => (
                          <HighlightRow key={entry.key} label={entry.key} value={entry.value} />
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </EventSection>
        {extra.length === 0 ? null : (
          <>
            <Separator className="console-issue-detail-event-rule" />
            <EventSection id="additional-data" title={t("detail.event.additionalData")}>
              <div className="console-issue-detail-highlights">
                {splitInHalf(extra).map((group) => (
                  <div
                    key={group.map((entry) => entry.key).join(":")}
                    className="console-issue-detail-highlight-group"
                  >
                    {group.map((entry) => (
                      <HighlightRow key={entry.key} label={entry.key} value={entry.value} />
                    ))}
                  </div>
                ))}
              </div>
            </EventSection>
          </>
        )}
      </div>
    </article>
  )
}
