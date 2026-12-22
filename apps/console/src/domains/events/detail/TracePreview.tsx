import { useQuery } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import { type Option } from "effect"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import { traceQueries } from "#/domains/traces/queries.ts"
import { TraceWaterfallPreview } from "#/domains/traces/TraceWaterfallPreview.tsx"
import { Button, buttonVariants, Skeleton } from "@/index.ts"

import { EventSection } from "./EventSection.tsx"

function useInViewOnce() {
  const ref = useRef<HTMLDivElement>(null)
  const [inView, setInView] = useState(() => typeof IntersectionObserver === "undefined")
  useEffect(() => {
    const element = ref.current
    if (inView || element === null) return () => undefined
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true)
          observer.disconnect()
        }
      },
      { rootMargin: "400px" },
    )
    observer.observe(element)
    return () => {
      observer.disconnect()
    }
  }, [inView])
  return { ref, inView }
}

function TracePreviewSkeleton({ label }: { readonly label: string }) {
  return (
    <div className="console-issue-detail-trace-skeleton" aria-label={label} aria-busy="true">
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-6 w-full" />
      <Skeleton className="h-6 w-full" />
    </div>
  )
}

function TracePreviewError({ onRetry }: { readonly onRetry: () => void }) {
  const { t } = useTranslation("issues")
  return (
    <div className="console-issue-detail-trace-state">
      <span>{t("detail.trace.failed")}</span>
      <Button size="xs" variant="outline" onClick={onRetry}>
        {t("detail.trace.retry")}
      </Button>
    </div>
  )
}

export type TracePreviewProps = {
  readonly organizationId: string
  readonly traceId: string
  readonly projectId: string
  readonly projectSlugs?: ReadonlyMap<string, string> | undefined
  readonly eventId: string
  readonly spanId: Option.Option<string>
}

function TracePreviewContent({
  organizationId,
  traceId,
  projectId,
  projectSlugs,
  eventId,
  spanId,
}: TracePreviewProps) {
  const { t } = useTranslation("issues")
  const { ref, inView } = useInViewOnce()
  const query = useQuery({
    ...traceQueries.organizationDetail(organizationId, traceId),
    enabled: inView,
  })
  return (
    <div ref={ref} className="console-issue-detail-trace-preview">
      {query.data !== undefined ? (
        <TraceWaterfallPreview
          trace={query.data}
          traceId={traceId}
          projectId={projectId}
          projectSlugs={projectSlugs}
          eventId={eventId}
          spanId={spanId}
        />
      ) : query.isError ? (
        <TracePreviewError
          onRetry={() => {
            void query.refetch()
          }}
        />
      ) : (
        <TracePreviewSkeleton label={t("detail.trace.loading")} />
      )}
    </div>
  )
}

export function EventTracePreview(props: TracePreviewProps) {
  const { t } = useTranslation("issues")
  return (
    <EventSection
      id="trace"
      title={t("detail.event.tracePreview")}
      persistKey="trace"
      deferred
      actions={
        <Link
          to="/traces/$traceId"
          params={{ traceId: props.traceId }}
          search={{ projectId: props.projectId }}
          className={buttonVariants({ variant: "outline", size: "xs" })}
        >
          {t("detail.trace.viewFullTrace")}
        </Link>
      }
    >
      <TracePreviewContent {...props} />
    </EventSection>
  )
}
