import { type OrganizationId, type ProjectId, type TeamId } from "./model.ts"
import { Database, Db, toUnavailable } from "@watchpost/postgres"
import { Effect, Option } from "effect"
import { InvalidError, UnavailableError } from "@watchpost/model"
import { SecureRandom } from "effect/crypto"
import type { ProjectSlug } from "./project.ts"
import { projectKeys, projects, projectTeams } from "./postgres/schema.ts"

export type ProvisionProjectInput = {
  readonly projectId: ProjectId
  readonly organizationId: OrganizationId
  readonly slug: ProjectSlug
  readonly teamIds: readonly TeamId[]
  readonly projectRoot: Option.Option<string>
}

export type ProvisionError = InvalidError | UnavailableError

export type ProvisionedProject = {
  readonly projectId: ProjectId
  readonly publicKey: string
}

const isProvisionError = (cause: unknown): cause is ProvisionError =>
  cause instanceof InvalidError || cause instanceof UnavailableError

const toProvisionError = (cause: unknown) =>
  isProvisionError(cause) ? cause : toUnavailable(cause)

export const provisionProject = Effect.fn("projects.provision")(function* (
  input: ProvisionProjectInput,
): Effect.fn.Return<ProvisionedProject, ProvisionError, Database | Db | SecureRandom.SecureRandom> {
  if (input.teamIds.length === 0) {
    return yield* new InvalidError({ reason: "项目必须至少属于一个 team" })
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
          projectRoot: Option.getOrNull(input.projectRoot),
        })
        yield* db
          .insert(projectTeams)
          .values(input.teamIds.map((teamId) => ({ projectId: input.projectId, teamId })))
        yield* db.insert(projectKeys).values({ projectId: input.projectId, publicKey })
      }),
    )
    .pipe(Effect.mapError(toProvisionError))
  return { projectId: input.projectId, publicKey }
})
