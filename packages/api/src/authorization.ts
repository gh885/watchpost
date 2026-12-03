import type { ProjectId } from "@watchpost/interfaces"
import { Context } from "effect"
import { HttpApiMiddleware, HttpApiSecurity } from "effect/http-api"
import { CorruptData, Forbidden, ServiceUnavailable, Unauthenticated } from "./problem.ts"

export class CurrentActor extends Context.Service<CurrentActor, string>()(
  "watchpost/api/CurrentActor",
) {}

export class CurrentProject extends Context.Service<CurrentProject, ProjectId>()(
  "watchpost/api/CurrentProject",
) {}

export class ProjectAuthorization extends HttpApiMiddleware.Service<
  ProjectAuthorization,
  { provides: CurrentProject | CurrentActor }
>()("watchpost/api/ProjectAuthorization", {
  security: { bearer: HttpApiSecurity.bearer },
  error: [Unauthenticated, Forbidden, CorruptData, ServiceUnavailable],
}) {}
