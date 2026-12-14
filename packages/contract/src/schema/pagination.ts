import { Schema } from "effect"

import { CursorSchema } from "./vocabulary.ts"

export const PAGE_LIMIT_MAX = 200

export const PageLimitSchema = Schema.Int.check(
  Schema.isBetween({ minimum: 1, maximum: PAGE_LIMIT_MAX }),
)

export const NextCursorSchema = Schema.OptionFromNullOr(CursorSchema)
