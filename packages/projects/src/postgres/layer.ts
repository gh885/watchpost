import { Db } from "@watchpost/postgres"
import { and, eq } from "drizzle-orm"
import { Effect, Layer, Schema } from "effect"
import { Digest } from "effect/crypto"
import { ProjectAccessSchema, ProjectConfigSchema, ProjectError, ProjectStore } from "../project.ts"
import { projectKeys, projects, projectTokens } from "./schema.ts"

const unavailable = (cause: unknown) => new ProjectError({ code: "Unavailable", cause })
const denied = () => new ProjectError({ code: "Denied", cause: undefined })

export const postgres = Layer.effect(
  ProjectStore,
  Effect.gen(function* () {
    const db = yield* Db
    const digest = yield* Digest.Digest
    const decode = Schema.decodeUnknownEffect(ProjectConfigSchema)
    const decodeAccess = Schema.decodeUnknownEffect(ProjectAccessSchema)

    return ProjectStore.of({
      authorize: Effect.fn("ProjectStore.authorize")(function* (projectId, key) {
        if (key === "") return yield* denied()
        const rows = yield* db
          .select({ revision: projects.configRevision, projectRoot: projects.projectRoot })
          .from(projectKeys)
          .innerJoin(projects, eq(projects.id, projectKeys.projectId))
          .where(
            and(
              eq(projectKeys.publicKey, key),
              eq(projectKeys.projectId, projectId),
              eq(projectKeys.enabled, true),
              eq(projects.enabled, true),
            ),
          )
          .limit(1)
          .pipe(Effect.mapError(unavailable))
        const row = rows[0]
        if (row === undefined) return yield* denied()
        return yield* decode({
          revision: row.revision,
          projectRoot: row.projectRoot ?? undefined,
        }).pipe(Effect.mapError((cause) => new ProjectError({ code: "Corrupt", cause })))
      }),
      authorizeToken: Effect.fn("ProjectStore.authorizeToken")(function* (token) {
        const hash = yield* digest.digestHex(Digest.sha256, new TextEncoder().encode(token))
        const rows = yield* db
          .select({ projectId: projectTokens.projectId, tokenId: projectTokens.id })
          .from(projectTokens)
          .innerJoin(projects, eq(projects.id, projectTokens.projectId))
          .where(
            and(
              eq(projectTokens.tokenHash, hash),
              eq(projectTokens.enabled, true),
              eq(projects.enabled, true),
            ),
          )
          .limit(1)
          .pipe(Effect.mapError(unavailable))
        const row = rows[0]
        if (row === undefined) return yield* denied()
        return yield* decodeAccess(row).pipe(
          Effect.mapError((cause) => new ProjectError({ code: "Corrupt", cause })),
        )
      }),
    })
  }),
)
