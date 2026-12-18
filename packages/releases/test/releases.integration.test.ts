import { assert } from "@effect/vitest"
import { EventIdSchema, type EventId } from "@watchpost/events/interfaces"
import { actionLogLayer, issueStoreLayer } from "@watchpost/issues/db"
import { groupReleases } from "@watchpost/issues/db/schema"
import { ActionLog, IssueStore } from "@watchpost/issues/service"
import { Database, Db, toDate } from "@watchpost/postgres"
import { ProjectIdSchema, type ProjectId } from "@watchpost/projects"
import { projects } from "@watchpost/projects/db/schema"
import { withTestPostgresLayer } from "@watchpost/testing/postgres"
import type { Cursor } from "@watchpost/wire"
import { and, eq } from "drizzle-orm"
import { integer, jsonb, snakeCase, text, timestamp, uuid } from "drizzle-orm/pg-core"
import { DateTime, Effect, Layer, Option, Schema } from "effect"

import { releaseStoreLayer } from "../src/db/index.ts"
import { releaseProjectEnvironments, releaseProjects, releases } from "../src/db/schema.ts"
import type { ReleaseSummary } from "../src/index.ts"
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

const combinedLayer = Layer.mergeAll(
  releaseStoreLayer,
  issueStoreLayer(testEventsTable),
  actionLogLayer,
)

const projectId = (value: string): ProjectId =>
  Option.getOrThrow(Schema.decodeOption(ProjectIdSchema)(value))

const eventId = (index: number): EventId =>
  Option.getOrThrow(Schema.decodeOption(EventIdSchema)(index.toString(16).padStart(32, "0")))

const inTx = <A, E>(effect: Effect.Effect<A, E, Db>) =>
  Database.use((database) => database.transaction(effect))

const seedProject = Effect.fnUntraced(function* (
  organizationId: string,
  id: ProjectId,
  slug: string,
) {
  const db = yield* Db
  yield* db
    .insert(projects)
    .values({
      id,
      organizationId,
      slug,
    })
    .pipe(Effect.orDie)
})

const ORG_A = "019845e1-682f-4b02-a706-3b2422d13c01"
const ORG_B = "019845e1-682f-4b02-a706-3b2422d13c02"

