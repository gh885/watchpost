import { type OrganizationId, type ProjectId, type TeamId } from "./model.ts"
import { Database, Db } from "@watchpost/postgres"
import { Effect, Schema } from "effect"
import { failureCodeSchema } from "@watchpost/model"
import { SecureRandom } from "effect/crypto"
import type { ProjectSlug } from "./project.ts"
import { projectKeys, projects, projectTeams } from "./postgres/schema.ts"

export type ProvisionProjectInput = {
  readonly projectId: ProjectId
  readonly organizationId: OrganizationId
  readonly slug: ProjectSlug
  readonly teamIds: readonly TeamId[]
  readonly projectRoot: string | undefined
}

export class ProvisionError extends Schema.TaggedError<
  ProvisionError,
  { readonly brand: unique symbol }
>()("ProvisionError", {
  code: failureCodeSchema(["Invalid", "Unavailable"]),
  cause: Schema.Defect(),
}) {}

export type ProvisionedProject = {
  readonly projectId: ProjectId
  readonly publicKey: string
}

const unavailable = (cause: unknown) =>
  cause instanceof ProvisionError ? cause : new ProvisionError({ code: "Unavailable", cause })

export const provisionProject = Effect.fn("projects.provision")(function* (
  input: ProvisionProjectInput,
): Effect.fn.Return<ProvisionedProject, ProvisionError, Database | Db | SecureRandom.SecureRandom> {
  if (input.teamIds.length === 0) {
    return yield* new ProvisionError({
      code: "Invalid",
      cause: new Error("项目必须至少属于一个 team"),
    })
  }
  const databaseLayer = yield* Database
  const random = yield* SecureRandom.SecureRandom
  const publicKey = (yield* random.uuidV4()).replaceAll("-", "")
  yield* databaseLayer
    .transaction(
      Effect.gen(function* () {
        const db = yield* Db
        yield* db.insert(projects).values({
          id: input.projectId,
          organizationId: input.organizationId,
          slug: input.slug,
          projectRoot: input.projectRoot ?? null,
        })
        yield* db
          .insert(projectTeams)
          .values(input.teamIds.map((teamId) => ({ projectId: input.projectId, teamId })))
        yield* db.insert(projectKeys).values({ projectId: input.projectId, publicKey })
      }),
    )
    .pipe(Effect.mapError(unavailable))
  return { projectId: input.projectId, publicKey }
})
