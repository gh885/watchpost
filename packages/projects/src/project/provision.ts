import { InvalidError, type UnavailableError } from "@watchpost/failure"
import { Database, Db, atDatabase } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/wire"
import { Effect, Option } from "effect"
import { SecureRandom } from "effect/crypto"
import { Hex } from "effect/encoding"

import type { CreateProjectInput, ProjectConfig, ProjectProfile } from "./model.ts"
import { enabledProject, insertProjectGraph, projectConfigPatch } from "./mutations.ts"
import { type ConfigPatch } from "./patch.ts"
import type { ProjectError, UpdateProjectConfigInput } from "./project-store.ts"
import { projects } from "./schema.ts"

export type ProvisionProjectInput = CreateProjectInput &
  Pick<ProjectProfile, "projectId"> &
  Pick<ProjectConfig, "projectRoot">

export type ProvisionError = InvalidError | UnavailableError

export type ProvisionedProject = {
  readonly projectId: ProjectId
  readonly publicKey: string
}

export const provisionProject = Effect.fn("projects.provision")(function* (
  input: ProvisionProjectInput,
): Effect.fn.Return<ProvisionedProject, ProvisionError, Database | Db | SecureRandom.SecureRandom> {
  const database = yield* Database
  const random = yield* SecureRandom.SecureRandom
  const bytes = yield* random.randomBytes(16)
  const publicKey = Hex.encode(bytes)
  yield* database.transaction(
    Effect.flatMap(Db, (tx) =>
      insertProjectGraph(tx, {
        projectId: input.projectId,
        organizationId: input.organizationId,
        slug: input.slug,
        teamIds: input.teamIds,
        publicKey,
        platform: input.platform,
        projectRoot: input.projectRoot,
      }),
    ),
  )
  return { projectId: input.projectId, publicKey }
})

export type ConfigureProjectInput = Pick<ProjectProfile, "projectId"> &
  Pick<UpdateProjectConfigInput, "projectRoot" | "eventQuotaPerHour" | "transactionQuotaPerHour">

export type ConfiguredProject = {
  readonly projectId: ProjectId
  readonly configRevision: number
}

const requirePositiveQuota = (patch: ConfigPatch<number>, label: string) =>
  patch._tag === "Set" && patch.value <= 0
    ? Effect.fail(new InvalidError({ reason: `${label} 必须为正整数` }))
    : Effect.void

export const configureProject = Effect.fn("projects.configure")(function* (
  input: ConfigureProjectInput,
): Effect.fn.Return<Option.Option<ConfiguredProject>, ProjectError, Db> {
  if (
    input.projectRoot._tag === "Keep" &&
    input.eventQuotaPerHour._tag === "Keep" &&
    input.transactionQuotaPerHour._tag === "Keep"
  ) {
    return yield* new InvalidError({ reason: "至少需要修改一项配置" })
  }
  yield* requirePositiveQuota(input.eventQuotaPerHour, "eventQuotaPerHour")
  yield* requirePositiveQuota(input.transactionQuotaPerHour, "transactionQuotaPerHour")
  const db = yield* Db
  const [row] = yield* db
    .update(projects)
    .set(
      projectConfigPatch({
        ...input,
        allowedDomains: Option.none(),
        filters: Option.none(),
      }),
    )
    .where(enabledProject(input.projectId))
    .returning({ configRevision: projects.configRevision })
    .pipe(atDatabase)
  return row === undefined
    ? Option.none()
    : Option.some({ projectId: input.projectId, configRevision: row.configRevision })
})
