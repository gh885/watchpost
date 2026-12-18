import { Option } from "effect"

import type { TraceError, TraceSpan } from "#/shared/api/client.ts"

const orderSpans = (left: TraceSpan, right: TraceSpan) =>
  left.start_timestamp - right.start_timestamp || left.span_id.localeCompare(right.span_id)

export type TraceLayoutNode = {
  readonly span: TraceSpan
  readonly depth: number
  readonly errors: readonly TraceError[]
}

export const layoutTrace = (
  spans: readonly TraceSpan[],
  errors: readonly TraceError[],
): readonly TraceLayoutNode[] => {
  const byId = new Map<string, TraceSpan>(spans.map((span) => [span.span_id, span]))
  const errorsBySpan = new Map<string, TraceError[]>()
  for (const error of errors) {
    const spanId = Option.getOrNull(error.span_id)
    if (spanId !== null && byId.has(spanId)) {
      const list = errorsBySpan.get(spanId) ?? []
      list.push(error)
      errorsBySpan.set(spanId, list)
    }
  }
  const children = new Map<string, TraceSpan[]>()
  const roots: TraceSpan[] = []
  for (const span of spans) {
    const parent = Option.getOrNull(span.parent_span_id)
    if (parent !== null && parent !== span.span_id && byId.has(parent)) {
      const list = children.get(parent) ?? []
      list.push(span)
      children.set(parent, list)
    } else {
      roots.push(span)
    }
  }
  for (const list of children.values()) list.sort(orderSpans)
  roots.sort(orderSpans)
  const nodes: TraceLayoutNode[] = []
  const visited = new Set<string>()
  const visit = (span: TraceSpan, depth: number) => {
    if (visited.has(span.span_id)) return
    visited.add(span.span_id)
    nodes.push({ span, depth, errors: errorsBySpan.get(span.span_id) ?? [] })
    for (const child of children.get(span.span_id) ?? []) visit(child, depth + 1)
  }
  for (const root of roots) visit(root, 0)
  for (const span of spans.toSorted(orderSpans)) visit(span, 0)
  return nodes
}
