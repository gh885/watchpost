import {
  CorruptError,
  DeniedError,
  InvalidError,
  NotFoundError,
  UnauthenticatedError,
  UnavailableError,
} from "@watchpost/failure"
import type { AuthScope } from "@watchpost/identity"
import type { ProjectId } from "@watchpost/projects"
import { Context } from "effect"
import { HttpApiMiddleware, HttpApiSecurity } from "effect/http-api"

export const STANDARD_ERRORS = [
  UnauthenticatedError,
  DeniedError,
  InvalidError,
  NotFoundError,
  CorruptError,
  UnavailableError,
] as const

export class CurrentActor extends Context.Service<CurrentActor, string>()(
  "watchpost/api/CurrentActor",
) {}

export class CurrentProject extends Context.Service<CurrentProject, ProjectId>()(
  "watchpost/api/CurrentProject",
) {}

export class CurrentScopes extends Context.Service<CurrentScopes, readonly AuthScope[]>()(
  "watchpost/api/CurrentScopes",
) {}

export class Authorization extends HttpApiMiddleware.Service<
  Authorization,
  { provides: CurrentProject | CurrentActor | CurrentScopes }
>()("watchpost/api/Authorization", {
  security: { bearer: HttpApiSecurity.bearer },
  error: STANDARD_ERRORS,
}) {}
