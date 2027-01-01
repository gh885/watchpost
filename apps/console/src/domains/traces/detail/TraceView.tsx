import type { ProjectId, SpanId, TraceId, TraceResponse } from "@watchpost/contract"
import { Option } from "effect"
import { useDeferredValue, useState } from "react"
import { useTranslation } from "react-i18next"

import { TraceWaterfallPreview } from "#/domains/traces/waterfall/TraceWaterfallPreview.tsx"
import { SearchInput } from "@/components/search-input.tsx"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"

import { SpanDetails } from "./SpanDetails.tsx"
import { TraceDetailHeader } from "./TraceDetailHeader.tsx"

export function TraceView({
  trace,
  traceId,
  projectId,
  projectSlug,
  projectSlugs,
  selectedSpanId,
  onSelectSpan,
}: {
  readonly trace: TraceResponse
  readonly traceId: TraceId
  readonly projectId: ProjectId
  readonly projectSlug: string | undefined
  readonly projectSlugs?: ReadonlyMap<ProjectId, string> | undefined
  readonly selectedSpanId: SpanId | undefined
  readonly onSelectSpan: (spanId: SpanId | undefined) => void
}) {
  const { t } = useTranslation("traces")
  const [spanFilter, setSpanFilter] = useState("")
  const deferredSpanFilter = useDeferredValue(spanFilter)
  const selectedSpan =
    selectedSpanId === undefined
      ? undefined
      : trace.spans.find((span) => span.span_id === selectedSpanId)
  const selectedErrors =
    selectedSpan === undefined
      ? []
      : trace.errors.filter((error) => Option.contains(error.span_id, selectedSpan.span_id))
  return (
    <div className="flex flex-col gap-4">
      <TraceDetailHeader
        trace={trace}
        traceId={traceId}
        projectSlug={projectSlug}
        projectSlugs={projectSlugs}
      />
      {trace.spans.length === 0 && trace.errors.length === 0 ? (
        <div className="rounded-md border bg-card">
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{t("empty.spans")}</EmptyTitle>
              <EmptyDescription>{t("detail.emptyDescription")}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        </div>
      ) : (
        <div className="flex flex-col items-start gap-4 xl:flex-row">
          <section className="flex w-full min-w-0 flex-col gap-3 xl:flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-medium text-foreground">{t("detail.waterfall")}</h2>
              <SearchInput
                className="h-8 w-56"
                value={spanFilter}
                onChange={setSpanFilter}
                placeholder={t("detail.searchSpans")}
              />
            </div>
            <TraceWaterfallPreview
              trace={trace}
              traceId={traceId}
              projectId={projectId}
              projectSlugs={projectSlugs}
              spanId={Option.none()}
              mode="trace"
              selectedSpanId={selectedSpanId}
              spanFilter={deferredSpanFilter}
              onSelectSpan={(span) => {
                onSelectSpan(span?.span_id)
              }}
            />
          </section>
          {selectedSpan !== undefined && (
            <SpanDetails
              span={selectedSpan}
              errors={selectedErrors}
              projectSlugs={projectSlugs}
              onClose={() => {
                onSelectSpan(undefined)
              }}
            />
          )}
        </div>
      )}
    </div>
  )
}
