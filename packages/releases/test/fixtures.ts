import { IssueStore } from "@watchpost/issues/db"
import { Db } from "@watchpost/postgres"
import { projects } from "@watchpost/projects/db"
import { collectCursorPages, expectSome } from "@watchpost/testing/effect"
import { organizationId } from "@watchpost/testing/ids"
import { inTx } from "@watchpost/testing/postgres"
import { type Cursor, type OrganizationId, type ProjectId } from "@watchpost/wire"
import { Effect, Layer, Option } from "effect"

import { ReleaseStore } from "../src/db.ts"
import type { ReleaseCommitInput, ReleaseStatus } from "../src/index.ts"

export const ORG_A = organizationId("019845e1-682f-4b02-a706-3b2422d13c01")
export const ORG_B = organizationId("019845e1-682f-4b02-a706-3b2422d13c02")

export const releasesLayer = Layer.merge(ReleaseStore.layer, IssueStore.layer)

export const seedProject = Effect.fnUntraced(function* (
  organization: OrganizationId,
  id: ProjectId,
  slug: string,
) {
  const db = yield* Db
  yield* db.insert(projects).values({ id, organizationId: organization, slug }).pipe(Effect.orDie)
})

export const commit = (
  id: string,
  timestamp?: number,
  overrides: Partial<ReleaseCommitInput> = {},
): ReleaseCommitInput => ({
  id,
  repository: "watchpost/app",
  message: Option.some(`commit ${id}`),
  authorName: Option.some("Ada"),
  authorEmail: Option.some("ada@example.com"),
  committedAt: Option.fromUndefinedOr(timestamp),
  patchSet: [],
  ...overrides,
})

export const ids = (deploys: readonly { readonly id: string }[]) => deploys.map((item) => item.id)

export const createdRelease = Effect.fnUntraced(function* (options: {
  readonly organization?: OrganizationId
  readonly version: string
  readonly projectIds: readonly ProjectId[]
  readonly createdAt: number
  readonly url?: string
  readonly releasedAt?: number
  readonly status?: ReleaseStatus
}) {
  const store = yield* ReleaseStore
  return yield* inTx(
    store.create({
      organizationId: options.organization ?? ORG_A,
      version: options.version,
      projectIds: options.projectIds,
      url: Option.fromUndefinedOr(options.url),
      releasedAt: Option.fromUndefinedOr(options.releasedAt),
      status: Option.fromUndefinedOr(options.status),
      createdAt: options.createdAt,
    }),
  )
})

export const ensureRelease = (
  projectId: ProjectId,
  version: string,
  timestamp: number,
  environment: Option.Option<string> = Option.none(),
) =>
  Effect.flatMap(ReleaseStore, (store) =>
    Effect.map(inTx(store.ensure({ projectId, version, environment, timestamp })), (release) =>
      expectSome(release),
    ),
  )

export const listReleasePages = (projectId: ProjectId, limit: number) =>
  Effect.flatMap(ReleaseStore, (store) =>
    collectCursorPages((cursor: Option.Option<Cursor>) =>
      Effect.map(store.list({ projectId, query: Option.none(), cursor, limit }), (page) => ({
        items: page.releases,
        nextCursor: page.nextCursor,
      })),
    ),
  )
