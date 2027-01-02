import { IconCopy } from "@sentry/icons/copy"
import { IconOpen } from "@sentry/icons/open"
import type { StoredEvent } from "@watchpost/contract"
import { Option, Predicate } from "effect"
import { useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { copyWithToast } from "#/shared/clipboard.ts"
import { Button } from "@/components/ui/button.tsx"
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockLine,
} from "@/components/ui/code-block.tsx"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu.tsx"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group.tsx"
import { useHighlightedCode } from "@/hooks/use-highlighted-code.ts"

import { EventCopyAsDropdown } from "./EventCopyAsDropdown.tsx"
import { EventSection } from "./EventSection.tsx"
import { KeyValueCard, KeyValueRow, KeyValueValue } from "./KeyValue.tsx"
import {
  buildCurl,
  contentTypeOf,
  cookieRows,
  envRows,
  fragmentRows,
  headerRows,
  queryRows,
  requestFrom,
  rowsFromUnknown,
  truncatePath,
  urlInfo,
  type RequestRow,
  type RequestView,
  type UrlInfo,
} from "./request-format.ts"
import { StructuredValue } from "./StructuredData.tsx"

type RequestMode = "formatted" | "curl"

function CurlCode({ code }: { readonly code: string }) {
  const highlighted = useHighlightedCode(code, "bash", "sentry")
  return (
    <CodeBlock size="sm">
      <CodeBlockActions>
        <CodeBlockCopyButton value={code} />
      </CodeBlockActions>
      <CodeBlockContent>
        {highlighted.map((line) => (
          <CodeBlockLine key={line.key}>{line.content}</CodeBlockLine>
        ))}
      </CodeBlockContent>
    </CodeBlock>
  )
}

function RequestDataCard({
  title,
  rows,
}: {
  readonly title: string
  readonly rows: readonly RequestRow[]
}) {
  const { t } = useTranslation("issues")
  const [expanded, setExpanded] = useState(false)
  if (rows.length === 0) return null
  const visible = expanded ? rows : rows.slice(0, 5)
  return (
    <KeyValueCard title={title}>
      {visible.map((row) => (
        <KeyValueRow key={row.id} label={row.label}>
          <KeyValueValue value={row.value} />
        </KeyValueRow>
      ))}
      {rows.length > 5 && (
        <Button
          variant="link"
          size="xs"
          className="col-span-full my-1 justify-self-center"
          onClick={() => {
            setExpanded((current) => !current)
          }}
        >
          {expanded ? t("detail.event.showLess") : t("detail.event.showMore")}
        </Button>
      )}
    </KeyValueCard>
  )
}

function RequestCopyMenu({ info }: { readonly info: UrlInfo }) {
  const { t } = useTranslation("issues")
  const copy = (text: string) => {
    void copyWithToast(text, t("feed.copied"), t("feed.copyError"))
  }
  return (
    <EventCopyAsDropdown>
      <DropdownMenuItem
        disabled={info.fullUrl === ""}
        onClick={() => {
          if (info.fullUrl !== "") copy(info.fullUrl)
        }}
      >
        {t("detail.request.fullUrl")}
      </DropdownMenuItem>
      <DropdownMenuItem
        disabled={info.path === ""}
        onClick={() => {
          if (info.path !== "") copy(info.path)
        }}
      >
        {t("detail.request.path")}
      </DropdownMenuItem>
    </EventCopyAsDropdown>
  )
}

function BodyCard({
  data,
  contentType,
}: {
  readonly data: unknown
  readonly contentType: string | undefined
}) {
  const { t } = useTranslation("issues")
  const isForm =
    contentType === "application/x-www-form-urlencoded" || contentType === "multipart/form-data"
  const isJson =
    contentType === "application/json" ||
    (contentType === undefined && Predicate.isObjectOrArray(data))
  if (isForm) {
    return <RequestDataCard title={t("detail.request.body")} rows={rowsFromUnknown(data)} />
  }
  if (isJson) {
    return (
      <KeyValueCard title={t("detail.request.body")}>
        <div className="relative col-span-full min-w-0">
          <StructuredValue
            value={data}
            maxDepth={2}
            autoCollapseLimit={5}
            quotedKeys
            quotedStrings
            base
          />
          <span className="absolute top-0 right-0 flex">
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={t("detail.event.copyToClipboard")}
              onClick={() => {
                void copyWithToast(
                  JSON.stringify(data, null, 2),
                  t("feed.copied"),
                  t("feed.copyError"),
                )
              }}
            >
              <IconCopy aria-hidden="true" size="xs" />
            </Button>
          </span>
        </div>
      </KeyValueCard>
    )
  }
  const text = typeof data === "string" ? data : JSON.stringify(data, null, 2)
  return (
    <KeyValueCard title={t("detail.request.body")}>
      <div className="col-span-full min-w-0 p-2">
        <CodeBlock size="sm">
          <CodeBlockActions>
            <CodeBlockCopyButton value={text} />
          </CodeBlockActions>
          <CodeBlockContent wrap>{text}</CodeBlockContent>
        </CodeBlock>
      </div>
    </KeyValueCard>
  )
}

