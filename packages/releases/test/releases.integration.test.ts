import { assert, describe } from "@effect/vitest"
import { EventIdSchema, type EventId } from "@watchpost/events/interfaces"
import { issueStoreLayer } from "@watchpost/issues/db"
import { groupReleases } from "@watchpost/issues/db/schema"
import { IssueStore } from "@watchpost/issues/service"
import { Db, toDate } from "@watchpost/postgres"
import {
  OrganizationIdSchema,
  ProjectIdSchema,
  type OrganizationId,
  type ProjectId,
} from "@watchpost/projects"
import { projects } from "@watchpost/projects/db/schema"
import { collectCursorPages, expectSome, makeDecoder } from "@watchpost/testing/effect"
import { inTx, withTestPostgresLayer } from "@watchpost/testing/postgres"
import type { Cursor } from "@watchpost/wire"
import { and, eq } from "drizzle-orm"
import { integer, jsonb, snakeCase, text, timestamp, uuid } from "drizzle-orm/pg-core"
import { Effect, Layer, Option } from "effect"

import { releaseStoreLayer } from "../src/db/index.ts"
import { releaseProjectEnvironments, releaseProjects, releases } from "../src/db/schema.ts"
import { ReleaseStore } from "../src/service.ts"

const testEventsTable = snakeCase.table("events", {
  id: uuid().primaryKey().defaultRandom(),
  projectId: text().notNull(),
  eventId: text().notNull(),
  receivedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  timestamp: timestamp({ withTimezone: true }).notNull(),
  type: text().notNull(),
  level: text(),
  environment: text(),
  release: text(),
  userKey: text(),
  browser: text(),
  os: text(),
  device: text(),
  url: text(),
  transaction: text(),
  traceId: text(),
  platform: text(),
  issueId: uuid().notNull(),
  configRevision: integer().notNull(),
  grouping: jsonb().$type<Record<string, unknown>>().notNull(),
  title: text().notNull(),
  tags: jsonb().$type<Readonly<Record<string, string>>>().notNull().default({}),
})

const combinedLayer = Layer.merge(releaseStoreLayer, issueStoreLayer(testEventsTable))

const projectId = makeDecoder(ProjectIdSchema)
const orgId = makeDecoder(OrganizationIdSchema)
const decodeEventId = makeDecoder(EventIdSchema)
const eventId = (index: number): EventId => decodeEventId(index.toString(16).padStart(32, "0"))

const seedProject = Effect.fnUntraced(function* (
  organizationId: OrganizationId,
  id: ProjectId,
  slug: string,
) {
  const db = yield* Db
  yield* db.insert(projects).values({ id, organizationId, slug }).pipe(Effect.orDie)
})

const ORG_A = orgId("019845e1-682f-4b02-a706-3b2422d13c01")
const ORG_B = orgId("019845e1-682f-4b02-a706-3b2422d13c02")

