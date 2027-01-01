import type { ProjectId, TraceId, TraceResponse, TraceSpan } from "@watchpost/contract"
import { useDeferredValue, useState } from "react"
import { useTranslation } from "react-i18next"

import { layoutTrace } from "#/domains/traces/waterfall/layout.ts"
import { TraceWaterfall } from "#/domains/traces/waterfall/TraceWaterfallPreview.tsx"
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
  selectedSpanKey,
  onSelectSpan,
}: {
  readonly trace: TraceResponse
  readonly traceId: TraceId
  readonly projectId: ProjectId
  readonly projectSlug: string | undefined
  readonly projectSlugs?: ReadonlyMap<ProjectId, string> | undefined
  readonly selectedSpanKey: string | undefined
  readonly onSelectSpan: (span: TraceSpan | undefined) => void
}) {
  const { t } = useTranslation("traces")
  const [spanFilter, setSpanFilter] = useState("")
  const deferredSpanFilter = useDeferredValue(spanFilter)
  const nodes = layoutTrace(trace.spans, trace.errors)
  const selected = nodes.find((node) => node.key === selectedSpanKey)
  return (
    <div className="flex flex-col gap-4">
      <TraceDetailHeader
        trace={trace}
        nodes={nodes}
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
            <TraceWaterfall
              trace={trace}
              traceId={traceId}
              projectId={projectId}
              projectSlugs={projectSlugs}
              nodes={nodes}
              current={selected?.span}
              spanFilter={deferredSpanFilter}
              onSelectSpan={onSelectSpan}
            />
          </section>
          {selected !== undefined && (
            <SpanDetails
              span={selected.span}
              errors={selected.errors}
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
