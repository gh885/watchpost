import { migrate } from "@watchpost/postgres"
import { databaseUrl } from "@watchpost/runtime"
import { Effect, Schema } from "effect"
import { Command, Flag } from "effect/cli"

import { printJson, withCliError } from "../cli.ts"

const print = printJson(Schema.Struct({ migrationsFolder: Schema.String }))

const commandConfig = {
  migrationsFolder: Flag.String("migrations-folder").pipe(Flag.withDefault("drizzle")),
}

const run = Effect.fn("ops.migrate")(function* (
  input: Command.Command.Config.Infer<typeof commandConfig>,
) {
  const url = yield* databaseUrl
  yield* migrate({ url, migrationsFolder: input.migrationsFolder })
  yield* print({ migrationsFolder: input.migrationsFolder })
})

export const migrateCommand = Command.make("migrate", commandConfig, (input) =>
  withCliError(run(input)),
).pipe(Command.withDescription("执行数据库迁移"))
