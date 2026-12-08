import { OrganizationIdSchema, ProjectIdSchema, SlugSchema } from "@watchpost/projects/model"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"
import { CorruptData, Forbidden, NotFound, ServiceUnavailable, Unauthenticated } from "./problem.ts"

export const projectsGroup = HttpApiGroup.make("projects").add(
  HttpApiEndpoint.get("listProjects", "/api/projects", {
    query: Schema.Struct({ organizationId: OrganizationIdSchema }),
    success: Schema.Struct({
      projects: Schema.Array(
        Schema.Struct({
          projectId: ProjectIdSchema,
          organizationId: OrganizationIdSchema,
          slug: SlugSchema,
          platform: Schema.OptionFromNullOr(Schema.String),
          canWrite: Schema.Boolean,
        }),
      ),
    }),
    error: [Unauthenticated, Forbidden, NotFound, CorruptData, ServiceUnavailable],
  }),
)
