import { membershipStoreLayer } from "@watchpost/identity/db"
import { requireOrganizationTeams } from "@watchpost/identity/service"
import {
  OrganizationIdSchema,
  ProjectIdSchema,
  SlugSchema,
  TeamIdSchema,
} from "@watchpost/projects"
import { provisionProject } from "@watchpost/projects/db"
import { Effect, Layer, Schema } from "effect"
import { Argument, Command, Flag } from "effect/cli"
import { SecureRandom } from "effect/crypto"

import { decodeCsv, logJson, runCli } from "../cli.ts"

const print = logJson(Schema.Struct({ projectId: ProjectIdSchema, publicKey: Schema.String }))

runCli(
  Command.make(
    "provision-project",
    {
      projectId: Argument.String("project-id").pipe(Argument.withSchema(ProjectIdSchema)),
      organizationId: Flag.String("organization").pipe(Flag.withSchema(OrganizationIdSchema)),
      slug: Flag.String("slug").pipe(Flag.withSchema(SlugSchema)),
      teams: Flag.String("teams").pipe(Flag.withSchema(Schema.String)),
      platform: Flag.String("platform").pipe(Flag.withSchema(Schema.NonEmptyString), Flag.optional),
      projectRoot: Flag.String("project-root").pipe(Flag.optional),
    },
    Effect.fn("ops.provisionProject")(function* ({ teams, ...rest }) {
      const teamIds = yield* decodeCsv(TeamIdSchema, teams)
      yield* requireOrganizationTeams(rest.organizationId, teamIds).pipe(Effect.orDie)
      const provisioned = yield* provisionProject({ ...rest, teamIds }).pipe(Effect.orDie)
      return yield* print(provisioned)
    }),
  ),
  Layer.mergeAll(SecureRandom.layerWebCrypto, membershipStoreLayer),
)
