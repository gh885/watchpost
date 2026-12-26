import type { Db } from "@watchpost/postgres"
import { Context, type Effect, type Option } from "effect"

import type { ProjectId } from "../project/model.ts"
import type { ProjectKeyError } from "../project/service.ts"
import type { ProjectKey } from "./model.ts"

export type CreateKeyInput = {
  readonly projectId: ProjectId
  readonly name: Option.Option<string>
}

export type UpdateKeyInput = {
  readonly name: Option.Option<string>
  readonly enabled: Option.Option<boolean>
}

/** @effect-expect-leaking Db */
export class ProjectKeyStore extends Context.Service<
  ProjectKeyStore,
  {
    readonly list: (
      projectId: ProjectId,
    ) => Effect.Effect<readonly ProjectKey[], ProjectKeyError, Db>
    readonly create: (input: CreateKeyInput) => Effect.Effect<ProjectKey, ProjectKeyError, Db>
    readonly update: (
      projectId: ProjectId,
      publicKey: string,
      input: UpdateKeyInput,
    ) => Effect.Effect<Option.Option<ProjectKey>, ProjectKeyError, Db>
    readonly remove: (
      projectId: ProjectId,
      publicKey: string,
    ) => Effect.Effect<boolean, ProjectKeyError, Db>
  }
>()("watchpost/projects/ProjectKeyStore") {}
