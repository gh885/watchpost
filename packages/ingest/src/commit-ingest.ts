import type { IngestError } from "@watchpost/inbox/db"
import type { Database, Db, TxDb } from "@watchpost/postgres"
import { lockEnabledProject } from "@watchpost/projects/db"
import type { ProjectId } from "@watchpost/wire"
import { Effect, Option, Schema } from "effect"

class LeaseLost extends Schema.TaggedError<LeaseLost, { readonly brand: unique symbol }>()(
  "LeaseLost",
  {},
) {}

export type IngestCompletion = Option.Option<Effect.Effect<boolean, IngestError, TxDb>>

export const commitIngest = <A, E>(
  database: Database["Service"],
  projectId: ProjectId,
  complete: IngestCompletion,
  write: Effect.Effect<A, E, Db | TxDb>,
) =>
  database
    .transaction(
      Effect.gen(function* () {
        const enabled = yield* lockEnabledProject(projectId)
        const result = enabled ? yield* write : ({ kind: "project_disabled" } as const)
        if (Option.isSome(complete)) {
          const settled = yield* complete.value
          if (!settled) return yield* new LeaseLost()
        }
        return result
      }),
    )
    .pipe(
      Effect.catchIf(
        (error) => error instanceof LeaseLost,
        () => Effect.succeed({ kind: "lease_lost" } as const),
      ),
    )
