import type { AuthScope, ProjectId } from "@watchpost/interfaces"
import { Context } from "effect"
import { HttpApiMiddleware } from "effect/http-api"
import { CorruptData, Forbidden, NotFound, ServiceUnavailable, Unauthenticated } from "./problem.ts"

export class CurrentActor extends Context.Service<CurrentActor, string>()(
  "watchpost/api/CurrentActor",
) {}

export class CurrentProject extends Context.Service<CurrentProject, ProjectId>()(
  "watchpost/api/CurrentProject",
) {}

export class CurrentScopes extends Context.Service<CurrentScopes, ReadonlyArray<AuthScope>>()(
  "watchpost/api/CurrentScopes",
) {}

export class Authorization extends HttpApiMiddleware.Service<
  Authorization,
  { provides: CurrentProject | CurrentActor | CurrentScopes }
>()("watchpost/api/Authorization", {
  error: [Unauthenticated, Forbidden, NotFound, CorruptData, ServiceUnavailable],
}) {}
