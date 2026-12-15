import { CorruptError, InvalidError } from "@watchpost/failure"
import { Db, epochSeconds, atDecode, atDatabase } from "@watchpost/postgres"
import { and, desc, eq } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"
import { SecureRandom } from "effect/crypto"

import { type ProjectId, ProjectIdSchema } from "../project/model.ts"
import { dsnOf, type ProjectKey } from "./model.ts"
import { type CreateKeyInput, ProjectKeyStore, type UpdateKeyInput } from "./service.ts"
import { projectKeys } from "./tables.ts"

const invalid = (reason: string) => new InvalidError({ reason })

const keyRow = Schema.Struct({
  publicKey: Schema.String,
  projectId: ProjectIdSchema,
  name: Schema.OptionFromNullOr(Schema.String),
  enabled: Schema.Boolean,
  createdAt: epochSeconds,
})

const selection = {
  publicKey: projectKeys.publicKey,
  projectId: projectKeys.projectId,
  name: projectKeys.name,
  enabled: projectKeys.enabled,
  createdAt: projectKeys.createdAt,
}

const decodeKeys = Schema.decodeEffect(Schema.Array(keyRow))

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

      const read = Effect.fn("ProjectKeyStore.read")(function* (
        projectId: ProjectId,
        publicKey: string,
      ) {
        const rows = yield* db
          .select(selection)
          .from(projectKeys)
          .where(and(eq(projectKeys.projectId, projectId), eq(projectKeys.publicKey, publicKey)))
          .limit(1)
          .pipe(atDatabase)
        const decoded = yield* decodeKeys(rows).pipe(atDecode)
        const key = decoded[0]
        return key === undefined ? Option.none<ProjectKey>() : Option.some(toKey(key))
      })

      return ProjectKeyStore.of({
        list: Effect.fn("ProjectKeyStore.list")(function* (projectId) {
          const rows = yield* db
            .select(selection)
            .from(projectKeys)
            .where(eq(projectKeys.projectId, projectId))
            .orderBy(desc(projectKeys.createdAt), desc(projectKeys.publicKey))
            .pipe(atDatabase)
          const decoded = yield* decodeKeys(rows).pipe(atDecode)
          return decoded.map(toKey)
        }),
        create: Effect.fn("ProjectKeyStore.create")(function* (input: CreateKeyInput) {
          const publicKey = (yield* random.uuidV4()).replaceAll("-", "")
          const rows = yield* db
            .insert(projectKeys)
            .values({
              publicKey,
              projectId: input.projectId,
              name: Option.getOrNull(input.name),
            })
            .onConflictDoNothing()
            .returning({ publicKey: projectKeys.publicKey })
            .pipe(atDatabase)
          if (rows.length === 0) return yield* invalid("采集 key 生成冲突")
          const created = yield* read(input.projectId, publicKey)
          if (Option.isNone(created))
            return yield* new CorruptError({ reason: "读取新建的 key 失败" })
          return created.value
        }),
        update: Effect.fn("ProjectKeyStore.update")(function* (
          projectId,
          publicKey,
          input: UpdateKeyInput,
        ) {
          const patch: { name?: string; enabled?: boolean } = {}
          if (Option.isSome(input.name)) patch.name = input.name.value
          if (Option.isSome(input.enabled)) patch.enabled = input.enabled.value
          if (Object.keys(patch).length === 0) return yield* read(projectId, publicKey)
          const rows = yield* db
            .update(projectKeys)
            .set(patch)
            .where(and(eq(projectKeys.projectId, projectId), eq(projectKeys.publicKey, publicKey)))
            .returning({ publicKey: projectKeys.publicKey })
            .pipe(atDatabase)
          if (rows.length === 0) return Option.none()
          const updated = yield* read(projectId, publicKey)
          if (Option.isNone(updated))
            return yield* new CorruptError({ reason: "读取更新后的 key 失败" })
          return updated
        }),
        remove: Effect.fn("ProjectKeyStore.remove")(function* (projectId, publicKey) {
          const rows = yield* db
            .delete(projectKeys)
            .where(and(eq(projectKeys.projectId, projectId), eq(projectKeys.publicKey, publicKey)))
            .returning({ publicKey: projectKeys.publicKey })
            .pipe(atDatabase)
          return rows.length > 0
        }),
      })
    }),
  )