withTestPostgresLayer(
  "ReleaseStore 组织级唯一、时间范围与版本降级不变量",
  combinedLayer,
  (test) => {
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

          const first = yield* inTx(
            store.ensure({
              projectId: p1,
              version: "1.0.0",
              environment: Option.some("prod"),
              timestamp: 1_700_010_000,
            }),
          )
          assert.isTrue(Option.isSome(first))
          if (Option.isNone(first)) return

          const fromSecondProject = yield* inTx(
            store.ensure({
              projectId: p2,
              version: "1.0.0",
              environment: Option.some("prod"),
              timestamp: 1_700_010_500,
            }),
          )
          assert.isTrue(Option.isSome(fromSecondProject))
          if (Option.isNone(fromSecondProject)) return

          assert.strictEqual(fromSecondProject.value.id, first.value.id)
          assert.strictEqual(fromSecondProject.value.createdAt, 1_700_010_000)

          const lateOnP1 = yield* inTx(
            store.ensure({
              projectId: p1,
              version: "1.0.0",
              environment: Option.some("prod"),
              timestamp: 1_700_009_500,
            }),
          )
          const newerOnP1 = yield* inTx(
            store.ensure({
              projectId: p1,
              version: "1.0.0",
              environment: Option.some("prod"),
              timestamp: 1_700_011_000,
            }),
          )
          assert.isTrue(Option.isSome(lateOnP1))
          assert.isTrue(Option.isSome(newerOnP1))
          if (Option.isSome(lateOnP1) && Option.isSome(newerOnP1)) {
            assert.strictEqual(lateOnP1.value.createdAt, 1_700_010_000)
            assert.strictEqual(newerOnP1.value.createdAt, 1_700_010_000)
          }

          const otherOrg = yield* inTx(
            store.ensure({
              projectId: pOtherOrg,
              version: "1.0.0",
              environment: Option.some("prod"),
              timestamp: 1_700_012_000,
            }),
          )
          assert.isTrue(Option.isSome(otherOrg))
          if (Option.isSome(otherOrg)) {
            assert.notStrictEqual(otherOrg.value.id, first.value.id)
            assert.strictEqual(otherOrg.value.createdAt, 1_700_012_000)
          }

          const p1Detail = yield* store.detail(p1, "1.0.0")
          const p2Detail = yield* store.detail(p2, "1.0.0")
          assert.isTrue(Option.isSome(p1Detail))
          assert.isTrue(Option.isSome(p2Detail))
          if (Option.isSome(p1Detail) && Option.isSome(p2Detail)) {
            assert.strictEqual(p1Detail.value.created_at, 1_700_010_000)
            assert.strictEqual(p1Detail.value.first_seen, 1_700_009_500)
            assert.strictEqual(p1Detail.value.last_seen, 1_700_011_000)
            assert.strictEqual(p2Detail.value.first_seen, 1_700_010_500)
            assert.strictEqual(p2Detail.value.last_seen, 1_700_010_500)
          }
        }),
    )

    test.effect("非法版本跳过关联返回 None 且不写入任何行", () =>
      Effect.gen(function* () {
        const store = yield* ReleaseStore
        const db = yield* Db
        const p1 = projectId("1003")
        yield* seedProject(ORG_A, p1, "web")

        const invalidVersions = [
          "",
          "  ",
          "..",
          ".",
          "latest",
          "1.0/bad",
          "1.0\n2",
          "a".repeat(251),
        ]
        for (const version of invalidVersions) {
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

        const rows = yield* db.select().from(releases).pipe(Effect.orDie)
        assert.strictEqual(rows.length, 0)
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

          const first = yield* inTx(
            store.ensure({
              projectId: p1,
              version: "2.0.0",
              environment: Option.none(),
              timestamp: 1_700_020_000,
            }),
          )
          const second = yield* inTx(
            store.ensure({
              projectId: p1,
              version: "2.0.0",
              environment: Option.none(),
              timestamp: 1_700_020_100,
            }),
          )
          yield* inTx(
            store.ensure({
              projectId: p1,
              version: "2.0.0",
              environment: Option.some("prod"),
              timestamp: 1_700_020_200,
            }),
          )

          if (Option.isNone(first) || Option.isNone(second)) {
            assert.fail("合法 Release 应创建成功")
          }
          assert.strictEqual(second.value.id, first.value.id)

          yield* inTx(
            store.markNewIssue({
              projectId: p1,
              releaseId: first.value.id,
              environment: Option.none(),
              timestamp: 1_700_020_000,
            }),
          )
          yield* inTx(
            store.markNewIssue({
              projectId: p1,
              releaseId: first.value.id,
              environment: Option.none(),
              timestamp: 1_700_020_100,
            }),
          )
          yield* inTx(
            store.markNewIssue({
              projectId: p1,
              releaseId: first.value.id,
              environment: Option.some("prod"),
              timestamp: 1_700_020_200,
            }),
          )

          const envRows = yield* db
            .select()
            .from(releaseProjectEnvironments)
            .where(
              and(
                eq(releaseProjectEnvironments.releaseId, first.value.id),
                eq(releaseProjectEnvironments.projectId, p1),
              ),
            )
            .pipe(Effect.orDie)

          assert.strictEqual(envRows.length, 2)
          const emptyEnv = envRows.find((row) => row.environment === "")
          const prodEnv = envRows.find((row) => row.environment === "prod")
          assert.strictEqual(emptyEnv?.newIssuesCount, 2)
          assert.strictEqual(prodEnv?.newIssuesCount, 1)

          const summary = yield* store.detail(p1, "2.0.0")
          assert.isTrue(Option.isSome(summary))
          if (Option.isSome(summary)) {
            assert.strictEqual(summary.value.new_groups, 3)
          }
        }),
    )
  },
)

