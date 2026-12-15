import type { CorruptError, UnavailableError } from "@watchpost/failure"
import { Context, type Effect, type Option } from "effect"

import type { OrganizationRef } from "./model.ts"

export type OrganizationError = CorruptError | UnavailableError

export class OrganizationStore extends Context.Service<
  OrganizationStore,
  {
    readonly resolve: (
      reference: string,
    ) => Effect.Effect<Option.Option<OrganizationRef>, OrganizationError>
  }
>()("watchpost/identity/OrganizationStore") {}
