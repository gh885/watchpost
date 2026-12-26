import { InvalidError } from "@watchpost/failure"
import {
  Db,
  atDatabase,
  decodeFirst,
  decodeRow,
  decodeRows,
  epochSeconds,
} from "@watchpost/postgres"
import { and, desc, eq } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"
import { SecureRandom } from "effect/crypto"
import { Hex } from "effect/encoding"

import { ProjectKeySchema, dsnOf, type ProjectKey } from "./model.ts"
import { ProjectKeyStore } from "./service.ts"
import { projectKeys } from "./tables.ts"

const { dsn: _dsn, ...keyFields } = ProjectKeySchema.fields
const KeyRowSchema = Schema.Struct({ ...keyFields, createdAt: epochSeconds })

const selection = {
  publicKey: projectKeys.publicKey,
  projectId: projectKeys.projectId,
  name: projectKeys.name,
  enabled: projectKeys.enabled,
  createdAt: projectKeys.createdAt,
}

const decodeKey = decodeRow(KeyRowSchema)
const decodeKeyFirst = decodeFirst(KeyRowSchema)
const decodeKeys = decodeRows(KeyRowSchema)

const withDsn =
  (ingestUrl: string) =>
  (key: Omit<ProjectKey, "dsn">): ProjectKey => ({ ...key, dsn: dsnOf(ingestUrl, key) })

export const projectKeyStoreLayer = (options: { readonly ingestUrl: string }) =>
  Layer.effect(
    ProjectKeyStore,
    Effect.gen(function* () {
      const random = yield* SecureRandom.SecureRandom
      const toKey = withDsn(options.ingestUrl)

      return ProjectKeyStore.of({
        list: Effect.fn("ProjectKeyStore.list")(function* (projectId) {
          return yield* (yield* Db)
            .select(selection)
            .from(projectKeys)
            .where(eq(projectKeys.projectId, projectId))
            .orderBy(desc(projectKeys.createdAt), desc(projectKeys.publicKey))
            .pipe(
              atDatabase,
              Effect.flatMap(decodeKeys),
              Effect.map((rows) => rows.map(toKey)),
            )
        }),
        create: Effect.fn("ProjectKeyStore.create")(function* (input) {
          const publicKey = Hex.encode(yield* random.randomBytes(16))
          const [row] = yield* (yield* Db)
            .insert(projectKeys)
            .values({ publicKey, projectId: input.projectId, name: Option.getOrNull(input.name) })
            .onConflictDoNothing()
            .returning(selection)
            .pipe(atDatabase)
          if (row === undefined) return yield* new InvalidError({ reason: "采集 key 生成冲突" })
          return toKey(yield* decodeKey(row))
        }),
        update: Effect.fn("ProjectKeyStore.update")(function* (projectId, publicKey, input) {
          const db = yield* Db
          const patch = {
            ...(Option.isSome(input.name) ? { name: input.name.value } : {}),
            ...(Option.isSome(input.enabled) ? { enabled: input.enabled.value } : {}),
          }
          const scope = and(
            eq(projectKeys.projectId, projectId),
            eq(projectKeys.publicKey, publicKey),
          )
          return yield* (
            Object.keys(patch).length === 0
              ? db.select(selection).from(projectKeys).where(scope).limit(1)
              : db.update(projectKeys).set(patch).where(scope).returning(selection)
          ).pipe(atDatabase, Effect.flatMap(decodeKeyFirst), Effect.map(Option.map(toKey)))
        }),
        remove: Effect.fn("ProjectKeyStore.remove")(function* (projectId, publicKey) {
          const result = yield* (yield* Db)
            .delete(projectKeys)
            .where(and(eq(projectKeys.projectId, projectId), eq(projectKeys.publicKey, publicKey)))
            .pipe(atDatabase)
          return (result.rowCount ?? 0) > 0
        }),
      })
    }),
  )
