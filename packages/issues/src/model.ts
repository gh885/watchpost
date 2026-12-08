import { Schema } from "effect"

export const IssueIdSchema = Schema.String.check(Schema.isUUID()).pipe(Schema.brand("IssueId"))

export type IssueId = typeof IssueIdSchema.Type
