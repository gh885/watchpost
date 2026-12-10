import { OrganizationIdSchema, ProjectIdSchema, SlugSchema } from "@watchpost/projects/model"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"
import { CorruptData, Forbidden, NotFound, ServiceUnavailable, Unauthenticated } from "./problem.ts"

const ProjectSchema = Schema.Struct({
  projectId: ProjectIdSchema,
  organizationId: OrganizationIdSchema,
  slug: SlugSchema,
  platform: Schema.OptionFromNullOr(Schema.String),
  canWrite: Schema.Boolean,
})

export type Project = typeof ProjectSchema.Type

const query = Schema.Struct({ organizationId: OrganizationIdSchema })

export type ListProjectsArgs = { readonly query: typeof query.Type }

export const projectsGroup = HttpApiGroup.make("projects").add(
  HttpApiEndpoint.get("listProjects", "/api/projects", {
    query,
    success: Schema.Struct({ projects: Schema.Array(ProjectSchema) }),
    error: [Unauthenticated, Forbidden, NotFound, CorruptData, ServiceUnavailable],
  }),
)
