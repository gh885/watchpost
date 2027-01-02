import { stopProjectAlerts } from "@watchpost/alerts/db"
import { stopProjectMonitors } from "@watchpost/monitors/db"
import { ProjectStore } from "@watchpost/projects/db"
import type { ProjectId } from "@watchpost/wire"
import { Effect, Option } from "effect"

export const disableProject = Effect.fn("projects.disable")(function* (projectId: ProjectId) {
  const store = yield* ProjectStore
  const disabled = yield* store.remove(projectId)
  if (Option.isSome(disabled)) {
    yield* stopProjectAlerts(projectId)
    yield* stopProjectMonitors(projectId)
  }
  return disabled
})
