import { assert, describe, it } from "@effect/vitest"
import { Effect, Exit, Schema } from "effect"

import { CursorSchema } from "../src/pagination.ts"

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

  it.effect("越界时间戳与非 UUID 行 ID 解码失败", () =>
    Effect.gen(function* () {
      const badTimestamp = Buffer.from(
        '{"timestamp":-1,"id":"019845e1-682f-4b02-a706-3b2422d13aec"}',
      ).toString("base64url")
      const badId = Buffer.from('{"timestamp":1000,"id":"not-a-uuid"}').toString("base64url")

      const timestampExit = yield* Effect.exit(Schema.decodeEffect(CursorSchema)(badTimestamp))
      const idExit = yield* Effect.exit(Schema.decodeEffect(CursorSchema)(badId))

      assert.isTrue(Exit.isFailure(timestampExit))
      assert.isTrue(Exit.isFailure(idExit))
    }),
  )
})
