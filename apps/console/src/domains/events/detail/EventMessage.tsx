import { IconOpen } from "@sentry/icons/open"
import type { StoredEvent } from "@watchpost/contract"
import { Option } from "effect"
import { find } from "linkifyjs"
import { useMemo, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { occurrenceKeys } from "#/shared/lib/array.ts"
import { isValidHttpUrl } from "#/shared/lib/url.ts"

import { messageFrom } from "./event-view.ts"
import { EventSection } from "./EventSection.tsx"
import { KeyValueCard, KeyValueRow } from "./KeyValue.tsx"
import { StructuredValue } from "./StructuredData.tsx"

type TextPart = {
  readonly id: string
  readonly text: string
  readonly href: string | undefined
}

function linkify(text: string): readonly TextPart[] {
  const matches = find(text, "url").filter(
    (match) => isValidHttpUrl(match.value) && isValidHttpUrl(match.href),
  )
  const segments: { readonly text: string; readonly href: string | undefined }[] = []
  let cursor = 0
  for (const match of matches) {
    if (match.start > cursor) {
      segments.push({ text: text.slice(cursor, match.start), href: undefined })
    }
    segments.push({ text: match.value, href: match.href })
    cursor = match.end
  }
  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor), href: undefined })
  }
  const keys = occurrenceKeys(segments, (segment) => segment.text.slice(0, 24))
  return segments.map((segment, index) => ({
    id: keys[index] ?? "",
    text: segment.text,
    href: segment.href,
  }))
}

function MessageText({ text }: { readonly text: string }) {
  return (
    <>
      {linkify(text).map((part): ReactNode =>
        part.href !== undefined ? (
          <a
            key={part.id}
            className="console-issue-detail-message-link"
            href={part.href}
            target="_blank"
            rel="noreferrer"
          >
            {part.text}
            <IconOpen
              aria-hidden="true"
              size="xs"
              className="console-issue-detail-message-link-icon"
            />
          </a>
        ) : (
          <span key={part.id}>{part.text}</span>
        ),
      )}
    </>
  )
}

function paramEntries(
  params: readonly unknown[],
): readonly { readonly key: string; readonly value: unknown }[] {
  return params.map((value, index) => ({ key: `#${index}`, value }))
}

export function EventMessage({ event }: { readonly event: StoredEvent }) {
  const { t } = useTranslation("issues")
  const message = useMemo(() => messageFrom(event), [event])
  return Option.match(message, {
    onNone: () => null,
    onSome: (view) => (
      <EventSection id="message" title={t("detail.event.message")} persistKey="message" deferred>
        {Option.match(view.formatted, {
          onNone: () => null,
          onSome: (formatted) => (
            <pre className="console-issue-detail-message-text">
              <MessageText text={formatted} />
            </pre>
          ),
        })}
        {Option.match(view.params, {
          onNone: () => null,
          onSome: (params) => (
            <KeyValueCard variant="label">
              {paramEntries(params).map((entry) => (
                <KeyValueRow key={entry.key} label={entry.key} variant="label">
                  <StructuredValue
                    value={entry.value}
                    maxDepth={2}
                    autoCollapseLimit={5}
                    quotedStrings={false}
                    base
                  />
                </KeyValueRow>
              ))}
            </KeyValueCard>
          ),
        })}
      </EventSection>
    ),
  })
}
