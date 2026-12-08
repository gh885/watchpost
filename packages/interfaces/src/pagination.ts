import { type Option, Schema } from "effect"
import { TimestampMillisSchema } from "./event.ts"
import { RowIdSchema } from "./id.ts"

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
