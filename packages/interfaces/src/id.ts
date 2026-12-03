import { Schema } from "effect"

export const ProjectIdSchema = Schema.NonEmptyString.pipe(Schema.brand("ProjectId"))

export type ProjectId = typeof ProjectIdSchema.Type

export const EventIdSchema = Schema.String.check(Schema.isPattern(/^[0-9a-f]{32}$/u)).pipe(
  Schema.brand("EventId"),
)

export type EventId = typeof EventIdSchema.Type

export const IssueIdSchema = Schema.String.check(Schema.isUUID()).pipe(Schema.brand("IssueId"))

export type IssueId = typeof IssueIdSchema.Type

export const RowIdSchema = Schema.String.check(Schema.isUUID())

export type RowId = typeof RowIdSchema.Type
