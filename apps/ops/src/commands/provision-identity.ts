import { EmailSchema } from "@watchpost/identity"
import { provisionIdentity } from "@watchpost/identity/db"
import { authBaseUrl, authSecret, authTrustedOrigins } from "@watchpost/runtime"
import { SlugSchema } from "@watchpost/wire"
import { Effect, Option, Schema } from "effect"
import { Argument, Command, Flag } from "effect/cli"

import { printJson } from "../cli.ts"

const print = printJson(
  Schema.Struct({
    email: EmailSchema,
    password: Schema.String,
    organizationId: Schema.String,
    teamId: Schema.String,
  }),
)

const commandConfig = {
  email: Argument.String("email").pipe(Argument.withSchema(EmailSchema)),
  organization: Flag.String("organization").pipe(Flag.withSchema(SlugSchema)),
  team: Flag.String("team").pipe(Flag.withSchema(SlugSchema)),
}

const run = Effect.fn("ops.provisionIdentity")(function* (
  input: Command.Command.Config.Infer<typeof commandConfig>,
) {
  const secret = yield* authSecret
  const baseUrl = yield* authBaseUrl
  const trustedOrigins = yield* authTrustedOrigins
  const provisioned = yield* provisionIdentity({
    ...input,
    password: Option.none(),
    secret,
    baseUrl,
    trustedOrigins,
  })
  yield* print(provisioned)
})

export const provisionIdentityCommand = Command.make("provision-identity", commandConfig, (input) =>
  run(input),
).pipe(Command.withDescription("创建用户、组织与团队并输出初始密码"))
