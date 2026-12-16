import { CursorSchema } from "@watchpost/wire"
import { Record, Schema } from "effect"

export const PAGE_LIMIT_MAX = 200

export const PageLimitSchema = Schema.Int.check(
  Schema.isBetween({ minimum: 1, maximum: PAGE_LIMIT_MAX }),
)

export const NextCursorSchema = Schema.OptionFromNullOr(CursorSchema)

export const DeletedSchema = Schema.Struct({ deleted: Schema.Boolean })

export const UpdatedSchema = Schema.Struct({ updated: Schema.Int })

export const pageQueryFields = {
  limit: Schema.optionalKey(PageLimitSchema),
  cursor: Schema.optionalKey(CursorSchema),
}

export const SearchPageQuerySchema = Schema.Struct({
  query: Schema.optionalKey(Schema.String),
  ...pageQueryFields,
})

export const paginated = <const K extends string, S extends Schema.Top>(key: K, item: S) =>
  Schema.Struct({
    ...Record.singleton(key, Schema.Array(item)),
    nextCursor: NextCursorSchema,
  })
