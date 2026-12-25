import { UserTokenSchema } from "@watchpost/identity"
import { listOrganizationTokens, revokeAuthToken } from "@watchpost/identity/db"
import { SlugSchema } from "@watchpost/projects"
import { Effect, Schema } from "effect"
import { Argument, CliError, Command, Flag } from "effect/cli"

import { printJson, uuidSchema, withCliError, yesFlag } from "../cli.ts"

const printTokens = printJson(Schema.Struct({ tokens: Schema.Array(UserTokenSchema) }))
const printRevoke = printJson(Schema.Struct({ tokenId: Schema.String, deleted: Schema.Boolean }))

const list = Command.make(
  "list",
  {
    organization: Flag.String("organization").pipe(Flag.withSchema(SlugSchema)),
  },
  (input) =>
    withCliError(
      Effect.gen(function* () {
        const tokens = yield* listOrganizationTokens(input.organization)
        yield* printTokens({ tokens })
      }).pipe(Effect.withSpan("ops.listOrgTokens")),
    ),
).pipe(Command.withDescription("列出组织 token"))

const revoke = Command.make(
  "revoke",
  {
    tokenId: Argument.String("token-id").pipe(Argument.withSchema(uuidSchema)),
    yes: yesFlag,
  },
  (input) =>
    withCliError(
      Effect.gen(function* () {
        const deleted = yield* revokeAuthToken(input.tokenId)
        yield* printRevoke({ tokenId: input.tokenId, deleted })
      }).pipe(Effect.withSpan("ops.revokeToken")),
    ),
).pipe(
  Command.validate((input) =>
    input.yes
      ? Effect.void
      : Effect.fail(new CliError.ValidationError({ message: "吊销 token 需要 --yes 确认" })),
  ),
  Command.withDescription("吊销 token"),
)

export const orgTokensCommand = Command.make("org-tokens").pipe(
  Command.withDescription("管理组织 token"),
  Command.withSubcommands([list, revoke]),
)
