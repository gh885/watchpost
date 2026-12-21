import { assert, describe, it } from "@effect/vitest"
import { Option, Schema } from "effect"

import { CursorSchema, IssueActivityCursorSchema } from "../src/pagination.ts"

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

describe("游标线格式编解码与边界约束", () => {
  it.prop(
    "CursorSchema 与 IssueActivityCursorSchema 合法游标编解码往返不丢失字段",
    { cursor: CursorSchema, activity: IssueActivityCursorSchema },
    ({ cursor, activity }) => {
      assert.deepStrictEqual(decodeCursor(encodeCursor(cursor)), Option.some(cursor))
      assert.deepStrictEqual(
        decodeActivityCursor(encodeActivityCursor(activity)),
        Option.some(activity),
      )
    },
  )

  it.prop(
    "CursorSchema 拒绝越界时间戳与非 UUID 行 ID",
    {
      badTimestamp: OutOfRangeTimestampSchema,
      badId: NonUuidSchema,
      validTimestamp: ValidTimestampSchema,
    },
    ({ badTimestamp, badId, validTimestamp }) => {
      assert.isTrue(
        Option.isNone(decodeCursor(encodeBase64UrlJson({ timestamp: badTimestamp, id: VALID_ID }))),
      )
      assert.isTrue(
        Option.isNone(decodeCursor(encodeBase64UrlJson({ timestamp: validTimestamp, id: badId }))),
      )
    },
  )

  it("CursorSchema 拒绝非整数 count", () => {
    assert.isTrue(
      Option.isNone(
        decodeCursor(
          encodeBase64UrlJson({ timestamp: 1_700_000_000_000, id: VALID_ID, count: 1.5 }),
        ),
      ),
    )
  })

  it.prop(
    "IssueActivityCursorSchema 拒绝越界时间戳与负数 actionId",
    {
      badTimestamp: OutOfRangeTimestampSchema,
      badActionId: NegativeIntSchema,
      validTimestamp: ValidTimestampSchema,
    },
    ({ badTimestamp, badActionId, validTimestamp }) => {
      assert.isTrue(
        Option.isNone(
          decodeActivityCursor(encodeBase64UrlJson({ timestamp: badTimestamp, actionId: 1 })),
        ),
      )
      assert.isTrue(
        Option.isNone(
          decodeActivityCursor(
            encodeBase64UrlJson({ timestamp: validTimestamp, actionId: badActionId }),
          ),
        ),
      )
    },
  )
})
