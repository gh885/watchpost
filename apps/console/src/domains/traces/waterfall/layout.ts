import type { TraceError, TraceResponse, TraceSpan } from "@watchpost/contract"
import { Option } from "effect"

const orderSpans = (left: TraceSpan, right: TraceSpan) =>
  left.start_timestamp - right.start_timestamp || left.span_id.localeCompare(right.span_id)

export type TraceBounds = {
  readonly start: number
  readonly duration: number
}

export const traceBoundsOf = (trace: TraceResponse): TraceBounds => {
  if (trace.spans.length === 0) {
    return { start: trace.errors[0]?.timestamp ?? 0, duration: 0 }
  }
  let start = Number.POSITIVE_INFINITY
  let end = Number.NEGATIVE_INFINITY
  for (const span of trace.spans) {
    start = Math.min(start, span.start_timestamp)
    end = Math.max(end, span.end_timestamp)
  }
  return { start, duration: Math.max(0, end - start) }
}

export type TraceLayoutNode = {
  readonly span: TraceSpan
  readonly depth: number
  readonly errors: readonly TraceError[]
}

export const layoutTrace = (
  spans: readonly TraceSpan[],
  errors: readonly TraceError[],
): readonly TraceLayoutNode[] => {
  const spanIds = new Set<string>(spans.map((span) => span.span_id))
  const errorsBySpan = Map.groupBy(errors, (error) => Option.getOrUndefined(error.span_id))
  const ordered = spans.toSorted(orderSpans)
  const childrenBySpan = Map.groupBy(ordered, (span) => {
    const parent = Option.getOrUndefined(span.parent_span_id)
    if (parent === undefined || parent === span.span_id || !spanIds.has(parent)) return undefined
    return parent
  })
  const nodes: TraceLayoutNode[] = []
  const visited = new Set<string>()
  const visit = (span: TraceSpan, depth: number) => {
    if (visited.has(span.span_id)) return
    visited.add(span.span_id)
    nodes.push({
      span,
      depth,
      errors: errorsBySpan.get(span.span_id) ?? [],
    })
    for (const child of childrenBySpan.get(span.span_id) ?? []) visit(child, depth + 1)
  }
  for (const root of childrenBySpan.get(undefined) ?? []) visit(root, 0)
  for (const span of ordered) visit(span, 0)
  return nodes
}
