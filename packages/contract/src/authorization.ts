import {
  CorruptError,
  DeniedError,
  InvalidError,
  NotFoundError,
  UnauthenticatedError,
  UnavailableError,
} from "@watchpost/failure"
import type { AuthScope } from "@watchpost/identity"
import type { OrganizationId, ProjectId } from "@watchpost/projects"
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

export class CurrentOrganization extends Context.Service<CurrentOrganization, OrganizationId>()(
  "watchpost/api/CurrentOrganization",
) {}

export class CurrentActorLabel extends Context.Service<CurrentActorLabel, string>()(
  "watchpost/api/CurrentActorLabel",
) {}

export class CurrentScopes extends Context.Service<CurrentScopes, readonly AuthScope[]>()(
  "watchpost/api/CurrentScopes",
) {}

export class RequiredScope extends Context.Service<RequiredScope, AuthScope>()(
  "watchpost/contract/RequiredScope",
) {}

export class Authorization extends HttpApiMiddleware.Service<
  Authorization,
  {
    provides:
      | CurrentProject
      | CurrentOrganization
      | CurrentActor
      | CurrentActorLabel
      | CurrentScopes
  }
>()("watchpost/api/Authorization", {
  security: { bearer: HttpApiSecurity.bearer },
  error: STANDARD_ERRORS,
}) {}
