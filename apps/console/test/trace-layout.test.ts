import { assert, describe, it } from "@effect/vitest"
import {
  TraceErrorSchema,
  TraceIdSchema,
  TraceSpanSchema,
  type TraceError,
  type TraceSpan,
} from "@watchpost/contract"
import { Option, Schema } from "effect"

import { layoutTrace, traceBoundsOf } from "#/domains/traces/layout.ts"

const decodeTraceId = Schema.decodeUnknownOption(TraceIdSchema)
const decodeSpan = Schema.decodeUnknownOption(TraceSpanSchema)
const decodeError = Schema.decodeUnknownOption(TraceErrorSchema)

const TRACE_ID = Option.getOrThrow(decodeTraceId("1391e2e599eb4dc79d7a13112db3be2a"))
const TX_EVENT_ID = "11111111111111111111111111111111"
const ISSUE_ID = "00000000-0000-4000-8000-000000000001"

const spanIdOf = (index: number): string => index.toString(16).padStart(16, "0")
const eventIdOf = (index: number): string => index.toString(16).padStart(32, "0")

const RawGraphSpanSchema = Schema.Struct({
  parentRef: Schema.Int.check(Schema.isBetween({ minimum: -2, maximum: 15 })),
  startOffset: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1_000 })),
  duration: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 500 })),
})

const RawGraphErrorSchema = Schema.Struct({
  spanRef: Schema.Int.check(Schema.isBetween({ minimum: -2, maximum: 15 })),
  timestampOffset: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1_000 })),
})

const buildSpans = (specs: readonly (typeof RawGraphSpanSchema.Type)[]): readonly TraceSpan[] =>
  specs.map((spec, index) => {
    const start = 1_700_000_000 + spec.startOffset
    const parentId =
      spec.parentRef < 0
        ? null
        : spec.parentRef < specs.length
          ? spanIdOf(spec.parentRef)
          : spanIdOf(1000 + spec.parentRef)
    return Option.getOrThrow(
      decodeSpan({
        span_id: spanIdOf(index),
        parent_span_id: parentId,
        transaction_event_id: TX_EVENT_ID,
        is_transaction: index === 0,
        op: "http.server",
        description: `span-${index}`,
        start_timestamp: start,
        end_timestamp: start + spec.duration,
        status: "ok",
        tags: {},
        measurements: {},
        release: null,
        environment: null,
      }),
    )
  })

const buildErrors = (
  specs: readonly (typeof RawGraphErrorSchema.Type)[],
  spanCount: number,
): readonly TraceError[] =>
  specs.map((spec, index) => {
    const spanId =
      spec.spanRef < 0
        ? null
        : spec.spanRef < spanCount
          ? spanIdOf(spec.spanRef)
          : spanIdOf(2000 + spec.spanRef)
    return Option.getOrThrow(
      decodeError({
        event_id: eventIdOf(index + 1),
        issue_id: ISSUE_ID,
        title: `err-${index}`,
        level: "error",
        timestamp: 1_700_000_000 + spec.timestampOffset,
        transaction: null,
        span_id: spanId,
      }),
    )
  })

const rotate = <T>(items: readonly T[], shift: number): readonly T[] => {
  if (items.length <= 1) return items
  const offset = ((shift % items.length) + items.length) % items.length
  return [...items.slice(offset), ...items.slice(0, offset)]
}

const isReachableFromRoot = (
  spanId: string,
  parentById: ReadonlyMap<string, string | undefined>,
): boolean => {
  const seen = new Set<string>()
  let current: string | undefined = spanId
  while (current !== undefined) {
    if (seen.has(current)) return false
    seen.add(current)
    current = parentById.get(current)
  }
  return true
}

describe("layoutTrace 与 traceBoundsOf 图与区间不变量", () => {
  it.prop(
    "任意随机图（森林、孤儿、悬空父节点、自环与多节点环）下无损无重、输入顺序无关、无环父子深度严格递增且错误守恒",
    {
      spanSpecs: Schema.Array(RawGraphSpanSchema).check(Schema.isMaxLength(16)),
      errorSpecs: Schema.Array(RawGraphErrorSchema).check(Schema.isMaxLength(10)),
      shift: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 30 })),
    },
    ({ spanSpecs, errorSpecs, shift }) => {
      const spans = buildSpans(spanSpecs)
      const errors = buildErrors(errorSpecs, spans.length)

      const nodes = layoutTrace(spans, errors)
      const spanIds = new Set<string>(spans.map((span) => span.span_id))

      assert.strictEqual(nodes.length, spanIds.size, "输出节点数必须与唯一 span 数完全相等")
      assert.strictEqual(
        new Set(nodes.map((node) => node.span.span_id)).size,
        nodes.length,
        "输出不得包含重复 span",
      )

      const reversed = layoutTrace([...spans].toReversed(), errors)
      const rotated = layoutTrace(rotate(spans, shift), errors)
      assert.deepStrictEqual(reversed, nodes, "输入逆序不得改变布局结果")
      assert.deepStrictEqual(rotated, nodes, "输入循环置换不得改变布局结果")

      const parentById = new Map<string, string | undefined>()
      for (const span of spans) {
        const parent = Option.getOrNull(span.parent_span_id)
        parentById.set(
          span.span_id,
          parent !== null && parent !== span.span_id && spanIds.has(parent) ? parent : undefined,
        )
      }

      const indexById = new Map<string, number>()
      const depthById = new Map<string, number>()
      for (const [index, node] of nodes.entries()) {
        assert.isAtLeast(node.depth, 0)
        indexById.set(node.span.span_id, index)
        depthById.set(node.span.span_id, node.depth)
      }

      for (const node of nodes) {
        const id = node.span.span_id
        const parent = parentById.get(id)
        if (parent !== undefined && isReachableFromRoot(id, parentById)) {
          const parentIndex = indexById.get(parent)
          const childIndex = indexById.get(id)
          const parentDepth = depthById.get(parent)
          assert.isDefined(parentIndex)
          assert.isDefined(childIndex)
          assert.isDefined(parentDepth)
          assert.isBelow(parentIndex, childIndex, "无环树中父节点必须排在子节点之前")
          assert.strictEqual(node.depth, parentDepth + 1, "无环树中子深度必为父深度加 1")
        }
      }

      const expectedAttachedCount = errors.filter(
        (error) => Option.isSome(error.span_id) && spanIds.has(error.span_id.value),
      ).length
      const actualAttached = nodes.flatMap((node) => node.errors)
      assert.strictEqual(actualAttached.length, expectedAttachedCount, "命中错误总数必须守恒")
      for (const node of nodes) {
        for (const error of node.errors) {
          assert.strictEqual(Option.getOrNull(error.span_id), node.span.span_id)
        }
      }

      const bounds = traceBoundsOf({ trace_id: TRACE_ID, spans, errors })
      assert.isAtLeast(bounds.duration, 0)
      for (const span of spans) {
        assert.isAtMost(bounds.start, span.start_timestamp)
        assert.isAtLeast(bounds.start + bounds.duration, span.end_timestamp)
      }
    },
  )
})
