import type { DataCategory } from "@watchpost/inbox"
import { type OutcomeStore, singleOutcome } from "@watchpost/inbox/db"
import { nowEpochSeconds } from "@watchpost/runtime/runtime"
import type { ProjectId } from "@watchpost/wire"
import { Effect, Option } from "effect"

export const recordInvalidOutcome = (
  recorded: OutcomeStore["Service"],
  projectId: ProjectId,
  category: DataCategory,
  code: string,
) =>
  Effect.gen(function* () {
    const receivedAt = yield* nowEpochSeconds
    yield* recorded
      .record(projectId, receivedAt, [
        singleOutcome({ category, outcome: "invalid", reason: Option.some(code) }),
      ])
      .pipe(Effect.ignore)
  })
