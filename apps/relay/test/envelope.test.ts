import { assert, describe, it } from "@effect/vitest"
import type { Envelope } from "@watchpost/envelope"
import { DATA_CATEGORY_VALUES } from "@watchpost/inbox"
import { Effect, Option, Result, Schema } from "effect"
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

const UnsupportedVersionSchema = Schema.Literals(["0", "5", "6", "8", "99", "v7", ""])

const ArbitraryHeaderSchema = Schema.String.check(Schema.isPattern(/^[\t\x20-\x7e]{0,120}$/u))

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

  it.effect.prop(
    "同时携带 query 与 x-sentry-auth 时，header 恒覆盖 query",
    {
      queryKey: SafeKeySchema,
      headerKey: SafeKeySchema,
      queryClient: SafeKeySchema,
      headerClient: SafeKeySchema,
    },
    ({ queryKey, headerKey, queryClient, headerClient }) =>
      Effect.gen(function* () {
        const url = `https://relay.example/api/1/envelope/?sentry_key=${encodeURIComponent(queryKey)}&sentry_client=${encodeURIComponent(queryClient)}&sentry_version=7`
        const auth = yield* readSentryAuth(
          makeRequest(url, {
            "x-sentry-auth": `Sentry sentry_key=${headerKey}, sentry_client=${headerClient}`,
          }),
        )
        assert.strictEqual(auth.sentry_key, headerKey)
        assert.strictEqual(auth.sentry_client, headerClient)
        assert.strictEqual(auth.sentry_version, "7")
      }),
  )

  it.effect.prop(
    "非协议版本 7 必返回 UnsupportedProtocolVersion",
    {
      key: SafeKeySchema,
      version: UnsupportedVersionSchema,
    },
    ({ key, version }) =>
      Effect.gen(function* () {
        const failure = yield* Effect.flip(
          readSentryAuth(
            makeRequest("https://relay.example/api/1/envelope/", {
              "x-sentry-auth": `Sentry sentry_key=${key}, sentry_version=${quoteAuthValue(version)}`,
            }),
          ),
        )
        assert.strictEqual(failure._tag, "UnsupportedProtocolVersion")
      }),
  )

  it.effect.prop(
    "任意随机 x-sentry-auth 字符串永不抛未捕获异常且满足协议约束",
    { rawHeader: ArbitraryHeaderSchema },
    ({ rawHeader }) =>
      Effect.gen(function* () {
        const outcome = yield* Effect.result(
          readSentryAuth(
            makeRequest("https://relay.example/api/1/envelope/", {
              "x-sentry-auth": rawHeader,
            }),
          ),
        )
        if (Result.isSuccess(outcome)) {
          assert.isTrue(
            outcome.success.sentry_version === undefined || outcome.success.sentry_version === "7",
          )
        } else {
          assert.include(
            ["UnauthenticatedError", "UnsupportedProtocolVersion"],
            outcome.failure._tag,
          )
        }
      }),
  )
})

describe("readClientReports 客户端丢弃报告容错与输出不变量", () => {
  it.prop(
    "混合合法、非法 quantity、未知 category 与坏字节的 envelope 永不抛错且输出满足领域不变量",
    {
      discarded: Schema.Array(DiscardedEventInputSchema).check(Schema.isMaxLength(8)),
      garbage: RandomBytesSchema,
    },
    ({ discarded, garbage }) => {
      const hasInvalidQuantity = discarded.some(
        (item) => item.quantity !== undefined && item.quantity <= 0,
      )
      const envelope: Envelope = {
        header: {},
        items: [
          {
            header: { type: "event" },
            payload: encoder.encode('{"event_id":"11111111111111111111111111111111"}'),
          },
          {
            header: { type: "client_report" },
            payload: Uint8Array.from(garbage),
          },
          {
            header: { type: "client_report" },
            payload: encoder.encode(JSON.stringify({ discarded_events: discarded })),
          },
        ],
      }

      const reports = readClientReports(envelope)
      if (!hasInvalidQuantity) {
        assert.isAtLeast(reports.length, discarded.length)
      }
      for (const report of reports) {
        assert.strictEqual(report.outcome, "client_discard")
        assert.isTrue(Option.isNone(report.eventId))
        assert.isAbove(report.quantity, 0)
        assert.isTrue(Number.isInteger(report.quantity))
      }
    },
  )
})
