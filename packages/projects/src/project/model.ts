import { Schema, Struct } from "effect"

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

export const INBOUND_FILTER_BOOLEAN_KEYS = [
  "localhost",
  "browserExtensions",
  "webCrawlers",
] as const
export const INBOUND_FILTER_PATTERN_KEYS = [
  "errorMessages",
  "releases",
  "clientIps",
  "ignoreTransactions",
] as const
export const INBOUND_FILTER_KEYS = [
  ...INBOUND_FILTER_BOOLEAN_KEYS,
  ...INBOUND_FILTER_PATTERN_KEYS,
] as const
type InboundFilterKey = (typeof INBOUND_FILTER_KEYS)[number]

export const INBOUND_FILTER_COLUMNS = {
  localhost: "filterLocalhost",
  browserExtensions: "filterBrowserExtensions",
  webCrawlers: "filterWebCrawlers",
  errorMessages: "filteredErrorMessages",
  releases: "filteredReleases",
  clientIps: "filteredIps",
  ignoreTransactions: "filteredTransactions",
} as const satisfies Record<InboundFilterKey, string>

export const InboundFiltersSchema = Schema.Struct({
  localhost: Schema.Boolean,
  browserExtensions: Schema.Boolean,
  webCrawlers: Schema.Boolean,
  errorMessages: FilterPatternListSchema,
  releases: FilterPatternListSchema,
  clientIps: FilterPatternListSchema,
  ignoreTransactions: FilterPatternListSchema,
}).annotate({
  identifier: "InboundFilters",
  title: "入站过滤配置",
  description: "项目的入站事件过滤规则",
})
export type InboundFilters = typeof InboundFiltersSchema.Type

export const InboundFiltersPatchSchema = InboundFiltersSchema.mapFields(
  Struct.map(Schema.optionalKey),
).annotate({
  identifier: "InboundFiltersPatch",
  title: "入站过滤补丁",
  description: "项目入站过滤规则的部分更新",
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
}).annotate({
  identifier: "ProjectProfile",
  title: "项目档案",
  description: "项目的基本标识与平台信息",
})
export type ProjectProfile = typeof ProjectProfileSchema.Type

export const ProjectConfigSchema = Schema.Struct({
  revision: Schema.Int.check(Schema.isGreaterThan(0)),
  projectRoot: optionalString,
  eventQuotaPerHour: Schema.OptionFromNullOr(Schema.Int.check(Schema.isGreaterThan(0))),
  transactionQuotaPerHour: Schema.OptionFromNullOr(Schema.Int.check(Schema.isGreaterThan(0))),
  allowedDomains: FilterPatternListSchema,
  filters: InboundFiltersSchema,
}).annotate({
  identifier: "ProjectConfig",
  title: "项目配置",
  description: "项目的配额、来源与过滤配置",
})
export type ProjectConfig = typeof ProjectConfigSchema.Type

const projectTeamIds = Schema.Array(TeamIdSchema)

export const ProjectSummarySchema = Schema.Struct({
  ...ProjectProfileSchema.fields,
  teamIds: projectTeamIds,
}).annotate({ identifier: "ProjectSummary", title: "项目摘要", description: "项目档案与所属团队" })
export type ProjectSummary = typeof ProjectSummarySchema.Type

export const ProjectDescriptorSchema = ProjectSummarySchema.mapFields((fields) =>
  Struct.omit(fields, ["platform"]),
).annotate({
  identifier: "ProjectDescriptor",
  title: "项目描述符",
  description: "项目归属组织与团队信息",
})
export type ProjectDescriptor = typeof ProjectDescriptorSchema.Type

export const CreateProjectInputSchema = Schema.Struct({
  ...Struct.pick(ProjectProfileSchema.fields, ["organizationId", "slug", "platform"]),
  teamIds: projectTeamIds.check(Schema.isBetweenLength(1, MAX_PROJECT_TEAMS)),
}).annotate({ identifier: "CreateProjectInput", title: "创建项目", description: "项目创建载荷" })
export type CreateProjectInput = typeof CreateProjectInputSchema.Type
