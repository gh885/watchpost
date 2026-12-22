import { Database, Db } from "@watchpost/postgres"
import { Effect, Layer } from "effect"
import { Digest, SecureRandom } from "effect/crypto"

import { makeAssembleOps } from "./postgres/assemble.ts"
import { makeBundleOps } from "./postgres/bundles.ts"
import { ArtifactStore } from "./service.ts"

export const artifactStoreLayer = (options: { readonly retentionDays: number }) =>
  Layer.effect(
    ArtifactStore,
    Effect.gen(function* () {
      const db = yield* Db
      const database = yield* Database
      const digest = yield* Digest.Digest
      const random = yield* SecureRandom.SecureRandom

      return ArtifactStore.of({
        ...makeAssembleOps({
          db,
          database,
          digest,
          random,
          retentionDays: options.retentionDays,
        }),
        ...makeBundleOps({ db, database }),
      })
    }),
  )
