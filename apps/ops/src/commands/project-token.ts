import { AuthScopeSchema } from "@watchpost/identity"
import { provisionToken } from "@watchpost/identity/db"
import { ProjectIdSchema, SlugSchema } from "@watchpost/projects"
import { webCryptoLayer } from "@watchpost/runtime/runtime"
import { Effect, Option, Schema } from "effect"
import { Argument, Command, Flag } from "effect/cli"

import { decodeCsv, EmailSchema, logJson, runCli } from "../cli.ts"

const print = logJson(
  Schema.Struct({
    tokenId: Schema.String,
    scopes: Schema.Array(AuthScopeSchema),
    token: Schema.String,
  }),
)

const positiveInt = Schema.Int.check(Schema.isGreaterThan(0))

runCli(
  Command.make(
    "issue-token",
    {
      name: Argument.String("name").pipe(Argument.withSchema(Schema.NonEmptyString)),
      email: Flag.String("email").pipe(Flag.withSchema(EmailSchema), Flag.optional),
      organization: Flag.String("organization").pipe(Flag.withSchema(SlugSchema), Flag.optional),
      scopes: Flag.String("scopes").pipe(Flag.withSchema(Schema.String)),
      projects: Flag.String("projects").pipe(Flag.optional),
      expiresInDays: Flag.Int("expires-in-days").pipe(Flag.withSchema(positiveInt), Flag.optional),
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
  webCryptoLayer,
)
