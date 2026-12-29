import { assert, describe, it } from "@effect/vitest"
import type { Envelope } from "@watchpost/envelope"
import { DATA_CATEGORY_VALUES } from "@watchpost/inbox"
import type { OutcomeRecord } from "@watchpost/inbox/service"
import { Effect, Option, Schema } from "effect"
import { HttpServerRequest } from "effect/http"

import { readSentryAuth } from "../src/envelope/auth.ts"
import { readClientReports } from "../src/envelope/client-report.ts"

const encoder = new TextEncoder()

const quoteAuthValue = (value: string): string =>
  `"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`

const makeRequest = (url: string, headers: Readonly<Record<string, string>> = {}) =>
  HttpServerRequest.fromWeb(new Request(url, { method: "POST", headers }))

const SafeKeySchema = Schema.String.check(Schema.isPattern(/^[a-zA-Z0-9_-]{4,24}$/u))

const AuthSpecialValueSchema = Schema.String.check(
  Schema.isPattern(/^[a-zA-Z0-9 ,.=_"\\/-]{1,24}$/u),
)

const DiscardedEventInputSchema = Schema.Struct({
  reason: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(32))),
  category: Schema.optionalKey(
    Schema.Union([
      Schema.Literals(DATA_CATEGORY_VALUES),
      Schema.Literals(["unknown_cat", "replay", ""]),
    ]),
  ),
  quantity: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: -5, maximum: 50 }))),
})

const RandomBytesSchema = Schema.Array(
  Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 255 })),
).check(Schema.isMaxLength(80))

describe("readSentryAuth 协议鉴权解析不变量", () => {
  it.effect.prop(
    "带引号、逗号、等号、空格与转义反斜杠的 X-Sentry-Auth 头部参数严格往返一致",
    {
      key: SafeKeySchema,
      client: AuthSpecialValueSchema,
      secret: AuthSpecialValueSchema,
      prefix: Schema.Literals(["Sentry ", "sentry   ", "SENTRY\t"]),
    },
    ({ key, client, secret, prefix }) =>
      Effect.gen(function* () {
        const header = `${prefix}sentry_version=7, sentry_key=${quoteAuthValue(key)}, sentry_client=${quoteAuthValue(client)}, sentry_secret=${quoteAuthValue(secret)}`
        const auth = yield* readSentryAuth(
          makeRequest("https://relay.example/api/1/envelope/", { "x-sentry-auth": header }),
        )
        assert.strictEqual(auth.sentry_key, key)
        assert.strictEqual(auth.sentry_version, "7")
        assert.strictEqual(auth.sentry_client, client)
        assert.strictEqual(auth.sentry_secret, secret)
      }),
  )

  it.effect("query 与 header 同时提供时 header 覆盖 query，重复 key 后者生效", () =>
    Effect.gen(function* () {
      const auth = yield* readSentryAuth(
        makeRequest(
          "https://relay.example/api/1/envelope/?sentry_key=queryKey&sentry_client=queryClient&sentry_version=7",
          {
            "x-sentry-auth":
              "Sentry sentry_key=headerKey, sentry_key=lastKey, sentry_client=headerClient",
          },
        ),
      )
      assert.strictEqual(auth.sentry_key, "lastKey")
      assert.strictEqual(auth.sentry_client, "headerClient")
      assert.strictEqual(auth.sentry_version, "7")
    }),
  )

  it.effect("仅 query 提供鉴权参数时按 query 解析", () =>
    Effect.gen(function* () {
      const auth = yield* readSentryAuth(
        makeRequest(
          "https://relay.example/api/1/envelope/?sentry_key=queryKey&sentry_client=queryClient&sentry_version=7",
        ),
      )
      assert.strictEqual(auth.sentry_key, "queryKey")
      assert.strictEqual(auth.sentry_client, "queryClient")
      assert.strictEqual(auth.sentry_version, "7")
    }),
  )

  it.effect("缺少 sentry_key 返回 UnauthenticatedError", () =>
    Effect.gen(function* () {
      const failure = yield* Effect.flip(
        readSentryAuth(
          makeRequest("https://relay.example/api/1/envelope/", {
            "x-sentry-auth": "Sentry sentry_version=7, sentry_client=test/1.0",
          }),
        ),
      )
      assert.strictEqual(failure._tag, "UnauthenticatedError")
    }),
  )

  it.effect.each(["0", "5", "6", "8", "99", "v7", ""])(
    "非协议版本 7（%s）必返回 UnsupportedProtocolVersion",
    (version) =>
      Effect.gen(function* () {
        const failure = yield* Effect.flip(
          readSentryAuth(
            makeRequest("https://relay.example/api/1/envelope/", {
              "x-sentry-auth": `Sentry sentry_key=abcd, sentry_version=${quoteAuthValue(version)}`,
            }),
          ),
        )
        assert.strictEqual(failure._tag, "UnsupportedProtocolVersion")
      }),
  )
})

