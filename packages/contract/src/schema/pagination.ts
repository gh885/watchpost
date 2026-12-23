import { CursorSchema } from "@watchpost/wire"
import { Duration, Record, Schema } from "effect"

export const MAX_PAGE_LIMIT = 200
export const MAX_PAGE_OFFSET = 10_000
export const MAX_FILTER_LIST = 50
export const MAX_PROJECT_FILTER = 200

const MAX_RECENT_LIMIT = 100
const MIN_INTERVAL_SECONDS = Duration.toSeconds(Duration.minutes(1))
const MAX_INTERVAL_SECONDS = Duration.toSeconds(Duration.days(1))

export const PageLimitSchema = Schema.Int.check(
  Schema.isBetween({ minimum: 1, maximum: MAX_PAGE_LIMIT }),
)

export const PageOffsetSchema = Schema.Int.check(
  Schema.isBetween({ minimum: 0, maximum: MAX_PAGE_OFFSET }),
)

export const RecentLimitSchema = Schema.Int.check(
  Schema.isBetween({ minimum: 1, maximum: MAX_RECENT_LIMIT }),
)

export const IntervalSecondsSchema = Schema.Int.check(
  Schema.isBetween({ minimum: MIN_INTERVAL_SECONDS, maximum: MAX_INTERVAL_SECONDS }),
)

const NextCursorSchema = Schema.OptionFromNullOr(CursorSchema)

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
