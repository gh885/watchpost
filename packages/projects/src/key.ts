import type {
  CorruptError,
  InvalidError,
  NotFoundError,
  UnavailableError,
} from "@watchpost/failure"

import { Context, type Effect, type Option, Schema } from "effect"
import { type ProjectId, ProjectIdSchema } from "./model.ts"

export const PublicKeySchema = Schema.String.check(
  Schema.isPattern(/^[0-9a-f]{32}$/u),
  Schema.isMaxLength(32),
)

export const ProjectKeySchema = Schema.Struct({
  publicKey: PublicKeySchema,
  projectId: ProjectIdSchema,
  name: Schema.OptionFromNullOr(Schema.String),
  enabled: Schema.Boolean,
  createdAt: Schema.Finite.check(Schema.isGreaterThan(0)),
  dsn: Schema.String,
})

export type ProjectKey = typeof ProjectKeySchema.Type

export const dsnOf = (
  ingestUrl: string,
  key: Pick<ProjectKey, "projectId" | "publicKey">,
): string => {
  const url = new URL(ingestUrl)
  const path = url.pathname.replace(/\/+$/u, "")
  return `${url.protocol}//${key.publicKey}@${url.host}${path}/${key.projectId}`
}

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
