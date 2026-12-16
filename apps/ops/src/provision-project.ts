import { organizationTeamIds } from "@watchpost/identity/db"
import {
  OrganizationIdSchema,
  ProjectIdSchema,
  ProjectSlugSchema,
  TeamIdSchema,
} from "@watchpost/projects"
import { provisionProject } from "@watchpost/projects/db"
import { Effect, Schema } from "effect"
import { Argument, Command, Flag } from "effect/cli"
import { SecureRandom } from "effect/crypto"

import { decodeCsv, logJson, runCli } from "./cli.ts"

const print = logJson(Schema.Struct({ projectId: ProjectIdSchema, publicKey: Schema.String }))

runCli(
  Command.make(
    "provision-project",
    {
      projectId: Argument.String("project-id").pipe(Argument.withSchema(ProjectIdSchema)),
      organizationId: Flag.String("organization").pipe(Flag.withSchema(OrganizationIdSchema)),
      slug: Flag.String("slug").pipe(Flag.withSchema(ProjectSlugSchema)),
      teams: Flag.String("teams").pipe(Flag.withSchema(Schema.String)),
      projectRoot: Flag.String("project-root").pipe(Flag.optional),
    },
    Effect.fn("ops.provisionProject")(function* ({ teams, ...rest }) {
      const teamIds = yield* decodeCsv(TeamIdSchema, teams)
      const allowedTeams = yield* organizationTeamIds(rest.organizationId).pipe(Effect.orDie)
      const missing = teamIds.filter((teamId) => !allowedTeams.has(teamId))
      if (missing.length > 0) return yield* Effect.die(`team 不属于组织: ${missing.join(", ")}`)
      const provisioned = yield* provisionProject({ ...rest, teamIds }).pipe(Effect.orDie)
      return yield* print(provisioned)
    }),
  ),
  SecureRandom.layerWebCrypto,
)
