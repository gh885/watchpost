import { InvalidError } from "@watchpost/failure"
import { Db, atDatabase, atDecode, epochSeconds } from "@watchpost/postgres"
import { and, desc, eq } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"
import { SecureRandom } from "effect/crypto"

import { ProjectKeySchema, dsnOf, type ProjectKey } from "../index.ts"
import { ProjectKeyStore } from "../service.ts"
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

const decodeKey = Schema.decodeEffect(KeyRowSchema)
const decodeKeys = Schema.decodeEffect(Schema.Array(KeyRowSchema))

const withDsn =
  (ingestUrl: string) =>
  (key: Omit<ProjectKey, "dsn">): ProjectKey => ({
    ...key,
    dsn: dsnOf(ingestUrl, key),
  })

export const projectKeyStoreLayer = (options: { readonly ingestUrl: string }) =>
  Layer.effect(
    ProjectKeyStore,
    Effect.gen(function* () {
      const db = yield* Db
      const random = yield* SecureRandom.SecureRandom
      const toKey = withDsn(options.ingestUrl)

      return ProjectKeyStore.of({
        list: Effect.fn("ProjectKeyStore.list")(function* (projectId) {
          const rows = yield* db
            .select(selection)
            .from(projectKeys)
            .where(eq(projectKeys.projectId, projectId))
            .orderBy(desc(projectKeys.createdAt), desc(projectKeys.publicKey))
            .pipe(atDatabase)
          return (yield* decodeKeys(rows).pipe(atDecode)).map(toKey)
        }),
        create: Effect.fn("ProjectKeyStore.create")(function* (input) {
          const publicKey = (yield* random.uuidV4()).replaceAll("-", "")
          const [row] = yield* db
            .insert(projectKeys)
            .values({
              publicKey,
              projectId: input.projectId,
              name: Option.getOrNull(input.name),
            })
            .onConflictDoNothing()
            .returning(selection)
            .pipe(atDatabase)
          if (row === undefined) return yield* new InvalidError({ reason: "采集 key 生成冲突" })
          return toKey(yield* decodeKey(row).pipe(atDecode))
        }),
        update: Effect.fn("ProjectKeyStore.update")(function* (projectId, publicKey, input) {
          const patch: { name?: string; enabled?: boolean } = {}
          if (Option.isSome(input.name)) patch.name = input.name.value
          if (Option.isSome(input.enabled)) patch.enabled = input.enabled.value
          const scope = and(
            eq(projectKeys.projectId, projectId),
            eq(projectKeys.publicKey, publicKey),
          )
          const [row] = yield* (
            Object.keys(patch).length === 0
              ? db.select(selection).from(projectKeys).where(scope).limit(1)
              : db.update(projectKeys).set(patch).where(scope).returning(selection)
          ).pipe(atDatabase)
          return row === undefined
            ? Option.none()
            : Option.some(toKey(yield* decodeKey(row).pipe(atDecode)))
        }),
        remove: Effect.fn("ProjectKeyStore.remove")(function* (projectId, publicKey) {
          const result = yield* db
            .delete(projectKeys)
            .where(and(eq(projectKeys.projectId, projectId), eq(projectKeys.publicKey, publicKey)))
            .pipe(atDatabase)
          return (result.rowCount ?? 0) > 0
        }),
      })
    }),
  )