function RequestHeader({ method, info }: { readonly method: string; readonly info: UrlInfo }) {
  return (
    <div className="flex items-baseline gap-1.5 pb-2 text-sm leading-snug text-foreground">
      <span className="font-medium">{method}</span>
      {info.parsed ? (
        <a
          className="inline-flex items-baseline gap-1 text-link no-underline"
          href={info.fullUrl}
          target="_blank"
          rel="noreferrer"
          title={info.fullUrl}
        >
          <span>{truncatePath(info.path)}</span>
          <IconOpen aria-hidden="true" size="xs" className="size-3 translate-y-px" />
        </a>
      ) : (
        info.fullUrl !== "" && (
          <span className="inline-flex items-baseline gap-1 text-link">{info.fullUrl}</span>
        )
      )}
      {info.parsed && <span className="text-muted-foreground">{info.hostname}</span>}
    </div>
  )
}

function RequestSection({ view }: { readonly view: RequestView }) {
  const { t } = useTranslation("issues")
  const [mode, setMode] = useState<RequestMode>("formatted")
  const method = Option.getOrElse(view.method, () => "GET")
  const info = urlInfo(view)
  const contentType = contentTypeOf(view)
  const hasUrl = Option.isSome(view.method) && Option.isSome(view.url)
  const canCurl = hasUrl && info.parsed
  const canCopy = info.parsed || info.path !== ""
  const actions: ReactNode[] = []
  if (canCurl) {
    actions.push(
      <div key="mode" className="console-issue-detail-segmented">
        <ToggleGroup
          value={[mode]}
          spacing={0}
          onValueChange={([next]) => {
            if (next === "formatted" || next === "curl") setMode(next)
          }}
        >
          <ToggleGroupItem value="formatted">{t("detail.event.formatted")}</ToggleGroupItem>
          <ToggleGroupItem value="curl">
            <span className="font-mono">{t("detail.request.curl")}</span>
          </ToggleGroupItem>
        </ToggleGroup>
      </div>,
    )
  }
  if (canCopy) actions.push(<RequestCopyMenu key="copy" info={info} />)
  const parsedUrl = info.parsed ? URL.parse(info.fullUrl) : null
  return (
    <EventSection
      id="request"
      title={t("detail.event.request")}
      persistKey="request"
      deferred
      actions={actions}
    >
      <RequestHeader method={method} info={info} />
      {mode === "curl" && canCurl ? (
        <CurlCode code={buildCurl(view, info, contentType)} />
      ) : (
        <>
          {Option.match(view.data, {
            onNone: () => null,
            onSome: (data) => <BodyCard data={data} contentType={contentType} />,
          })}
          <RequestDataCard
            title={t("detail.request.queryString")}
            rows={queryRows(view, parsedUrl)}
          />
          <RequestDataCard
            title={t("detail.request.fragment")}
            rows={fragmentRows(view, parsedUrl)}
          />
          <RequestDataCard title={t("detail.request.cookies")} rows={cookieRows(view)} />
          <RequestDataCard title={t("detail.request.headers")} rows={headerRows(view)} />
          <RequestDataCard title={t("detail.request.environment")} rows={envRows(view)} />
        </>
      )}
    </EventSection>
  )
}

export function EventRequest({ event }: { readonly event: StoredEvent }) {
  const request = requestFrom(event.raw)
  return Option.match(request, {
    onNone: () => null,
    onSome: (view) => <RequestSection view={view} />,
  })
}
