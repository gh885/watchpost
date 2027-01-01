import type {
  CorruptError,
  DeniedError,
  InvalidError,
  NotFoundError,
  TooLargeError,
  UnavailableError,
} from "@watchpost/failure"
import type { Database, Db } from "@watchpost/postgres"
import type { OrganizationId, ProjectId } from "@watchpost/projects"
import type { Page } from "@watchpost/wire"
import { Context, Effect, Layer, type Option } from "effect"
import { Digest, SecureRandom } from "effect/crypto"

import { makeAssembleOps } from "./assemble.ts"
import { bundleOps } from "./bundles.ts"
import type {
  ArtifactBundle,
  ArtifactBundleDetail,
  AssembleResult,
  Checksum,
  ListBundlesRequest,
} from "./model.ts"

export type ArtifactError =
  | CorruptError
  | DeniedError
  | InvalidError
  | NotFoundError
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
    ) => Effect.Effect<readonly Checksum[], ArtifactError, Db>
    readonly saveChunks: (
      organizationId: OrganizationId,
      chunks: readonly StoredChunk[],
    ) => Effect.Effect<number, ArtifactError, Db>
    readonly assemble: (
      request: AssembleRequest,
    ) => Effect.Effect<AssembleResult, ArtifactError | TooLargeError, Db | Database>
    readonly bundlesForDebugIds: (
      projectId: ProjectId,
      debugIds: readonly string[],
    ) => Effect.Effect<readonly ResolvedBundle[], ArtifactError, Db>
    readonly listBundles: (
      request: ListBundlesRequest,
    ) => Effect.Effect<Page<ArtifactBundle>, ArtifactError, Db>
    readonly bundleDetail: (
      projectId: ProjectId,
      bundleId: string,
    ) => Effect.Effect<Option.Option<ArtifactBundleDetail>, ArtifactError, Db>
    readonly deleteBundle: (
      projectId: ProjectId,
      bundleId: string,
    ) => Effect.Effect<boolean, ArtifactError, Database>
    readonly prune: (now: Date) => Effect.Effect<PruneResult, ArtifactError, Db>
  }
>()("watchpost/artifacts/ArtifactStore") {
  static readonly layer = (options: { readonly retentionDays: number }) =>
    Layer.effect(
      ArtifactStore,
      Effect.gen(function* () {
        const digest = yield* Digest.Digest
        const random = yield* SecureRandom.SecureRandom
        return ArtifactStore.of({
          ...makeAssembleOps({
            digest,
            random,
            retentionDays: options.retentionDays,
          }),
          ...bundleOps,
        })
      }),
    )
}
