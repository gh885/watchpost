import { InvalidError } from "@watchpost/failure"
import {
  Db,
  atDatabase,
  atDecode,
  decodeFirst,
  decodeRow,
  decodeRows,
  epochSeconds,
} from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/wire"
import { and, desc, eq } from "drizzle-orm"
import {
  createInsertSchema,
  createSelectSchema,
  createUpdateSchema,
} from "drizzle-orm/effect-schema"
import { Context, Effect, Option, Layer, Schema } from "effect"
import { SecureRandom } from "effect/crypto"
import { Hex } from "effect/encoding"

import type { ProjectKeyError } from "../project/project-store.ts"
import { type ProjectKey, ProjectKeySchema, dsnOf } from "./model.ts"
import { projectKeys } from "./schema.ts"

export type CreateKeyInput = Pick<ProjectKey, "projectId" | "name">

export type UpdateKeyInput = Pick<ProjectKey, "name"> & {
  readonly enabled: Option.Option<ProjectKey["enabled"]>
}

const KeyRowSchema = createSelectSchema(projectKeys, {
  publicKey: ProjectKeySchema.fields.publicKey,
  projectId: ProjectKeySchema.fields.projectId,
  name: ProjectKeySchema.fields.name,
  createdAt: epochSeconds,
})

const encodeInsert = Schema.encodeEffect(
  createInsertSchema(projectKeys, { name: ProjectKeySchema.fields.name }),
)
const encodeUpdate = Schema.encodeEffect(
  createUpdateSchema(projectKeys, {
    name: Schema.OptionFromOptionalKey(Schema.String),
    enabled: Schema.OptionFromOptionalKey(Schema.Boolean),
  }),
)

const decodeKey = decodeRow(KeyRowSchema)
const decodeKeyFirst = decodeFirst(KeyRowSchema)
const decodeKeys = decodeRows(KeyRowSchema)

const withDsn =
  (ingestUrl: string) =>
  (key: Omit<ProjectKey, "dsn">): ProjectKey => ({ ...key, dsn: dsnOf(ingestUrl, key) })

/** @effect-expect-leaking Db */
export class ProjectKeyStore extends Context.Service<
  ProjectKeyStore,
  {
    readonly list: (
      projectId: ProjectId,
    ) => Effect.Effect<readonly ProjectKey[], ProjectKeyError, Db>
    readonly create: (input: CreateKeyInput) => Effect.Effect<ProjectKey, ProjectKeyError, Db>
    readonly update: (
      projectId: ProjectId,
      publicKey: string,
      input: UpdateKeyInput,
    ) => Effect.Effect<Option.Option<ProjectKey>, ProjectKeyError, Db>
    readonly remove: (
      projectId: ProjectId,
      publicKey: string,
    ) => Effect.Effect<Option.Option<ProjectKey>, ProjectKeyError, Db>
  }
>()("watchpost/projects/ProjectKeyStore") {
  static readonly layer = (options: { readonly ingestUrl: string }) =>
    Layer.effect(
      ProjectKeyStore,
      Effect.gen(function* () {
        const random = yield* SecureRandom.SecureRandom
        const toKey = withDsn(options.ingestUrl)

        return ProjectKeyStore.of({
          list: Effect.fn("ProjectKeyStore.list")(function* (projectId) {
            const db = yield* Db
            return yield* db
              .select()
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
            const bytes = yield* random.randomBytes(16)
            const publicKey = Hex.encode(bytes)
            const db = yield* Db
            const values = yield* encodeInsert({ publicKey, ...input }).pipe(atDecode)
            const [row] = yield* db
              .insert(projectKeys)
              .values(values)
              .onConflictDoNothing()
              .returning()
              .pipe(atDatabase)
            if (row === undefined) return yield* new InvalidError({ reason: "采集 key 生成冲突" })
            return yield* Effect.map(decodeKey(row), toKey)
          }),
          update: Effect.fn("ProjectKeyStore.update")(function* (projectId, publicKey, input) {
            const db = yield* Db
            const patch = yield* encodeUpdate(input).pipe(atDecode)
            const scope = and(
              eq(projectKeys.projectId, projectId),
              eq(projectKeys.publicKey, publicKey),
            )
            return yield* (
              Object.keys(patch).length === 0
                ? db.select().from(projectKeys).where(scope).limit(1)
                : db.update(projectKeys).set(patch).where(scope).returning()
            ).pipe(atDatabase, Effect.flatMap(decodeKeyFirst), Effect.map(Option.map(toKey)))
          }),
          remove: Effect.fn("ProjectKeyStore.remove")(function* (projectId, publicKey) {
            const db = yield* Db
            return yield* db
              .delete(projectKeys)
              .where(
                and(eq(projectKeys.projectId, projectId), eq(projectKeys.publicKey, publicKey)),
              )
              .returning()
              .pipe(atDatabase, Effect.flatMap(decodeKeyFirst), Effect.map(Option.map(toKey)))
          }),
        })
      }),
    )
}
