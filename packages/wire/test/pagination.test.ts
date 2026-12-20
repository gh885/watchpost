import { assert, describe, it } from "@effect/vitest"
import { Effect, Exit, Schema } from "effect"

import { CursorSchema, IssueActivityCursorSchema } from "../src/pagination.ts"

const MAX_TIMESTAMP_MILLIS = 253402300799000

const encodeBase64UrlJson = (value: unknown): string =>
  Buffer.from(JSON.stringify(value)).toString("base64url")

const OutOfRangeTimestampSchema = Schema.Union([
  Schema.Int.check(Schema.isBetween({ minimum: -1_000_000, maximum: -1 })),
  Schema.Int.check(
    Schema.isBetween({ minimum: MAX_TIMESTAMP_MILLIS + 1, maximum: MAX_TIMESTAMP_MILLIS + 10_000 }),
  ),
])

const NonUuidSchema = Schema.String.check(Schema.isPattern(/^[a-z0-9_-]{0,30}$/u))

const NegativeIntSchema = Schema.Int.check(Schema.isBetween({ minimum: -1_000_000, maximum: -1 }))

const ValidTimestampSchema = Schema.Int.check(
  Schema.isBetween({ minimum: 0, maximum: MAX_TIMESTAMP_MILLIS }),
)

describe("CursorSchema", () => {
  it.effect.prop("合法游标编解码往返不丢失字段", [CursorSchema], ([cursor]) =>
    Effect.gen(function* () {
      const encoded = yield* Schema.encodeEffect(CursorSchema)(cursor)
      const decoded = yield* Schema.decodeEffect(CursorSchema)(encoded)
      assert.deepStrictEqual(decoded, cursor)
    }),
  )

  it.effect.prop("任意字符串解码要么拒绝要么可稳定往返", [Schema.String], ([raw]) =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(Schema.decodeEffect(CursorSchema)(raw))
      if (Exit.isSuccess(exit)) {
        const reencoded = yield* Schema.encodeEffect(CursorSchema)(exit.value)
        const roundtripped = yield* Schema.decodeEffect(CursorSchema)(reencoded)
        assert.deepStrictEqual(roundtripped, exit.value)
      }
    }),
  )

  it.effect.prop(
    "越界时间戳、非 UUID 行 ID 或非整数 count 必解码失败",
    [OutOfRangeTimestampSchema, NonUuidSchema, ValidTimestampSchema],
    ([badTimestamp, badId, validTimestamp]) =>
      Effect.gen(function* () {
        const validId = "019845e1-682f-4b02-a706-3b2422d13aec"
        const badTsExit = yield* Effect.exit(
          Schema.decodeEffect(CursorSchema)(
            encodeBase64UrlJson({ timestamp: badTimestamp, id: validId }),
          ),
        )
        const badIdExit = yield* Effect.exit(
          Schema.decodeEffect(CursorSchema)(
            encodeBase64UrlJson({ timestamp: validTimestamp, id: badId }),
          ),
        )
        const badCountExit = yield* Effect.exit(
          Schema.decodeEffect(CursorSchema)(
            encodeBase64UrlJson({ timestamp: validTimestamp, id: validId, count: 1.5 }),
          ),
        )
        assert.isTrue(Exit.isFailure(badTsExit))
        assert.isTrue(Exit.isFailure(badIdExit))
        assert.isTrue(Exit.isFailure(badCountExit))
      }),
  )
})

describe("IssueActivityCursorSchema", () => {
  it.effect.prop("合法活动游标编解码往返不丢失字段", [IssueActivityCursorSchema], ([cursor]) =>
    Effect.gen(function* () {
      const encoded = yield* Schema.encodeEffect(IssueActivityCursorSchema)(cursor)
      const decoded = yield* Schema.decodeEffect(IssueActivityCursorSchema)(encoded)
      assert.deepStrictEqual(decoded, cursor)
    }),
  )

  it.effect.prop("任意字符串解码要么拒绝要么可稳定往返", [Schema.String], ([raw]) =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(Schema.decodeEffect(IssueActivityCursorSchema)(raw))
      if (Exit.isSuccess(exit)) {
        const reencoded = yield* Schema.encodeEffect(IssueActivityCursorSchema)(exit.value)
        const roundtripped = yield* Schema.decodeEffect(IssueActivityCursorSchema)(reencoded)
        assert.deepStrictEqual(roundtripped, exit.value)
      }
    }),
  )

  it.effect.prop(
    "越界时间戳或负数 actionId 必解码失败",
    [OutOfRangeTimestampSchema, NegativeIntSchema, ValidTimestampSchema],
    ([badTimestamp, badActionId, validTimestamp]) =>
      Effect.gen(function* () {
        const badTsExit = yield* Effect.exit(
          Schema.decodeEffect(IssueActivityCursorSchema)(
            encodeBase64UrlJson({ timestamp: badTimestamp, actionId: 1 }),
          ),
        )
        const badActionExit = yield* Effect.exit(
          Schema.decodeEffect(IssueActivityCursorSchema)(
            encodeBase64UrlJson({ timestamp: validTimestamp, actionId: badActionId }),
          ),
        )
        assert.isTrue(Exit.isFailure(badTsExit))
        assert.isTrue(Exit.isFailure(badActionExit))
      }),
  )
})
