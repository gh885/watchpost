import { type Option, Schema } from "effect"

const RowIdSchema = Schema.String.check(Schema.isUUID())

const TimestampMillisSchema = Schema.Int.check(
  Schema.isBetween({ minimum: 0, maximum: 253402300799000 }),
)

export const CursorSchema = Schema.StringFromBase64Url.pipe(
  Schema.decodeTo(
    Schema.fromJsonString(
      Schema.Struct({
        timestamp: TimestampMillisSchema,
        id: RowIdSchema,
        count: Schema.optionalKey(Schema.Int),
      }),
    ),
  ),
)

export type Cursor = typeof CursorSchema.Type
export type Page<A> = { readonly items: readonly A[]; readonly nextCursor: Option.Option<Cursor> }
