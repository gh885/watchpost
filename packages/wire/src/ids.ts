import { Schema } from "effect"

export const ProjectIdSchema = Schema.NonEmptyString.pipe(Schema.brand("ProjectId"))
export type ProjectId = typeof ProjectIdSchema.Type

export const OrganizationIdSchema = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand("OrganizationId"),
)
export type OrganizationId = typeof OrganizationIdSchema.Type

export const TeamIdSchema = Schema.String.check(Schema.isUUID()).pipe(Schema.brand("TeamId"))
export type TeamId = typeof TeamIdSchema.Type

export const IssueIdSchema = Schema.String.check(Schema.isUUID()).pipe(Schema.brand("IssueId"))
export type IssueId = typeof IssueIdSchema.Type

export const MAX_SLUG_LENGTH = 50

export const SlugSchema = Schema.String.check(
  Schema.isMaxLength(MAX_SLUG_LENGTH),
  Schema.isPattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u),
)
export type Slug = typeof SlugSchema.Type
