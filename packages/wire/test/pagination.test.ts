import { assert, describe, it } from "@effect/vitest"
import { Option, Schema } from "effect"

import { CursorSchema, IssueActivityCursorSchema } from "../src/index.ts"

const MAX_TIMESTAMP_MILLIS = 253402300799000
const VALID_ID = "019845e1-682f-4b02-a706-3b2422d13aec"

const encodeBase64UrlJson = (value: unknown): string =>
  Buffer.from(JSON.stringify(value)).toString("base64url")

const decodeCursor = Schema.decodeUnknownOption(CursorSchema)
const encodeCursor = (cursor: typeof CursorSchema.Type) =>
  Option.getOrThrow(Schema.encodeOption(CursorSchema)(cursor))
const decodeActivityCursor = Schema.decodeUnknownOption(IssueActivityCursorSchema)
const encodeActivityCursor = (cursor: typeof IssueActivityCursorSchema.Type) =>
  Option.getOrThrow(Schema.encodeOption(IssueActivityCursorSchema)(cursor))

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

describe("游标编解码", () => {
  it("合法 Cursor 编解码字段不变", () => {
    const cursor: typeof CursorSchema.Type = {
      timestamp: 1_700_000_000_000,
      id: VALID_ID,
      count: 42,
    }
    assert.deepStrictEqual(decodeCursor(encodeCursor(cursor)), Option.some(cursor))
  })

  it("合法活动游标编解码字段不变", () => {
    const cursor: typeof IssueActivityCursorSchema.Type = {
      timestamp: 1_700_000_000_000,
      actionId: 7,
    }
    assert.deepStrictEqual(decodeActivityCursor(encodeActivityCursor(cursor)), Option.some(cursor))
  })

  it("时间戳边界：最大合法值通过，越界被拒绝", () => {
    assert.isTrue(Option.isNone(decodeCursor(encodeBase64UrlJson({ timestamp: -1, id: VALID_ID }))))
    assert.isTrue(
      Option.isNone(
        decodeCursor(encodeBase64UrlJson({ timestamp: MAX_TIMESTAMP_MILLIS + 1, id: VALID_ID })),
      ),
    )
    assert.isTrue(
      Option.isSome(
        decodeCursor(encodeBase64UrlJson({ timestamp: MAX_TIMESTAMP_MILLIS, id: VALID_ID })),
      ),
    )
  })

  it("行 ID 非 UUID 被拒绝", () => {
    assert.isTrue(
      Option.isNone(
        decodeCursor(encodeBase64UrlJson({ timestamp: 1_700_000_000_000, id: "not-a-uuid" })),
      ),
    )
  })

  it("非整数 count 被拒绝", () => {
    assert.isTrue(
      Option.isNone(
        decodeCursor(
          encodeBase64UrlJson({ timestamp: 1_700_000_000_000, id: VALID_ID, count: 1.5 }),
        ),
      ),
    )
  })

  it("负数 actionId 被拒绝", () => {
    assert.isTrue(
      Option.isNone(
        decodeActivityCursor(encodeBase64UrlJson({ timestamp: 1_700_000_000_000, actionId: -1 })),
      ),
    )
  })
})

describe("游标校验不变量", () => {
  it.prop(
    "合法游标编解码往返不丢失字段",
    { cursor: CursorSchema, activity: IssueActivityCursorSchema },
    ({ cursor, activity }) => {
      assert.deepStrictEqual(decodeCursor(encodeCursor(cursor)), Option.some(cursor))
      assert.deepStrictEqual(
        decodeActivityCursor(encodeActivityCursor(activity)),
        Option.some(activity),
      )
    },
  )

  it.prop("越界时间戳被拒绝", { badTimestamp: OutOfRangeTimestampSchema }, ({ badTimestamp }) => {
    assert.isTrue(
      Option.isNone(decodeCursor(encodeBase64UrlJson({ timestamp: badTimestamp, id: VALID_ID }))),
      `timestamp=${badTimestamp}`,
    )
    assert.isTrue(
      Option.isNone(
        decodeActivityCursor(encodeBase64UrlJson({ timestamp: badTimestamp, actionId: 1 })),
      ),
      `activity timestamp=${badTimestamp}`,
    )
  })

  it.prop(
    "非 UUID 行 ID 被拒绝",
    { badId: NonUuidSchema, validTimestamp: ValidTimestampSchema },
    ({ badId, validTimestamp }) => {
      assert.isTrue(
        Option.isNone(decodeCursor(encodeBase64UrlJson({ timestamp: validTimestamp, id: badId }))),
        `id=${JSON.stringify(badId)}`,
      )
    },
  )

  it.prop(
    "负数 actionId 被拒绝",
    { badActionId: NegativeIntSchema, validTimestamp: ValidTimestampSchema },
    ({ badActionId, validTimestamp }) => {
      assert.isTrue(
        Option.isNone(
          decodeActivityCursor(
            encodeBase64UrlJson({ timestamp: validTimestamp, actionId: badActionId }),
          ),
        ),
        `actionId=${badActionId}`,
      )
    },
  )
})
