import { Schema } from "effect"

export const RowIdSchema = Schema.String.check(Schema.isUUID())

export type RowId = typeof RowIdSchema.Type
