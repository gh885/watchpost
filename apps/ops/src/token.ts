import { AuthScopeSchema } from "@watchpost/identity"
import { provisionToken } from "@watchpost/identity/db"
import { ProjectIdSchema, SlugSchema } from "@watchpost/projects"
import { Effect, Layer, Option, Schema } from "effect"
import { Argument, Command, Flag } from "effect/cli"
import { Digest, SecureRandom } from "effect/crypto"

import { decodeCsv, EmailSchema, logJson, runCli } from "./cli.ts"

const print = logJson(
  Schema.Struct({
    tokenId: Schema.String,
    scopes: Schema.Array(AuthScopeSchema),
    token: Schema.String,
  }),
)

runCli(
  Command.make(
    "issue-token",
    {
      name: Argument.String("name").pipe(
        Argument.withSchema(Schema.String.check(Schema.isMinLength(1))),
      ),
      email: Flag.String("email").pipe(Flag.withSchema(EmailSchema), Flag.optional),
      organization: Flag.String("organization").pipe(Flag.withSchema(SlugSchema), Flag.optional),
      scopes: Flag.String("scopes").pipe(Flag.withSchema(Schema.String)),
      projects: Flag.String("projects").pipe(Flag.optional),
      expiresInDays: Flag.Int("expires-in-days").pipe(Flag.optional),
    },
    Effect.fn("ops.issueToken")(function* ({ scopes, projects, ...rest }) {
      const provisioned = yield* provisionToken({
        ...rest,
        scopes: yield* decodeCsv(AuthScopeSchema, scopes),
        projectIds: yield* decodeCsv(
          ProjectIdSchema,
          Option.getOrElse(projects, () => ""),
        ),
      }).pipe(Effect.orDie)
      yield* print(provisioned)
    }),
  ),
  Layer.mergeAll(Digest.layerWebCrypto, SecureRandom.layerWebCrypto),
)
