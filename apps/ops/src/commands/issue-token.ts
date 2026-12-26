import {
  AuthScopeSchema,
  EmailSchema,
  MAX_TOKEN_NAME_LENGTH,
  TokenExpiresInDaysSchema,
  type AuthScope,
} from "@watchpost/identity"
import { provisionToken } from "@watchpost/identity/db"
import { ProjectIdSchema, SlugSchema, type Slug } from "@watchpost/projects"
import { Effect, Option, Schema } from "effect"
import { Argument, Command, Flag } from "effect/cli"

import { decodeCsv, printJson, withCliError } from "../cli.ts"

const print = printJson(
  Schema.Struct({
    tokenId: Schema.String,
    scopes: Schema.Array(AuthScopeSchema),
    token: Schema.RedactedFromValue(Schema.String),
  }),
)

const tokenNameSchema = Schema.String.check(
  Schema.isMinLength(1),
  Schema.isMaxLength(MAX_TOKEN_NAME_LENGTH),
)

type IssueTokenFlags = {
  readonly name: string
  readonly email: Option.Option<string>
  readonly organization: Option.Option<Slug>
  readonly scopes: string
  readonly projects: Option.Option<string>
  readonly expiresInDays: Option.Option<number>
}

const run = Effect.fn("ops.issueToken")(function* (input: IssueTokenFlags) {
  const scopes: readonly AuthScope[] = yield* decodeCsv(AuthScopeSchema, input.scopes, "--scopes")
  const projectIds = yield* decodeCsv(
    ProjectIdSchema,
    Option.getOrElse(input.projects, () => ""),
    "--projects",
  )
  const provisioned = yield* provisionToken({
    name: input.name,
    email: input.email,
    organization: input.organization,
    scopes,
    projectIds,
    expiresInDays: input.expiresInDays,
  })
  yield* print(provisioned)
})

export const issueTokenCommand = Command.make(
  "issue-token",
  {
    name: Argument.String("name").pipe(Argument.withSchema(tokenNameSchema)),
    email: Flag.String("email").pipe(Flag.withSchema(EmailSchema), Flag.optional),
    organization: Flag.String("organization").pipe(Flag.withSchema(SlugSchema), Flag.optional),
    scopes: Flag.String("scopes"),
    projects: Flag.String("projects").pipe(Flag.optional),
    expiresInDays: Flag.Int("expires-in-days").pipe(
      Flag.withSchema(TokenExpiresInDaysSchema),
      Flag.optional,
    ),
  },
  (input) => withCliError(run(input)),
).pipe(Command.withDescription("签发 API token"))