withTestPostgresLayer("ReleaseStore 存储不变量", combinedLayer, (test) => {
  describe("组织级唯一、时间范围与版本降级", () => {
    test.effect(
      "同组织多项目共享同一 Release 且 created_at 不可变，跨组织同名独立，乱序上报只扩充首末时间",
      () =>
        Effect.gen(function* () {
          const store = yield* ReleaseStore
          const p1 = projectId("1001")
          const p2 = projectId("1002")
          const pOtherOrg = projectId("2001")

          yield* seedProject(ORG_A, p1, "web")
          yield* seedProject(ORG_A, p2, "api")
          yield* seedProject(ORG_B, pOtherOrg, "web")

          const first = expectSome(
            yield* inTx(
              store.ensure({
                projectId: p1,
                version: "1.0.0",
                environment: Option.some("prod"),
                timestamp: 1_700_010_000,
              }),
            ),
          )
          const fromSecondProject = expectSome(
            yield* inTx(
              store.ensure({
                projectId: p2,
                version: "1.0.0",
                environment: Option.some("prod"),
                timestamp: 1_700_010_500,
              }),
            ),
          )
          assert.strictEqual(fromSecondProject.id, first.id)
          assert.strictEqual(fromSecondProject.createdAt, 1_700_010_000)

          const lateOnP1 = expectSome(
            yield* inTx(
              store.ensure({
                projectId: p1,
                version: "1.0.0",
                environment: Option.some("prod"),
                timestamp: 1_700_009_500,
              }),
            ),
          )
          const newerOnP1 = expectSome(
            yield* inTx(
              store.ensure({
                projectId: p1,
                version: "1.0.0",
                environment: Option.some("prod"),
                timestamp: 1_700_011_000,
              }),
            ),
          )
          assert.strictEqual(lateOnP1.createdAt, 1_700_010_000)
          assert.strictEqual(newerOnP1.createdAt, 1_700_010_000)

          const otherOrg = expectSome(
            yield* inTx(
              store.ensure({
                projectId: pOtherOrg,
                version: "1.0.0",
                environment: Option.some("prod"),
                timestamp: 1_700_012_000,
              }),
            ),
          )
          assert.notStrictEqual(otherOrg.id, first.id)
          assert.strictEqual(otherOrg.createdAt, 1_700_012_000)

          const p1Detail = expectSome(yield* store.detail(p1, "1.0.0"))
          const p2Detail = expectSome(yield* store.detail(p2, "1.0.0"))
          assert.strictEqual(p1Detail.created_at, 1_700_010_000)
          assert.strictEqual(p1Detail.first_seen, 1_700_009_500)
          assert.strictEqual(p1Detail.last_seen, 1_700_011_000)
          assert.strictEqual(p2Detail.first_seen, 1_700_010_500)
          assert.strictEqual(p2Detail.last_seen, 1_700_010_500)
        }),
    )

    test.effect("非法版本跳过关联返回 None 且不写入任何行", () =>
      Effect.gen(function* () {
        const store = yield* ReleaseStore
        const db = yield* Db
        const p1 = projectId("1003")
        yield* seedProject(ORG_A, p1, "web")

        for (const version of ["  ", "latest", "1.0/bad"]) {
          const result = yield* inTx(
            store.ensure({
              projectId: p1,
              version,
              environment: Option.none(),
              timestamp: 1_700_010_000,
            }),
          )
          assert.isTrue(Option.isNone(result), `预期非法版本返回 None：${version}`)
        }

        assert.strictEqual((yield* db.select().from(releases).pipe(Effect.orDie)).length, 0)
      }),
    )

    test.effect(
      "缺失 environment 归并为空串维护唯一键，markNewIssue 准确累加项目与环境新问题计数",
      () =>
        Effect.gen(function* () {
          const store = yield* ReleaseStore
          const db = yield* Db
          const p1 = projectId("1004")
          yield* seedProject(ORG_A, p1, "web")

          const first = expectSome(
            yield* inTx(
              store.ensure({
                projectId: p1,
                version: "2.0.0",
                environment: Option.none(),
                timestamp: 1_700_020_000,
              }),
            ),
          )
          const second = expectSome(
            yield* inTx(
              store.ensure({
                projectId: p1,
                version: "2.0.0",
                environment: Option.none(),
                timestamp: 1_700_020_100,
              }),
            ),
          )
          yield* inTx(
            store.ensure({
              projectId: p1,
              version: "2.0.0",
              environment: Option.some("prod"),
              timestamp: 1_700_020_200,
            }),
          )
          assert.strictEqual(second.id, first.id)

          yield* inTx(
            store.markNewIssue({
              projectId: p1,
              releaseId: first.id,
              environment: Option.none(),
              timestamp: 1_700_020_000,
            }),
          )
          yield* inTx(
            store.markNewIssue({
              projectId: p1,
              releaseId: first.id,
              environment: Option.none(),
              timestamp: 1_700_020_100,
            }),
          )
          yield* inTx(
            store.markNewIssue({
              projectId: p1,
              releaseId: first.id,
              environment: Option.some("prod"),
              timestamp: 1_700_020_200,
            }),
          )

          const envRows = yield* db
            .select()
            .from(releaseProjectEnvironments)
            .where(
              and(
                eq(releaseProjectEnvironments.releaseId, first.id),
                eq(releaseProjectEnvironments.projectId, p1),
              ),
            )
            .pipe(Effect.orDie)

          assert.strictEqual(envRows.length, 2)
          assert.strictEqual(envRows.find((row) => row.environment === "")?.newIssuesCount, 2)
          assert.strictEqual(envRows.find((row) => row.environment === "prod")?.newIssuesCount, 1)
          assert.strictEqual(expectSome(yield* store.detail(p1, "2.0.0")).new_groups, 3)
        }),
    )
  })

  describe("Issue 关联反查、列表分页与保留期清理", () => {
    test.effect("issueReleases 按版本关联倒序返回，find 可反查 ID，删除 Issue 不删 Release", () =>
      Effect.gen(function* () {
        const releaseStore = yield* ReleaseStore
        const issueStore = yield* IssueStore
        const p1 = projectId("3001")
        yield* seedProject(ORG_A, p1, "web")

        const v1 = expectSome(
          yield* inTx(
            releaseStore.ensure({
              projectId: p1,
              version: "1.0.0",
              environment: Option.some("prod"),
              timestamp: 1_700_030_000,
            }),
          ),
        )
        const v2 = expectSome(
          yield* inTx(
            releaseStore.ensure({
              projectId: p1,
              version: "2.0.0",
              environment: Option.some("prod"),
              timestamp: 1_700_030_100,
            }),
          ),
        )
        const { issueId } = yield* inTx(
          issueStore.record({
            projectId: p1,
            type: "error",
            hash: "release-link-hash",
            strategy: "exception:stacktrace",
            eventId: eventId(701),
            title: "ReferenceError: x is not defined",
            location: Option.none(),
            level: Option.some("error"),
            timestamp: 1_700_030_000,
            environment: Option.some("prod"),
            release: Option.some({ createdAt: v1.createdAt }),
            userKey: Option.none(),
          }),
        )
        yield* inTx(
          issueStore.recordRelease({
            issueId,
            releaseId: v1.id,
            environment: "prod",
            timestamp: 1_700_030_000,
          }),
        )
        yield* inTx(
          issueStore.recordRelease({
            issueId,
            releaseId: v2.id,
            environment: "prod",
            timestamp: 1_700_030_100,
          }),
        )

        const linkedReleases = yield* releaseStore.issueReleases(p1, issueId)
        assert.deepStrictEqual(
          linkedReleases.map((item) => item.version),
          ["2.0.0", "1.0.0"],
        )
        assert.deepStrictEqual(yield* releaseStore.find(p1, "2.0.0"), Option.some(v2.id))

        yield* inTx(issueStore.delete(p1, issueId, "admin-1"))
        assert.isTrue(Option.isSome(yield* releaseStore.detail(p1, "2.0.0")))
      }),
    )

    test.effect("按 created_at 降序与 id 次级排序游标分页不重不漏，且支持版本号模糊查询", () =>
      Effect.gen(function* () {
        const store = yield* ReleaseStore
        const p1 = projectId("4001")
        yield* seedProject(ORG_A, p1, "web")

        for (const spec of [
          { version: "app@1.0.0", timestamp: 1_700_040_100 },
          { version: "app@1.1.0", timestamp: 1_700_040_200 },
          { version: "app@1.2.0", timestamp: 1_700_040_200 },
          { version: "web@2.0.0", timestamp: 1_700_040_300 },
          { version: "web@2.1.0", timestamp: 1_700_040_400 },
        ]) {
          yield* inTx(
            store.ensure({
              projectId: p1,
              version: spec.version,
              environment: Option.none(),
              timestamp: spec.timestamp,
            }),
          )
        }

        const full = yield* store.list({
          projectId: p1,
          query: Option.none(),
          cursor: Option.none(),
          limit: 50,
        })
        assert.strictEqual(full.releases.length, 5)
        assert.isTrue(Option.isNone(full.nextCursor))

        const paged = yield* collectCursorPages((cursor: Option.Option<Cursor>) =>
          Effect.map(
            store.list({ projectId: p1, query: Option.none(), cursor, limit: 2 }),
            (page) => ({ items: page.releases, nextCursor: page.nextCursor }),
          ),
        )
        assert.deepStrictEqual(
          paged.map((item) => item.version),
          full.releases.map((item) => item.version),
        )

        const filtered = yield* store.list({
          projectId: p1,
          query: Option.some("WEB@"),
          cursor: Option.none(),
          limit: 50,
        })
        assert.deepStrictEqual(
          filtered.releases.map((item) => item.version),
          ["web@2.1.0", "web@2.0.0"],
        )
      }),
    )

    test.effect(
      "prune 按半开区间清理全过期 Release 并去重返回值，多项目共享时只要仍有活跃项目就不误删，并联动 forgetReleases 清除 group_releases",
      () =>
        Effect.gen(function* () {
          const releaseStore = yield* ReleaseStore
          const issueStore = yield* IssueStore
          const db = yield* Db
          const p1 = projectId("4002")
          const p2 = projectId("4003")
          yield* seedProject(ORG_A, p1, "web")
          yield* seedProject(ORG_A, p2, "api")

          const cutoff = 1_700_050_000

          const expiredBoth = expectSome(
            yield* inTx(
              releaseStore.ensure({
                projectId: p1,
                version: "expired-shared",
                environment: Option.none(),
                timestamp: cutoff - 100,
              }),
            ),
          )
          yield* inTx(
            releaseStore.ensure({
              projectId: p2,
              version: "expired-shared",
              environment: Option.none(),
              timestamp: cutoff - 50,
            }),
          )

          expectSome(
            yield* inTx(
              releaseStore.ensure({
                projectId: p1,
                version: "at-boundary",
                environment: Option.none(),
                timestamp: cutoff,
              }),
            ),
          )

          const sharedWithActive = expectSome(
            yield* inTx(
              releaseStore.ensure({
                projectId: p1,
                version: "shared-with-active",
                environment: Option.none(),
                timestamp: cutoff - 200,
              }),
            ),
          )
          yield* inTx(
            releaseStore.ensure({
              projectId: p2,
              version: "shared-with-active",
              environment: Option.none(),
              timestamp: cutoff + 200,
            }),
          )

          const { issueId } = yield* inTx(
            issueStore.record({
              projectId: p1,
              type: "error",
              hash: "prune-release-hash",
              strategy: "exception:stacktrace",
              eventId: eventId(801),
              title: "Error: prune",
              location: Option.none(),
              level: Option.some("error"),
              timestamp: cutoff - 100,
              environment: Option.none(),
              release: Option.none(),
              userKey: Option.none(),
            }),
          )
          yield* inTx(
            issueStore.recordRelease({
              issueId,
              releaseId: expiredBoth.id,
              environment: "",
              timestamp: cutoff - 100,
            }),
          )
          yield* inTx(
            issueStore.recordRelease({
              issueId,
              releaseId: sharedWithActive.id,
              environment: "",
              timestamp: cutoff - 200,
            }),
          )

          const removed = yield* releaseStore.prune(toDate(cutoff), 50)
          assert.deepStrictEqual(removed, [expiredBoth.id])
          assert.strictEqual(yield* issueStore.forgetReleases(removed), 1)

          assert.isTrue(Option.isNone(yield* releaseStore.detail(p1, "expired-shared")))
          assert.isTrue(Option.isSome(yield* releaseStore.detail(p1, "at-boundary")))
          assert.isTrue(
            Option.isSome(yield* releaseStore.detail(p2, "shared-with-active")),
            "共享 Release 在其他项目仍活跃时不应被误删",
          )

          const remainingProjectLinks = yield* db
            .select()
            .from(releaseProjects)
            .where(eq(releaseProjects.releaseId, sharedWithActive.id))
            .pipe(Effect.orDie)
          assert.strictEqual(remainingProjectLinks.length, 2)

          const remainingGroupLinks = yield* db
            .select()
            .from(groupReleases)
            .where(eq(groupReleases.issueId, issueId))
            .pipe(Effect.orDie)
          assert.deepStrictEqual(
            remainingGroupLinks.map((row) => row.releaseId),
            [sharedWithActive.id],
          )
        }),
    )
  })
})