withTestPostgresLayer("ReleaseStore 与 IssueStore 跨包协同不变量", combinedLayer, (test) => {
  test.effect(
    "完整接入顺序下：旧 Release 被重开闸门拦下，新 Release 触发回归并可按 release 查 Issue 与反查版本，删 Issue 不删 Release",
    () =>
      Effect.gen(function* () {
        const releaseStore = yield* ReleaseStore
        const issueStore = yield* IssueStore
        const p1 = projectId("3001")
        yield* seedProject(ORG_A, p1, "web")

        const ingestWithRelease = (input: {
          readonly version: string
          readonly environment: Option.Option<string>
          readonly eventId: EventId
          readonly timestamp: number
        }) =>
          inTx(
            Effect.gen(function* () {
              const ensured = yield* releaseStore.ensure({
                projectId: p1,
                version: input.version,
                environment: input.environment,
                timestamp: input.timestamp,
              })
              const recorded = yield* issueStore.record({
                projectId: p1,
                type: "error",
                hash: "cross-pkg-hash",
                strategy: "exception:stacktrace",
                eventId: input.eventId,
                title: "ReferenceError: x is not defined",
                location: Option.none(),
                level: Option.some("error"),
                timestamp: input.timestamp,
                release: Option.map(ensured, (value) => ({ createdAt: value.createdAt })),
                userKey: Option.none(),
              })
              if (Option.isSome(ensured)) {
                yield* issueStore.recordRelease({
                  issueId: recorded.issueId,
                  releaseId: ensured.value.id,
                  environment: Option.getOrElse(input.environment, () => ""),
                  timestamp: input.timestamp,
                })
                if (recorded.isNew) {
                  yield* releaseStore.markNewIssue({
                    projectId: p1,
                    releaseId: ensured.value.id,
                    environment: input.environment,
                    timestamp: input.timestamp,
                  })
                }
              }
              return { ensured, recorded }
            }),
          )

        const baseNow = Math.floor(DateTime.toEpochMillis(yield* DateTime.now) / 1000)
        const first = yield* ingestWithRelease({
          version: "1.0.0",
          environment: Option.some("prod"),
          eventId: eventId(701),
          timestamp: baseNow - 60,
        })
        const issueId = first.recorded.issueId
        assert.isTrue(first.recorded.isNew)

        yield* inTx(
          issueStore.setStatus(
            p1,
            issueId,
            "resolved",
            "user-1",
            Option.some({ type: "in_next_release", anchorAt: baseNow }),
          ),
        )
        const log = yield* ActionLog
        const activities = yield* log.listForIssue(p1, issueId, 10, Option.none())
        const resolvedAt = activities.items.find(
          (item) => item.action.type === "status_changed" && item.action.status === "resolved",
        )?.position.occurredAt
        if (resolvedAt === undefined) {
          assert.fail("未读到解决活动时间")
        }

        yield* ingestWithRelease({
          version: "1.0.0",
          environment: Option.some("prod"),
          eventId: eventId(702),
          timestamp: resolvedAt + 60,
        })
        const afterOldRelease = yield* issueStore.get(p1, issueId, {
          environment: Option.none(),
          release: Option.none(),
          trend: Option.none(),
          start: Option.none(),
          end: Option.none(),
        })
        assert.strictEqual(afterOldRelease.status, "resolved")

        const second = yield* ingestWithRelease({
          version: "2.0.0",
          environment: Option.some("prod"),
          eventId: eventId(703),
          timestamp: resolvedAt + 120,
        })
        const afterNewRelease = yield* issueStore.get(p1, issueId, {
          environment: Option.none(),
          release: Option.none(),
          trend: Option.none(),
          start: Option.none(),
          end: Option.none(),
        })
        assert.strictEqual(afterNewRelease.status, "unresolved")

        const linkedReleases = yield* releaseStore.issueReleases(p1, issueId)
        assert.deepStrictEqual(
          linkedReleases.map((item) => item.version),
          ["2.0.0", "1.0.0"],
        )

        const foundV2 = yield* releaseStore.find(p1, "2.0.0")
        assert.isTrue(Option.isSome(foundV2))
        assert.deepStrictEqual(
          foundV2,
          Option.map(second.ensured, (value) => value.id),
        )

        yield* inTx(issueStore.delete(p1, issueId, "admin-1"))
        const v2StillExists = yield* releaseStore.detail(p1, "2.0.0")
        assert.isTrue(Option.isSome(v2StillExists))
      }),
  )
})

