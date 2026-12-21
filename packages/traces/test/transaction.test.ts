import { assert, describe, it } from "@effect/vitest"
import { EventIdSchema, type Event, type RawEvent, type Span } from "@watchpost/events/interfaces"
import { Effect, Option, Schema } from "effect"

import { SpanIdSchema } from "../src/model.ts"
import { spansFromTransaction } from "../src/transaction.ts"

const EVENT_ID = Option.getOrThrow(
  Schema.decodeOption(EventIdSchema)("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"),
)

const decodeSpanId = Schema.decodeUnknownOption(SpanIdSchema)

const MixedCaseHex32Schema = Schema.String.check(Schema.isPattern(/^[0-9a-fA-F]{32}$/u))
const MixedCaseHex16Schema = Schema.String.check(Schema.isPattern(/^[0-9a-fA-F]{16}$/u))
const InvalidIdSchema = Schema.Literals(["", "short", "zzzzzzzzzzzzzzzz", "1234567890abcdef0"])

const RawSpanInputSchema = Schema.Struct({
  spanId: Schema.Union([MixedCaseHex16Schema, InvalidIdSchema]),
  parentMode: Schema.Literals(["none", "root", "self", "custom", "invalid"]),
  customParentId: MixedCaseHex16Schema,
  startOffset: Schema.Int.check(Schema.isBetween({ minimum: -100, maximum: 500 })),
  endDelta: Schema.Int.check(Schema.isBetween({ minimum: -200, maximum: 500 })),
  op: Schema.optionalKey(Schema.Literals(["db.sql", "http.client"])),
})

const resolveParentSpanId = (
  spec: typeof RawSpanInputSchema.Type,
  rootSpanIdRaw: string,
): string | undefined => {
  const candidates: Record<(typeof RawSpanInputSchema.Type)["parentMode"], string | undefined> = {
    none: undefined,
    root: rootSpanIdRaw,
    self: spec.spanId,
    custom: spec.customParentId,
    invalid: "not-a-span-id",
  }
  return candidates[spec.parentMode]
}

describe("spansFromTransaction 事务 Span 提取不变量", () => {
  it.effect.prop(
    "合法根标识下产出唯一小写 16 位 hex span_id、无自环、时间非倒挂且根/子元数据满足投影契约",
    {
      traceIdRaw: MixedCaseHex32Schema,
      rootSpanIdRaw: MixedCaseHex16Schema,
      rootStartOffset: Schema.Int.check(Schema.isBetween({ minimum: -200, maximum: 200 })),
      rootEndOffset: Schema.Int.check(Schema.isBetween({ minimum: -200, maximum: 200 })),
      duplicateRootInChildren: Schema.Boolean,
      childSpecs: Schema.Array(RawSpanInputSchema).check(Schema.isMaxLength(12)),
      release: Schema.UndefinedOr(Schema.Literals(["web@1.0.0", "api@2.3.4"])),
      environment: Schema.UndefinedOr(Schema.Literals(["prod", "staging"])),
    },
    ({
      traceIdRaw,
      rootSpanIdRaw,
      rootStartOffset,
      rootEndOffset,
      duplicateRootInChildren,
      childSpecs,
      release,
      environment,
    }) =>
      Effect.gen(function* () {
        const base = 1_700_000_000
        const spans: Span[] = childSpecs.map((spec) => {
          const parentSpanId = resolveParentSpanId(spec, rootSpanIdRaw)
          const start = base + spec.startOffset
          return {
            span_id: spec.spanId,
            ...(parentSpanId === undefined ? {} : { parent_span_id: parentSpanId }),
            ...(spec.op === undefined ? {} : { op: spec.op }),
            start_timestamp: start,
            timestamp: start + spec.endDelta,
          }
        })
        if (duplicateRootInChildren) {
          spans.push({
            span_id: rootSpanIdRaw.toUpperCase(),
            start_timestamp: base,
            timestamp: base + 10,
          })
        }

        const event: Event = {
          type: "transaction",
          event_id: EVENT_ID,
          timestamp: base + rootEndOffset,
          start_timestamp: base + rootStartOffset,
          transaction: "GET /orders",
          ...(release === undefined ? {} : { release }),
          ...(environment === undefined ? {} : { environment }),
          measurements: { lcp: 1200 },
          contexts: {
            trace: {
              trace_id: traceIdRaw,
              span_id: rootSpanIdRaw,
              op: "http.server",
              status: "ok",
            },
          },
          spans,
        }
        const raw: RawEvent = { tags: { Region: "cn-east" } }

        const result = yield* spansFromTransaction(event, raw)
        assert.strictEqual(result.traceId, traceIdRaw.toLowerCase())
        assert.isAtLeast(result.spans.length, 1)

        const root = result.spans[0]
        assert.isDefined(root)
        assert.strictEqual(root.span_id, rootSpanIdRaw.toLowerCase())
        assert.strictEqual(root.is_transaction, true)
        assert.isTrue(Option.isNone(root.parent_span_id))
        assert.deepStrictEqual(root.measurements, { lcp: 1200 })
        assert.deepStrictEqual(root.tags, { region: "cn-east" })

        const seen = new Set<string>()
        for (const [index, span] of result.spans.entries()) {
          assert.isTrue(Option.isSome(decodeSpanId(span.span_id)))
          assert.strictEqual(span.span_id, span.span_id.toLowerCase())
          assert.isFalse(seen.has(span.span_id), "输出 span_id 必须严格去重")
          seen.add(span.span_id)
          assert.isAtLeast(span.end_timestamp, span.start_timestamp, "结束时间不得早于开始时间")
          assert.strictEqual(span.transaction_event_id, EVENT_ID)
          assert.deepStrictEqual(span.release, Option.fromUndefinedOr(release))
          assert.deepStrictEqual(span.environment, Option.fromUndefinedOr(environment))
          if (Option.isSome(span.parent_span_id)) {
            assert.notStrictEqual(span.parent_span_id.value, span.span_id, "不得保留自环 span")
          }
          if (index > 0) {
            assert.strictEqual(span.is_transaction, false)
            assert.deepStrictEqual(span.measurements, {})
          }
        }
      }),
  )

  it.effect.prop(
    "缺少或非法 trace_id 或根 span_id 时必失败返回 InvalidError",
    {
      mode: Schema.Literals(["missing_context", "bad_trace", "bad_span"]),
      badId: Schema.UndefinedOr(InvalidIdSchema),
      validTrace: MixedCaseHex32Schema,
      validSpan: MixedCaseHex16Schema,
    },
    ({ mode, badId, validTrace, validSpan }) =>
      Effect.gen(function* () {
        const event: Event = {
          type: "transaction",
          event_id: EVENT_ID,
          timestamp: 1_700_000_000,
          ...(mode === "missing_context"
            ? {}
            : {
                contexts: {
                  trace: {
                    ...(mode === "bad_trace"
                      ? badId === undefined
                        ? {}
                        : { trace_id: badId }
                      : { trace_id: validTrace }),
                    ...(mode === "bad_span"
                      ? badId === undefined
                        ? {}
                        : { span_id: badId }
                      : { span_id: validSpan }),
                  },
                },
              }),
        }
        const failure = yield* Effect.flip(spansFromTransaction(event, {}))
        assert.strictEqual(failure._tag, "InvalidError")
      }),
  )
})
