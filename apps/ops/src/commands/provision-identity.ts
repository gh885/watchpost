import { EmailSchema } from "@watchpost/identity"
import { provisionIdentity } from "@watchpost/identity/db"
import { SlugSchema, type Slug } from "@watchpost/projects"
import { authBaseUrl, authSecret, authTrustedOrigins } from "@watchpost/runtime"
import { Effect, Option, Schema } from "effect"
import { Argument, Command, Flag } from "effect/cli"

import { printJson, withCliError } from "../cli.ts"

const print = printJson(
  Schema.Struct({
    email: EmailSchema,
    password: Schema.String,
    organizationId: Schema.String,
    teamId: Schema.String,
  }),
)

const run = Effect.fn("ops.provisionIdentity")(function* (input: {
  readonly email: string
  readonly organization: Slug
  readonly team: Slug
}) {
  const provisioned = yield* provisionIdentity({
    email: input.email,
    organization: input.organization,
    team: input.team,
    password: Option.none(),
    secret: yield* authSecret,
    baseUrl: yield* authBaseUrl,
    trustedOrigins: yield* authTrustedOrigins,
  })
  yield* print(provisioned)
})

export const provisionIdentityCommand = Command.make(
  "provision-identity",
  {
    email: Argument.String("email").pipe(Argument.withSchema(EmailSchema)),
    organization: Flag.String("organization").pipe(Flag.withSchema(SlugSchema)),
    team: Flag.String("team").pipe(Flag.withSchema(SlugSchema)),
  },
  (input) => withCliError(run(input)),
).pipe(Command.withDescription("创建用户、组织与团队并输出初始密码"))
