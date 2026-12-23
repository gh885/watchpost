import { UserTokenSchema } from "@watchpost/identity"
import { listOrganizationTokens, revokeAuthToken } from "@watchpost/identity/db"
import { SlugSchema } from "@watchpost/projects"
import { Console, Effect, Schema } from "effect"
import { Argument, Command, Flag } from "effect/cli"

import { logJson, runCli } from "../cli.ts"

const printToken = logJson(UserTokenSchema)
const printRevoke = logJson(Schema.Struct({ tokenId: Schema.String, deleted: Schema.Boolean }))
const uuidSchema = Schema.String.check(Schema.isUUID())

const list = Command.make(
  "list",
  {
    organization: Flag.String("organization").pipe(Flag.withSchema(SlugSchema)),
  },
  Effect.fn("ops.listOrgTokens")(function* ({ organization }) {
    const tokens = yield* listOrganizationTokens(organization).pipe(Effect.orDie)
    yield* Effect.forEach(tokens, printToken, { discard: true, concurrency: 1 })
    yield* Console.log(`${tokens.length} 个组织 token`)
  }),
)

const revoke = Command.make(
  "revoke",
  {
    tokenId: Argument.String("token-id").pipe(Argument.withSchema(uuidSchema)),
  },
  Effect.fn("ops.revokeToken")(function* ({ tokenId }) {
    const deleted = yield* revokeAuthToken(tokenId).pipe(Effect.orDie)
    yield* printRevoke({ tokenId, deleted })
  }),
)

runCli(Command.make("org-tokens").pipe(Command.withSubcommands([list, revoke])))
