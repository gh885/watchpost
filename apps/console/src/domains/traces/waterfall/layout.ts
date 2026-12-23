import type { TraceError, TraceResponse, TraceSpan } from "@watchpost/contract"
import { Array, Option, Record } from "effect"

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
  const errorsBySpan = Array.groupBy(
    errors.filter((error) => Option.isSome(error.span_id) && spanIds.has(error.span_id.value)),
    (error) => Option.getOrElse(error.span_id, () => ""),
  )
  const parentOf = (span: TraceSpan): string | undefined => {
    const parent = Option.getOrNull(span.parent_span_id)
    return parent !== null && parent !== span.span_id && spanIds.has(parent) ? parent : undefined
  }
  const roots = spans.filter((span) => parentOf(span) === undefined).toSorted(orderSpans)
  const childrenBySpan = Array.groupBy(
    spans.filter((span) => parentOf(span) !== undefined),
    (span) => parentOf(span) ?? "",
  )
  const nodes: TraceLayoutNode[] = []
  const visited = new Set<string>()
  const visit = (span: TraceSpan, depth: number) => {
    if (visited.has(span.span_id)) return
    visited.add(span.span_id)
    nodes.push({
      span,
      depth,
      errors: Option.getOrElse(Record.get(errorsBySpan, span.span_id), () => []),
    })
    const children = Option.getOrUndefined(Record.get(childrenBySpan, span.span_id))
    if (children !== undefined) {
      for (const child of children.toSorted(orderSpans)) visit(child, depth + 1)
    }
  }
  for (const root of roots) visit(root, 0)
  for (const span of spans.toSorted(orderSpans)) visit(span, 0)
  return nodes
}
