import { type Option, Schema } from "effect"

export {
  IssueIdSchema,
  MAX_SLUG_LENGTH,
  OrganizationIdSchema,
  ProjectIdSchema,
  SlugSchema,
  TeamIdSchema,
  type IssueId,
  type OrganizationId,
  type ProjectId,
  type Slug,
  type TeamId,
} from "./ids.ts"

export const MAX_PAGE_OFFSET = 10_000

const RowIdSchema = Schema.String.check(Schema.isUUID())

const TimestampMillisSchema = Schema.Int.check(
  Schema.isBetween({ minimum: 0, maximum: 253402300799000 }),
)

export const CursorPositionSchema = Schema.Struct({
  timestamp: TimestampMillisSchema,
  id: RowIdSchema,
})

export const CursorSchema = Schema.StringFromBase64Url.pipe(
  Schema.decodeTo(
    Schema.fromJsonString(
      Schema.Struct({
        ...CursorPositionSchema.fields,
        count: Schema.optionalKey(Schema.Int),
      }),
    ),
  ),
)

export type Cursor = typeof CursorSchema.Type

export const IssueActivityCursorSchema = Schema.StringFromBase64Url.pipe(
  Schema.decodeTo(
    Schema.fromJsonString(
      Schema.Struct({
        timestamp: TimestampMillisSchema,
        actionId: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
      }),
    ),
  ),
)

export type IssueActivityCursor = typeof IssueActivityCursorSchema.Type
export type Page<A, C = Cursor> = {
  readonly items: readonly A[]
  readonly nextCursor: Option.Option<C>
}
