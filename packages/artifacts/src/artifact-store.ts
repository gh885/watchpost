import type {
  CorruptError,
  DeniedError,
  InvalidError,
  NotFoundError,
  TooLargeError,
  UnavailableError,
} from "@watchpost/failure"
import type { OrganizationId, ProjectId } from "@watchpost/projects/model"
import { Context, type Effect, type Option } from "effect"

import type { AssembleResult, Checksum } from "./model.ts"

export type ArtifactError =
  | CorruptError
  | DeniedError
  | InvalidError
  | NotFoundError
  | TooLargeError
  | UnavailableError

export type StoredChunk = {
  readonly checksum: Checksum
  readonly content: Uint8Array
}

export type AssembleRequest = {
  readonly organizationId: OrganizationId
  readonly projectIds: readonly ProjectId[]
  readonly release: Option.Option<string>
  readonly dist: Option.Option<string>
  readonly checksum: Checksum
  readonly chunks: readonly Checksum[]
}

export type PruneResult = {
  readonly chunks: number
  readonly bundles: number
}

export type ResolvedBundle = {
  readonly debugId: string
  readonly content: Uint8Array
}

export class ArtifactStore extends Context.Service<
  ArtifactStore,
  {
    readonly missingChunks: (
      organizationId: OrganizationId,
      checksums: readonly Checksum[],
    ) => Effect.Effect<readonly Checksum[], ArtifactError>
    readonly saveChunks: (
      organizationId: OrganizationId,
      chunks: readonly StoredChunk[],
    ) => Effect.Effect<number, ArtifactError>
    readonly assemble: (request: AssembleRequest) => Effect.Effect<AssembleResult, ArtifactError>
    readonly bundlesForDebugIds: (
      projectId: ProjectId,
      debugIds: readonly string[],
    ) => Effect.Effect<readonly ResolvedBundle[], ArtifactError>
    readonly prune: (now: Date) => Effect.Effect<PruneResult, ArtifactError>
  }
>()("watchpost/artifacts/ArtifactStore") {}
