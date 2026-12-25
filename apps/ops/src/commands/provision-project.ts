import { requireOrganizationTeams } from "@watchpost/identity/service"
import {
  OrganizationIdSchema,
  ProjectIdSchema,
  SlugSchema,
  TeamIdSchema,
  type OrganizationId,
  type ProjectId,
  type Slug,
} from "@watchpost/projects"
import { provisionProject } from "@watchpost/projects/db"
import { Effect, Schema, type Option } from "effect"
import { Argument, Command, Flag } from "effect/cli"

import { decodeCsv, printJson, withCliError } from "../cli.ts"

const print = printJson(Schema.Struct({ projectId: ProjectIdSchema, publicKey: Schema.String }))

type ProvisionProjectFlags = {
  readonly projectId: ProjectId
  readonly organizationId: OrganizationId
  readonly slug: Slug
  readonly teams: string
  readonly platform: Option.Option<string>
  readonly projectRoot: Option.Option<string>
}

const run = Effect.fn("ops.provisionProject")(function* (input: ProvisionProjectFlags) {
  const teamIds = yield* decodeCsv(TeamIdSchema, input.teams, "--teams")
  yield* requireOrganizationTeams(input.organizationId, teamIds)
  const provisioned = yield* provisionProject({
    projectId: input.projectId,
    organizationId: input.organizationId,
    slug: input.slug,
    teamIds,
    platform: input.platform,
    projectRoot: input.projectRoot,
  })
  yield* print(provisioned)
})

export const provisionProjectCommand = Command.make(
  "provision-project",
  {
    projectId: Argument.String("project-id").pipe(Argument.withSchema(ProjectIdSchema)),
    organizationId: Flag.String("organization").pipe(Flag.withSchema(OrganizationIdSchema)),
    slug: Flag.String("slug").pipe(Flag.withSchema(SlugSchema)),
    teams: Flag.String("teams"),
    platform: Flag.String("platform").pipe(Flag.withSchema(Schema.NonEmptyString), Flag.optional),
    projectRoot: Flag.String("project-root").pipe(
      Flag.withSchema(Schema.NonEmptyString),
      Flag.optional,
    ),
  },
  (input) => withCliError(run(input)),
).pipe(Command.withDescription("创建项目并输出 publicKey"))
