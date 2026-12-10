import { OrganizationIdSchema, ProjectProfileSchema } from "@watchpost/projects/model"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"
import { CorruptData, Forbidden, NotFound, ServiceUnavailable, Unauthenticated } from "./problem.ts"

const ProjectListItemSchema = Schema.Struct({
  ...ProjectProfileSchema.fields,
  canWrite: Schema.Boolean,
})

export type ProjectListItem = typeof ProjectListItemSchema.Type

const query = Schema.Struct({ organizationId: OrganizationIdSchema })

export type ListProjectsArgs = { readonly query: typeof query.Type }

export const projectsGroup = HttpApiGroup.make("projects").add(
  HttpApiEndpoint.get("listProjects", "/api/projects", {
    query,
    success: Schema.Struct({ projects: Schema.Array(ProjectListItemSchema) }),
    error: [Unauthenticated, Forbidden, NotFound, CorruptData, ServiceUnavailable],
  }),
)
