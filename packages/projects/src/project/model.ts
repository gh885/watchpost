import { Schema } from "effect"

const optionalString = Schema.OptionFromNullOr(Schema.String)

export const ProjectIdSchema = Schema.NonEmptyString.pipe(Schema.brand("ProjectId"))
export type ProjectId = typeof ProjectIdSchema.Type

export const OrganizationIdSchema = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand("OrganizationId"),
)
export type OrganizationId = typeof OrganizationIdSchema.Type

export const TeamIdSchema = Schema.String.check(Schema.isUUID()).pipe(Schema.brand("TeamId"))
export type TeamId = typeof TeamIdSchema.Type

export const MAX_SLUG_LENGTH = 50
export const MAX_PROJECT_TEAMS = 50
export const MAX_FILTER_PATTERNS = 100
export const MAX_FILTER_PATTERN_LENGTH = 256

const FilterPatternSchema = Schema.String.check(
  Schema.isMinLength(1),
  Schema.isMaxLength(MAX_FILTER_PATTERN_LENGTH),
  Schema.isPattern(/^[^\r\n]+$/u),
)

export const FilterPatternListSchema = Schema.Array(FilterPatternSchema).check(
  Schema.isMaxLength(MAX_FILTER_PATTERNS),
)

export const InboundFiltersSchema = Schema.Struct({
  localhost: Schema.Boolean,
  browserExtensions: Schema.Boolean,
  webCrawlers: Schema.Boolean,
  errorMessages: FilterPatternListSchema,
  releases: FilterPatternListSchema,
  clientIps: FilterPatternListSchema,
  ignoreTransactions: FilterPatternListSchema,
})
export type InboundFilters = typeof InboundFiltersSchema.Type

export const InboundFiltersPatchSchema = Schema.Struct({
  localhost: Schema.optionalKey(Schema.Boolean),
  browserExtensions: Schema.optionalKey(Schema.Boolean),
  webCrawlers: Schema.optionalKey(Schema.Boolean),
  errorMessages: Schema.optionalKey(FilterPatternListSchema),
  releases: Schema.optionalKey(FilterPatternListSchema),
  clientIps: Schema.optionalKey(FilterPatternListSchema),
  ignoreTransactions: Schema.optionalKey(FilterPatternListSchema),
})
export type InboundFiltersPatch = typeof InboundFiltersPatchSchema.Type

export const SlugSchema = Schema.String.check(
  Schema.isMaxLength(MAX_SLUG_LENGTH),
  Schema.isPattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u),
)
export type Slug = typeof SlugSchema.Type

export const ProjectProfileSchema = Schema.Struct({
  projectId: ProjectIdSchema,
  organizationId: OrganizationIdSchema,
  slug: SlugSchema,
  platform: optionalString,
})
export type ProjectProfile = typeof ProjectProfileSchema.Type

export const ProjectConfigSchema = Schema.Struct({
  revision: Schema.Int.check(Schema.isGreaterThan(0)),
  projectRoot: optionalString,
  eventQuotaPerHour: Schema.OptionFromNullOr(Schema.Int.check(Schema.isGreaterThan(0))),
  transactionQuotaPerHour: Schema.OptionFromNullOr(Schema.Int.check(Schema.isGreaterThan(0))),
  allowedDomains: FilterPatternListSchema,
  filters: InboundFiltersSchema,
})
export type ProjectConfig = typeof ProjectConfigSchema.Type

export const ProjectDescriptorSchema = Schema.Struct({
  projectId: ProjectIdSchema,
  organizationId: OrganizationIdSchema,
  slug: SlugSchema,
  teamIds: Schema.Array(TeamIdSchema),
})
export type ProjectDescriptor = typeof ProjectDescriptorSchema.Type

export const ProjectSummarySchema = Schema.Struct({
  ...ProjectProfileSchema.fields,
  teamIds: Schema.Array(TeamIdSchema),
})
export type ProjectSummary = typeof ProjectSummarySchema.Type

export const CreateProjectInputSchema = Schema.Struct({
  organizationId: OrganizationIdSchema,
  slug: SlugSchema,
  platform: optionalString,
  teamIds: Schema.Array(TeamIdSchema).check(Schema.isBetweenLength(1, MAX_PROJECT_TEAMS)),
})
export type CreateProjectInput = typeof CreateProjectInputSchema.Type
