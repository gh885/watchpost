import { provisionIdentity } from "@watchpost/identity/db"
import { SlugSchema } from "@watchpost/projects"
import { authBaseUrl, authSecret, authTrustedOrigins } from "@watchpost/runtime"
import { Effect, Schema } from "effect"
import { Argument, Command, Flag } from "effect/cli"
import { SecureRandom } from "effect/crypto"

import { EmailSchema, logJson, runCli } from "../cli.ts"

const print = logJson(
  Schema.Struct({
    email: EmailSchema,
    password: Schema.String,
    organizationId: Schema.String,
    teamId: Schema.String,
  }),
)

runCli(
  Command.make(
    "provision-identity",
    {
      email: Argument.String("email").pipe(Argument.withSchema(EmailSchema)),
      organization: Flag.String("organization").pipe(Flag.withSchema(SlugSchema)),
      team: Flag.String("team").pipe(Flag.withSchema(SlugSchema)),
      password: Flag.String("password").pipe(
        Flag.withSchema(Schema.String.check(Schema.isMinLength(8))),
        Flag.optional,
      ),
    },
    Effect.fn("ops.provisionIdentity")(function* (input) {
      const provisioned = yield* provisionIdentity({
        ...input,
        secret: yield* authSecret,
        baseUrl: yield* authBaseUrl,
        trustedOrigins: yield* authTrustedOrigins,
      }).pipe(Effect.orDie)
      yield* print(provisioned)
    }),
  ),
  SecureRandom.layerWebCrypto,
)
