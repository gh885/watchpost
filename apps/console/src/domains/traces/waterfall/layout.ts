import type { ProjectId, TraceError, TraceResponse, TraceSpan } from "@watchpost/contract"
import { Option, type Struct } from "effect"

const orderSpans = (left: TraceSpan, right: TraceSpan) =>
  left.start_timestamp - right.start_timestamp ||
  left.span_id.localeCompare(right.span_id) ||
  left.project_id.localeCompare(right.project_id)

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

export type Severity = "error" | "warning" | "info"

const severityRank: Record<Severity, number> = { info: 0, warning: 1, error: 2 }

const higherSeverity = (candidate: Severity | undefined, next: Severity): Severity =>
  candidate === undefined || severityRank[next] > severityRank[candidate] ? next : candidate

export const errorSeverity = (error: TraceError): Severity => {
  const value = Option.getOrElse(error.level, () => "error")
  if (value === "error" || value === "fatal") return "error"
  if (value === "warning") return "warning"
  return "info"
}

export const highestSeverity = (errors: readonly TraceError[]) =>
  errors.reduce<Severity | undefined>(
    (current, error) => higherSeverity(current, errorSeverity(error)),
    undefined,
  )

export const spanKey = (projectId: ProjectId, spanId: string) => `span:${projectId}:${spanId}`

export type TraceLayoutNode = {
  readonly key: string
  readonly parentKey: string | undefined
  readonly span: TraceSpan
  readonly depth: number
  readonly childCount: number
  readonly errors: readonly TraceError[]
  readonly severity: Severity | undefined
}

const groupByParent = (spans: readonly TraceSpan[]) => {
  const byKey = new Map(spans.map((span) => [spanKey(span.project_id, span.span_id), span]))
  const byId = Map.groupBy(spans, (span) => span.span_id)
  return Map.groupBy(spans, (span) => {
    if (Option.isNone(span.parent_span_id)) return undefined
    const id = span.parent_span_id.value
    if (id === span.span_id) return undefined
    const local = byKey.get(spanKey(span.project_id, id))
    if (local !== undefined) return local
    const parents = byId.get(id)
    return parents?.length === 1 ? parents[0] : undefined
  })
}

export const layoutTrace = (
  spans: readonly TraceSpan[],
  errors: readonly TraceError[],
): readonly TraceLayoutNode[] => {
  const ordered = spans.toSorted(orderSpans)
  const children = groupByParent(ordered)
  const errorsBySpan = Map.groupBy(errors, (error) =>
    Option.isSome(error.span_id) ? spanKey(error.project_id, error.span_id.value) : undefined,
  )
  const visited = new Map<string, Struct.Mutable<TraceLayoutNode>>()
  const visit = (root: TraceSpan) => {
    const stack: { span: TraceSpan; parent: Struct.Mutable<TraceLayoutNode> | undefined }[] = [
      { span: root, parent: undefined },
    ]
    for (let next = stack.pop(); next !== undefined; next = stack.pop()) {
      const { span, parent } = next
      const key = spanKey(span.project_id, span.span_id)
      if (visited.has(key)) continue
      const attached = errorsBySpan.get(key) ?? []
      const node = {
        key,
        parentKey: parent?.key,
        span,
        depth: parent === undefined ? 0 : parent.depth + 1,
        childCount: 0,
        errors: attached,
        severity: highestSeverity(attached),
      }
      visited.set(key, node)
      if (parent !== undefined) parent.childCount += 1
      const descendants = children.get(span)
      if (descendants !== undefined) {
        for (const child of descendants.toReversed()) stack.push({ span: child, parent: node })
      }
    }
  }
  for (const root of children.get(undefined) ?? []) visit(root)
  for (const span of ordered) {
    if (!visited.has(spanKey(span.project_id, span.span_id))) visit(span)
  }
  const nodes = [...visited.values()]
  for (const node of nodes.toReversed()) {
    if (node.parentKey === undefined || node.severity === undefined) continue
    const parent = visited.get(node.parentKey)
    if (parent !== undefined) parent.severity = higherSeverity(parent.severity, node.severity)
  }
  return nodes
}
