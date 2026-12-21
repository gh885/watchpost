import { Database } from "@watchpost/postgres"
import { Effect } from "effect"

export const databaseHealth = {
  health: () => Effect.succeed({ ok: true }),
  ready: () => Effect.flatMap(Database, (database) => Effect.as(database.ping, { ok: true })),
}
