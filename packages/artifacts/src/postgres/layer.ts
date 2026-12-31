import { Effect, Layer } from "effect"
import { Digest, SecureRandom } from "effect/crypto"

import { ArtifactStore } from "../service.ts"
import { makeAssembleOps } from "./assemble.ts"
import { bundleOps } from "./bundles.ts"

export const artifactStoreLayer = (options: { readonly retentionDays: number }) =>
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
