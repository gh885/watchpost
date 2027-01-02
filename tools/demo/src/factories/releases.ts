import { faker } from "@faker-js/faker"
import { OrganizationIdSchema, ProjectIdSchema } from "@watchpost/contract"
import { Database } from "@watchpost/postgres"
import type { CommitPatchInput, ReleaseCommitInput, ReleaseStatus } from "@watchpost/releases"
import { ReleaseStore } from "@watchpost/releases/db"
import { DateTime, Effect, Option, Schema } from "effect"

import {
  DEMO_MANAGER_EMAIL,
  DEMO_MEMBER_A_EMAIL,
  DEMO_MEMBER_B_EMAIL,
  DEMO_OWNER_EMAIL,
  DEMO_PROJECTS,
  DEMO_RELEASES,
  DEMO_USERS,
  type DemoEmail,
} from "../scenario.ts"
import type { DemoIdentity } from "./identity.ts"

export type DemoReleaseSeed = {
  readonly releases: number
  readonly commits: number
  readonly deploys: number
}

type ReleaseDefinition = {
  readonly version: (typeof DEMO_RELEASES)[number]
  readonly status: ReleaseStatus
  readonly releasedDaysAgo: number
  readonly commits: readonly {
    readonly repository: string
    readonly message: string
    readonly authorEmail: DemoEmail
    readonly files: readonly CommitPatchInput[]
  }[]
}

const RELEASE_DEFINITIONS: readonly ReleaseDefinition[] = [
  {
    version: DEMO_RELEASES[0],
    status: "open",
    releasedDaysAgo: 2,
    commits: [
      {
        repository: "watchpost/storefront-web",
        message: "fix(storefront): validate postal code before checkout",
        authorEmail: DEMO_OWNER_EMAIL,
        files: [{ path: "src/checkout/address.ts", type: "M" }],
      },
      {
        repository: "watchpost/storefront-web",
        message: "feat(storefront): guard missing cart snapshot",
        authorEmail: DEMO_MEMBER_A_EMAIL,
        files: [
          { path: "src/cart/CartSummary.tsx", type: "M" },
          { path: "src/cart/CartFallback.tsx", type: "A" },
        ],
      },
      {
        repository: "watchpost/checkout-api",
        message: "fix(checkout-api): retry payment provider timeout",
        authorEmail: DEMO_MANAGER_EMAIL,
        files: [{ path: "app/payments/gateway.py", type: "M" }],
      },
      {
        repository: "watchpost/billing-worker",
        message: "fix(billing-worker): bound invoice lock wait",
        authorEmail: DEMO_MEMBER_B_EMAIL,
        files: [
          { path: "internal/billing/lock.go", type: "M" },
          { path: "internal/legacy/lock_old.go", type: "D" },
        ],
      },
    ],
  },
  {
    version: DEMO_RELEASES[1],
    status: "archived",
    releasedDaysAgo: 9,
    commits: [
      {
        repository: "watchpost/storefront-web",
        message: "fix(storefront): restore product search parser",
        authorEmail: DEMO_OWNER_EMAIL,
        files: [{ path: "src/search/parser.ts", type: "M" }],
      },
      {
        repository: "watchpost/storefront-web",
        message: "chore(storefront): remove unused analytics tracker",
        authorEmail: DEMO_MEMBER_A_EMAIL,
        files: [{ path: "src/analytics/track.ts", type: "D" }],
      },
      {
        repository: "watchpost/checkout-api",
        message: "feat(checkout-api): add order lookup endpoint",
        authorEmail: DEMO_MANAGER_EMAIL,
        files: [
          { path: "app/orders/routes.py", type: "A" },
          { path: "app/orders/repository.py", type: "M" },
        ],
      },
      {
        repository: "watchpost/billing-worker",
        message: "fix(billing-worker): avoid ledger deadlock on retry",
        authorEmail: DEMO_MEMBER_B_EMAIL,
        files: [{ path: "internal/ledger/post.go", type: "M" }],
      },
    ],
  },
]

const decodeOrganizationId = Schema.decodeUnknownEffect(OrganizationIdSchema)
const decodeProjectId = Schema.decodeUnknownEffect(ProjectIdSchema)

const authorNameOf = (email: DemoEmail) =>
  DEMO_USERS.find((user) => user.email === email)?.name ?? "Demo User"

const makeCommitId = () => faker.string.hexadecimal({ length: 40, casing: "lower", prefix: "" })

export const seedReleases = Effect.fn("demo.seedReleases")(function* (identity: DemoIdentity) {
  const store = yield* ReleaseStore
  const database = yield* Database
  const organizationId = yield* decodeOrganizationId(identity.organizationId).pipe(Effect.orDie)
  const projectIds = yield* Effect.forEach(
    DEMO_PROJECTS,
    (project) => decodeProjectId(project.id).pipe(Effect.orDie),
    { concurrency: 1 },
  )
  const now = yield* Effect.map(DateTime.now, DateTime.toEpochSeconds)

  let commitTotal = 0
  let deployTotal = 0
  for (const definition of RELEASE_DEFINITIONS) {
    const releasedAt = now - definition.releasedDaysAgo * 86_400
    const createdAt = releasedAt - 6 * 3_600
    const { release } = yield* database.transaction(
      store.create({
        organizationId,
        version: definition.version,
        projectIds,
        url: Option.some(
          `https://github.com/watchpost/watchpost/releases/tag/${definition.version}`,
        ),
        releasedAt: Option.some(releasedAt),
        status: Option.some(definition.status),
        createdAt,
      }),
    )
    const commits: readonly ReleaseCommitInput[] = definition.commits.map((commit, index) => ({
      id: makeCommitId(),
      repository: commit.repository,
      message: Option.some(commit.message),
      authorName: Option.some(authorNameOf(commit.authorEmail)),
      authorEmail: Option.some(commit.authorEmail),
      committedAt: Option.some(releasedAt - (definition.commits.length - index) * 3_600),
      patchSet: commit.files,
    }))
    commitTotal += yield* database.transaction(store.setCommits(release.id, commits))

    for (const environment of ["staging", "production"] as const) {
      const finished = environment === "production" ? releasedAt : releasedAt - 4 * 3_600
      yield* database.transaction(
        store.createDeploy({
          releaseId: release.id,
          organizationId,
          projectIds,
          environment,
          name: Option.some(`deploy-${definition.version}-${environment}`),
          url: Option.some(`https://deploys.example.com/${definition.version}/${environment}`),
          dateStarted: Option.some(finished - 600),
          dateFinished: finished,
        }),
      )
      deployTotal += 1
    }
  }

  return {
    releases: RELEASE_DEFINITIONS.length,
    commits: commitTotal,
    deploys: deployTotal,
  } satisfies DemoReleaseSeed
})
