import type {
  CorruptError,
  InvalidError,
  NotFoundError,
  UnavailableError,
} from "@watchpost/failure"
import { Context, type Effect, type Option } from "effect"

import type { ProjectId } from "../project/model.ts"
import type { ProjectKey } from "./model.ts"

export type ProjectKeyError = CorruptError | InvalidError | NotFoundError | UnavailableError

export type CreateKeyInput = {
  readonly projectId: ProjectId
  readonly name: Option.Option<string>
}

export type UpdateKeyInput = {
  readonly name: Option.Option<string>
  readonly enabled: Option.Option<boolean>
}

export class ProjectKeyStore extends Context.Service<
  ProjectKeyStore,
  {
    readonly list: (projectId: ProjectId) => Effect.Effect<readonly ProjectKey[], ProjectKeyError>
    readonly create: (input: CreateKeyInput) => Effect.Effect<ProjectKey, ProjectKeyError>
    readonly update: (
      projectId: ProjectId,
      publicKey: string,
      input: UpdateKeyInput,
    ) => Effect.Effect<Option.Option<ProjectKey>, ProjectKeyError>
    readonly remove: (
      projectId: ProjectId,
      publicKey: string,
    ) => Effect.Effect<boolean, ProjectKeyError>
  }
>()("watchpost/projects/ProjectKeyStore") {}
