import { Schema } from "effect"
import { TimestampMillisSchema } from "./event.ts"
import { RowIdSchema } from "./id.ts"

export const CursorSchema = Schema.StringFromBase64Url.pipe(
  Schema.decodeTo(
    Schema.fromJsonString(
      Schema.Struct({
        timestamp: TimestampMillisSchema,
        id: RowIdSchema,
        count: Schema.optional(Schema.Int),
      }),
    ),
  ),
)

export type Cursor = typeof CursorSchema.Type
export type Page<A> = { readonly items: ReadonlyArray<A>; readonly nextCursor: Cursor | undefined }
