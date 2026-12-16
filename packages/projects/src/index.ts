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

export const SlugSchema = Schema.String.check(
  Schema.isMaxLength(50),
  Schema.isPattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u),
)
export type Slug = typeof SlugSchema.Type

export const ProjectSlugSchema = SlugSchema
export type ProjectSlug = Slug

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
})
export type ProjectConfig = typeof ProjectConfigSchema.Type

export const ProjectDescriptorSchema = Schema.Struct({
  projectId: ProjectIdSchema,
  organizationId: OrganizationIdSchema,
  teamIds: Schema.Array(TeamIdSchema),
})
export type ProjectDescriptor = typeof ProjectDescriptorSchema.Type

export const ProjectSummarySchema = Schema.Struct({
  ...ProjectProfileSchema.fields,
  teamIds: Schema.Array(TeamIdSchema),
})
export type ProjectSummary = typeof ProjectSummarySchema.Type

export const profileOf = (summary: ProjectSummary): ProjectProfile => {
  const { teamIds: _teamIds, ...profile } = summary
  return profile
}

export const CreateProjectInputSchema = Schema.Struct({
  organizationId: OrganizationIdSchema,
  slug: SlugSchema,
  platform: optionalString,
  teamIds: Schema.Array(TeamIdSchema).check(Schema.isBetweenLength(1, 50)),
})
export type CreateProjectInput = typeof CreateProjectInputSchema.Type

export const PublicKeySchema = Schema.String.check(
  Schema.isPattern(/^[0-9a-f]{32}$/u),
  Schema.isMaxLength(32),
)

export const ProjectKeySchema = Schema.Struct({
  publicKey: PublicKeySchema,
  projectId: ProjectIdSchema,
  name: optionalString,
  enabled: Schema.Boolean,
  createdAt: Schema.Finite.check(Schema.isGreaterThan(0)),
  dsn: Schema.String,
})
export type ProjectKey = typeof ProjectKeySchema.Type

export const dsnOf = (
  ingestUrl: string,
  key: Pick<ProjectKey, "projectId" | "publicKey">,
): string => {
  const url = new URL(ingestUrl)
  const path = url.pathname.replace(/\/+$/u, "")
  return `${url.protocol}//${key.publicKey}@${url.host}${path}/${key.projectId}`
}
