import { InvalidError, type UnavailableError } from "@watchpost/failure"
import { Database, Db, atDatabase } from "@watchpost/postgres"
import { Effect, Option } from "effect"
import { SecureRandom } from "effect/crypto"
import { Hex } from "effect/encoding"

import type { CreateProjectInput, ProjectConfig, ProjectId, ProjectProfile } from "./model.ts"
import { enabledProject, insertProjectGraph, projectConfigPatch } from "./mutations.ts"
import type { ProjectError, UpdateProjectConfigInput } from "./service.ts"
import { projects } from "./tables.ts"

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
  if (input.teamIds.length === 0) {
    return yield* new InvalidError({ reason: "项目必须至少属于一个 team" })
  }
  const database = yield* Database
  const random = yield* SecureRandom.SecureRandom
  const publicKey = Hex.encode(yield* random.randomBytes(16))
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

const requirePositiveQuota = (value: Option.Option<Option.Option<number>>, label: string) =>
  Option.isSome(value) && Option.isSome(value.value) && value.value.value <= 0
    ? Effect.fail(new InvalidError({ reason: `${label} 必须为正整数` }))
    : Effect.void

export const configureProject = Effect.fn("projects.configure")(function* (
  input: ConfigureProjectInput,
): Effect.fn.Return<Option.Option<ConfiguredProject>, ProjectError, Db> {
  if (
    Option.isNone(input.projectRoot) &&
    Option.isNone(input.eventQuotaPerHour) &&
    Option.isNone(input.transactionQuotaPerHour)
  ) {
    return yield* new InvalidError({ reason: "至少需要修改一项配置" })
  }
  yield* requirePositiveQuota(input.eventQuotaPerHour, "eventQuotaPerHour")
  yield* requirePositiveQuota(input.transactionQuotaPerHour, "transactionQuotaPerHour")
  const [row] = yield* (yield* Db)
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