withTestPostgresLayer("ReleaseStore 列表分页与保留期清理不变量", combinedLayer, (test) => {
  test.effect("按 created_at 降序与 id 次级排序游标分页不重不漏，且支持版本号模糊查询", () =>
    Effect.gen(function* () {
      const store = yield* ReleaseStore
      const p1 = projectId("4001")
      yield* seedProject(ORG_A, p1, "web")

      const specs = [
        { version: "app@1.0.0", timestamp: 1_700_040_100 },
        { version: "app@1.1.0", timestamp: 1_700_040_200 },
        { version: "app@1.2.0", timestamp: 1_700_040_200 },
        { version: "web@2.0.0", timestamp: 1_700_040_300 },
        { version: "web@2.1.0", timestamp: 1_700_040_400 },
      ]
      for (const spec of specs) {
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

      const paged: ReleaseSummary[] = []
      let cursor: Option.Option<Cursor> = Option.none()
      for (let guard = 0; guard < 10; guard += 1) {
        const page = yield* store.list({
          projectId: p1,
          query: Option.none(),
          cursor,
          limit: 2,
        })
        paged.push(...page.releases)
        if (Option.isNone(page.nextCursor)) break
        cursor = page.nextCursor
      }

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

        const expiredBoth = yield* inTx(
          releaseStore.ensure({
            projectId: p1,
            version: "expired-shared",
            environment: Option.none(),
            timestamp: cutoff - 100,
          }),
        )
        yield* inTx(
          releaseStore.ensure({
            projectId: p2,
            version: "expired-shared",
            environment: Option.none(),
            timestamp: cutoff - 50,
          }),
        )

        const boundary = yield* inTx(
          releaseStore.ensure({
            projectId: p1,
            version: "at-boundary",
            environment: Option.none(),
            timestamp: cutoff,
          }),
        )

        const sharedWithActive = yield* inTx(
          releaseStore.ensure({
            projectId: p1,
            version: "shared-with-active",
            environment: Option.none(),
            timestamp: cutoff - 200,
          }),
        )
        yield* inTx(
          releaseStore.ensure({
            projectId: p2,
            version: "shared-with-active",
            environment: Option.none(),
            timestamp: cutoff + 200,
          }),
        )

        if (
          Option.isNone(expiredBoth) ||
          Option.isNone(boundary) ||
          Option.isNone(sharedWithActive)
        ) {
          assert.fail("测试 Release 准备失败")
        }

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
            release: Option.none(),
            userKey: Option.none(),
          }),
        )
        yield* inTx(
          issueStore.recordRelease({
            issueId,
            releaseId: expiredBoth.value.id,
            environment: "",
            timestamp: cutoff - 100,
          }),
        )
        yield* inTx(
          issueStore.recordRelease({
            issueId,
            releaseId: sharedWithActive.value.id,
            environment: "",
            timestamp: cutoff - 200,
          }),
        )

        const removed = yield* releaseStore.prune(toDate(cutoff), 50)
        assert.deepStrictEqual(removed, [expiredBoth.value.id])

        const forgotten = yield* issueStore.forgetReleases(removed)
        assert.strictEqual(forgotten, 1)

        assert.isTrue(Option.isNone(yield* releaseStore.detail(p1, "expired-shared")))
        assert.isTrue(Option.isSome(yield* releaseStore.detail(p1, "at-boundary")))
        assert.isTrue(
          Option.isSome(yield* releaseStore.detail(p2, "shared-with-active")),
          "共享 Release 在其他项目仍活跃时不应被误删",
        )

        const remainingProjectLinks = yield* db
          .select()
          .from(releaseProjects)
          .where(eq(releaseProjects.releaseId, sharedWithActive.value.id))
          .pipe(Effect.orDie)
        assert.strictEqual(remainingProjectLinks.length, 2)

        const remainingGroupLinks = yield* db
          .select()
          .from(groupReleases)
          .where(eq(groupReleases.issueId, issueId))
          .pipe(Effect.orDie)
        assert.deepStrictEqual(
          remainingGroupLinks.map((row) => row.releaseId),
          [sharedWithActive.value.id],
        )
      }),
  )
})