describe("readClientReports 客户端丢弃报告容错与输出不变量", () => {
  it("合法 client_report 按记录映射，未知 category 回退 error，缺省 quantity 为 1", () => {
    const envelope: Envelope = {
      header: {},
      items: [
        {
          header: { type: "event" },
          payload: encoder.encode('{"event_id":"11111111111111111111111111111111"}'),
        },
        {
          header: { type: "client_report" },
          payload: encoder.encode(
            JSON.stringify({
              discarded_events: [
                { reason: "queue_overflow", category: "error", quantity: 3 },
                { category: "unknown_cat" },
                { reason: "ratelimit_backoff", category: "transaction", quantity: 2 },
                { category: "monitor", quantity: 1 },
              ],
            }),
          ),
        },
      ],
    }

    assert.deepStrictEqual(readClientReports(envelope), [
      {
        category: "error",
        outcome: "client_discard",
        reason: Option.some("queue_overflow"),
        quantity: 3,
      },
      { category: "error", outcome: "client_discard", reason: Option.none(), quantity: 1 },
      {
        category: "transaction",
        outcome: "client_discard",
        reason: Option.some("ratelimit_backoff"),
        quantity: 2,
      },
      { category: "monitor", outcome: "client_discard", reason: Option.none(), quantity: 1 },
    ])
  })

  it("同一报告任一 quantity 非法时，整份报告被忽略", () => {
    const envelope: Envelope = {
      header: {},
      items: [
        {
          header: { type: "client_report" },
          payload: encoder.encode('{"discarded_events":[{"quantity":2},{"quantity":0}]}'),
        },
      ],
    }

    assert.deepStrictEqual(readClientReports(envelope), [])
  })

  it("坏字节载荷被忽略", () => {
    const envelope: Envelope = {
      header: {},
      items: [{ header: { type: "client_report" }, payload: Uint8Array.from([0xff, 0x00]) }],
    }

    assert.deepStrictEqual(readClientReports(envelope), [])
  })

  it("discarded_events 不是数组时报告被忽略", () => {
    const envelope: Envelope = {
      header: {},
      items: [
        {
          header: { type: "client_report" },
          payload: encoder.encode('{"discarded_events":"invalid"}'),
        },
      ],
    }

    assert.deepStrictEqual(readClientReports(envelope), [])
  })

  it("缺少 discarded_events 不产出记录", () => {
    const envelope: Envelope = {
      header: {},
      items: [{ header: { type: "client_report" }, payload: encoder.encode("{}") }],
    }

    assert.deepStrictEqual(readClientReports(envelope), [])
  })

  it("非 client_report item 即使包含 discarded_events 也不产出记录", () => {
    const envelope: Envelope = {
      header: {},
      items: [
        {
          header: { type: "event" },
          payload: encoder.encode(
            '{"discarded_events":[{"reason":"queue_overflow","quantity":1}]}',
          ),
        },
      ],
    }

    assert.deepStrictEqual(readClientReports(envelope), [])
  })

  it("坏报告不影响前后的合法报告，合法记录按 item 顺序保留", () => {
    const envelope: Envelope = {
      header: {},
      items: [
        {
          header: { type: "client_report" },
          payload: encoder.encode('{"discarded_events":[{"category":"transaction","quantity":2}]}'),
        },
        { header: { type: "client_report" }, payload: Uint8Array.from([0xff, 0x00]) },
        {
          header: { type: "client_report" },
          payload: encoder.encode('{"discarded_events":[{"quantity":2},{"quantity":0}]}'),
        },
        {
          header: { type: "client_report" },
          payload: encoder.encode(
            '{"discarded_events":[{"reason":"queue_overflow","category":"error","quantity":3}]}',
          ),
        },
      ],
    }

    assert.deepStrictEqual(readClientReports(envelope), [
      { category: "transaction", outcome: "client_discard", reason: Option.none(), quantity: 2 },
      {
        category: "error",
        outcome: "client_discard",
        reason: Option.some("queue_overflow"),
        quantity: 3,
      },
    ])
  })

  it.prop(
    "随机字节与混合 quantity 不影响独立合法报告，合法记录不丢失且映射正确",
    {
      discarded: Schema.Array(DiscardedEventInputSchema).check(Schema.isMaxLength(8)),
      garbage: RandomBytesSchema,
    },
    ({ discarded, garbage }) => {
      const garbageItem = {
        header: { type: "client_report" },
        payload: Uint8Array.from(garbage),
      }
      const envelope: Envelope = {
        header: {},
        items: [
          garbageItem,
          {
            header: { type: "client_report" },
            payload: encoder.encode(JSON.stringify({ discarded_events: discarded })),
          },
          {
            header: { type: "client_report" },
            payload: encoder.encode('{"discarded_events":[{"category":"error","quantity":1}]}'),
          },
        ],
      }

      const expectedDiscarded = discarded.some(
        (record) => record.quantity !== undefined && record.quantity <= 0,
      )
        ? []
        : discarded.map<OutcomeRecord>((record) => ({
            category:
              DATA_CATEGORY_VALUES.find((category) => category === record.category) ?? "error",
            outcome: "client_discard",
            reason: Option.fromUndefinedOr(record.reason),
            quantity: record.quantity ?? 1,
          }))
      const reports = readClientReports(envelope)
      assert.deepStrictEqual(reports, [
        ...readClientReports({ header: {}, items: [garbageItem] }),
        ...expectedDiscarded,
        { category: "error", outcome: "client_discard", reason: Option.none(), quantity: 1 },
      ])
      for (const report of reports) {
        assert.strictEqual(report.outcome, "client_discard")
        assert.isAbove(report.quantity, 0)
        assert.isTrue(Number.isSafeInteger(report.quantity))
      }
    },
  )
})
