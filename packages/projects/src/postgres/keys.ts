import { CorruptError, InvalidError, UnavailableError, withCause } from "@watchpost/model"
import { Db, epochSeconds } from "@watchpost/postgres"
import { and, desc, eq } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"
import { SecureRandom } from "effect/crypto"
import {
  type CreateKeyInput,
  dsnOf,
  type ProjectKey,
  ProjectKeyStore,
  type UpdateKeyInput,
} from "../key.ts"
import { type ProjectId, ProjectIdSchema } from "../model.ts"
import { projectKeys } from "./schema.ts"

const unavailable = (cause: unknown) => withCause(new UnavailableError(), cause)
const corrupt = (cause: unknown) => withCause(new CorruptError(), cause)
const invalid = (reason: string) => withCause(new InvalidError(), new Error(reason))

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

export const keys = (options: { readonly ingestUrl: string }) =>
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
          .pipe(Effect.mapError(unavailable))
        const decoded = yield* decodeKeys(rows).pipe(Effect.mapError(corrupt))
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
            .pipe(Effect.mapError(unavailable))
          const decoded = yield* decodeKeys(rows).pipe(Effect.mapError(corrupt))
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
            .pipe(Effect.mapError(unavailable))
          if (rows.length === 0) return yield* invalid("采集 key 生成冲突")
          const created = yield* read(input.projectId, publicKey)
          if (Option.isNone(created)) return yield* corrupt("读取新建的 key 失败")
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
            .pipe(Effect.mapError(unavailable))
          if (rows.length === 0) return Option.none()
          const updated = yield* read(projectId, publicKey)
          if (Option.isNone(updated)) return yield* corrupt("读取更新后的 key 失败")
          return updated
        }),
        remove: Effect.fn("ProjectKeyStore.remove")(function* (projectId, publicKey) {
          const rows = yield* db
            .delete(projectKeys)
            .where(and(eq(projectKeys.projectId, projectId), eq(projectKeys.publicKey, publicKey)))
            .returning({ publicKey: projectKeys.publicKey })
            .pipe(Effect.mapError(unavailable))
          return rows.length > 0
        }),
      })
    }),
  )
