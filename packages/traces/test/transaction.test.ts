import { assert, describe, it } from "@effect/vitest"
import { EventIdSchema, type Event, type RawEvent, type Span } from "@watchpost/events/interfaces"
import { Effect, Option, Schema } from "effect"

import { SpanIdSchema } from "../src/model.ts"
import { spansFromTransaction } from "../src/transaction.ts"

const EVENT_ID = Option.getOrThrow(
  Schema.decodeOption(EventIdSchema)("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"),
)

const decodeSpanId = Schema.decodeUnknownOption(SpanIdSchema)
const TRACE_ID = "abcdef0123456789abcdef0123456789"
const ROOT_SPAN_ID = Option.getOrThrow(decodeSpanId("abcdef0123456789"))
const CHILD_SPAN_ID = Option.getOrThrow(decodeSpanId("1111111111111111"))

const makeTransaction = (overrides: Partial<Event> = {}): Event => ({
  type: "transaction",
  event_id: EVENT_ID,
  timestamp: 1_700_000_010,
  start_timestamp: 1_700_000_000,
  transaction: "GET /orders",
  contexts: { trace: { trace_id: TRACE_ID, span_id: ROOT_SPAN_ID } },
  ...overrides,
})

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

describe("spansFromTransaction 提取规则", () => {
  it.effect("根 span 标识转小写，并投影事务元数据、tags 与 measurements", () =>
    Effect.gen(function* () {
      const result = yield* spansFromTransaction(
        makeTransaction({
          contexts: {
            trace: {
              trace_id: TRACE_ID.toUpperCase(),
              span_id: ROOT_SPAN_ID.toUpperCase(),
              op: "http.server",
              status: "ok",
            },
          },
          release: "web@1.0.0",
          environment: "prod",
          measurements: { lcp: 1200 },
        }),
        { tags: { Region: "cn-east" } },
      )

      assert.strictEqual(result.traceId, TRACE_ID)
      assert.deepStrictEqual(result.spans, [
        {
          span_id: ROOT_SPAN_ID,
          parent_span_id: Option.none(),
          transaction_event_id: EVENT_ID,
          is_transaction: true,
          op: Option.some("http.server"),
          description: Option.some("GET /orders"),
          start_timestamp: 1_700_000_000,
          end_timestamp: 1_700_000_010,
          status: Option.some("ok"),
          tags: { region: "cn-east" },
          measurements: { lcp: 1200 },
          release: Option.some("web@1.0.0"),
          environment: Option.some("prod"),
        },
      ])
    }),
  )

  it.effect("合法子 span 不丢失，保留父引用与自身元数据，并继承 release 和 environment", () =>
    Effect.gen(function* () {
      const result = yield* spansFromTransaction(
        makeTransaction({
          release: "web@1.0.0",
          environment: "prod",
          measurements: { lcp: 1200 },
          spans: [
            {
              span_id: "1111111111111111",
              parent_span_id: ROOT_SPAN_ID,
              op: "db.sql",
              description: "SELECT orders",
              status: "ok",
              tags: { table: "orders" },
              start_timestamp: 1_700_000_002,
              timestamp: 1_700_000_003,
            },
          ],
        }),
        {},
      )

      assert.strictEqual(result.spans.length, 2)
      assert.deepStrictEqual(result.spans[1], {
        span_id: CHILD_SPAN_ID,
        parent_span_id: Option.some(ROOT_SPAN_ID),
        transaction_event_id: EVENT_ID,
        is_transaction: false,
        op: Option.some("db.sql"),
        description: Option.some("SELECT orders"),
        start_timestamp: 1_700_000_002,
        end_timestamp: 1_700_000_003,
        status: Option.some("ok"),
        tags: { table: "orders" },
        measurements: {},
        release: Option.some("web@1.0.0"),
        environment: Option.some("prod"),
      })
    }),
  )

  it.effect("重复根 span 被忽略，子 span ID 忽略大小写去重并保留首次数据", () =>
    Effect.gen(function* () {
      const result = yield* spansFromTransaction(
        makeTransaction({
          spans: [
            { span_id: ROOT_SPAN_ID.toUpperCase(), start_timestamp: 1, timestamp: 2 },
            { span_id: "AAAAAAAAAAAAAAAA", start_timestamp: 3, timestamp: 4, description: "first" },
            {
              span_id: "aaaaaaaaaaaaaaaa",
              start_timestamp: 5,
              timestamp: 6,
              description: "second",
            },
          ],
        }),
        {},
      )

      assert.deepStrictEqual(
        result.spans.map((span) => span.span_id),
        [ROOT_SPAN_ID, "aaaaaaaaaaaaaaaa"],
      )
      assert.strictEqual(result.spans[0].start_timestamp, 1_700_000_000)
      assert.deepStrictEqual(result.spans[1]?.description, Option.some("first"))
      assert.strictEqual(result.spans[1]?.start_timestamp, 3)
    }),
  )

  it.effect("非法 ID 与自环子 span 被丢弃，非法父引用只清空父引用", () =>
    Effect.gen(function* () {
      const result = yield* spansFromTransaction(
        makeTransaction({
          spans: [
            { span_id: "short", start_timestamp: 1, timestamp: 2 },
            {
              span_id: "AAAAAAAAAAAAAAAA",
              parent_span_id: "aaaaaaaaaaaaaaaa",
              start_timestamp: 3,
              timestamp: 4,
            },
            {
              span_id: "1111111111111111",
              parent_span_id: "bad-parent",
              start_timestamp: 5,
              timestamp: 6,
            },
          ],
        }),
        {},
      )

      assert.deepStrictEqual(
        result.spans.map((span) => span.span_id),
        [ROOT_SPAN_ID, "1111111111111111"],
      )
      assert.deepStrictEqual(result.spans[1]?.parent_span_id, Option.none())
    }),
  )

  it.effect("根与子 span 的结束时间早于开始时夹到开始时间", () =>
    Effect.gen(function* () {
      const result = yield* spansFromTransaction(
        makeTransaction({
          timestamp: 1_699_999_999,
          spans: [
            {
              span_id: "1111111111111111",
              start_timestamp: 1_700_000_002,
              timestamp: 1_700_000_001,
            },
          ],
        }),
        {},
      )

      assert.deepStrictEqual(
        result.spans.map((span) => [span.start_timestamp, span.end_timestamp]),
        [
          [1_700_000_000, 1_700_000_000],
          [1_700_000_002, 1_700_000_002],
        ],
      )
    }),
  )
})

describe("spansFromTransaction 提取不变量", () => {
  it.effect.prop(
    "合法 span 不丢失，ID 唯一小写、无自环、时间不倒挂且元数据投影正确",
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
        const expectedIds = new Set([
          rootSpanIdRaw.toLowerCase(),
          ...spans
            .filter((span) => span.span_id.toLowerCase() !== span.parent_span_id?.toLowerCase())
            .flatMap((span) => Option.toArray(decodeSpanId(span.span_id.toLowerCase()))),
        ])
        assert.deepStrictEqual(
          new Set(result.spans.map((span) => span.span_id)),
          expectedIds,
          "所有合法且无自环的 span 必须保留",
        )
        assert.strictEqual(result.spans.length, expectedIds.size)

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
