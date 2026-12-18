import { assert } from "@effect/vitest"
import { EventIdSchema, type EventId, type Location } from "@watchpost/events/interfaces"
import { Database, Db, toDate } from "@watchpost/postgres"
import { ProjectIdSchema, type ProjectId } from "@watchpost/projects"
import { withTestPostgresLayer } from "@watchpost/testing/postgres"
import type { Cursor } from "@watchpost/wire"
import { eq, sql } from "drizzle-orm"
import { integer, jsonb, snakeCase, text, timestamp, uuid } from "drizzle-orm/pg-core"
import { Effect, Exit, Layer, Option, Schema } from "effect"

import { COMMIT_WINDOW_SECONDS, type RecordedAction } from "../src/action-log/model.ts"
import { ActionLog } from "../src/action-log/service.ts"
import { actionLogLayer, issueStoreLayer } from "../src/db/index.ts"
import {
  issueActionLog,
  groupHashes,
  groupReleases,
  groupResolutions,
  issues,
} from "../src/db/schema.ts"
import type { Issue, IssueId } from "../src/issue/model.ts"
import {
  IssueStore,
  type IssueDetailOptions,
  type ListOptions,
  type RecordInput,
} from "../src/issue/service.ts"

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

const issuesLayer = Layer.merge(issueStoreLayer(testEventsTable), actionLogLayer)

const projectId = (value: string): ProjectId =>
  Option.getOrThrow(Schema.decodeOption(ProjectIdSchema)(value))

const eventId = (index: number): EventId =>
  Option.getOrThrow(Schema.decodeOption(EventIdSchema)(index.toString(16).padStart(32, "0")))

const inTx = <A, E>(effect: Effect.Effect<A, E, Db>) =>
  Database.use((database) => database.transaction(effect))

const makeRecord = (
  overrides: Partial<RecordInput> & { readonly eventId: EventId; readonly timestamp: number },
): RecordInput => ({
  projectId: overrides.projectId ?? projectId("1"),
  type: overrides.type ?? "error",
  hash: overrides.hash ?? "hash-default",
  strategy: overrides.strategy ?? "exception:stacktrace",
  eventId: overrides.eventId,
  title: overrides.title ?? "TypeError: cannot read property",
  location: overrides.location ?? Option.none(),
  level: overrides.level ?? Option.some("error"),
  timestamp: overrides.timestamp,
  release: overrides.release ?? Option.none(),
  userKey: overrides.userKey ?? Option.none(),
})

const defaultDetailOptions: IssueDetailOptions = {
  environment: Option.none(),
  release: Option.none(),
  trend: Option.none(),
  start: Option.none(),
  end: Option.none(),
}

const makeListOptions = (overrides: Partial<ListOptions> = {}): ListOptions => ({
  status: overrides.status ?? Option.none(),
  releaseId: overrides.releaseId ?? Option.none(),
  search: overrides.search ?? Option.none(),
  level: overrides.level ?? Option.none(),
  environments: overrides.environments ?? Option.none(),
  sort: overrides.sort ?? Option.none(),
  trend: overrides.trend ?? Option.none(),
  start: overrides.start ?? Option.none(),
  end: overrides.end ?? Option.none(),
  limit: overrides.limit ?? 25,
  cursor: overrides.cursor ?? Option.none(),
})

const EpochRowSchema = Schema.Struct({
  epochSeconds: Schema.Finite,
})

const readPgEpochSeconds = Effect.fnUntraced(function* () {
  const db = yield* Db
  const result = yield* db
    .execute(sql`SELECT EXTRACT(EPOCH FROM clock_timestamp())::double precision AS "epochSeconds"`)
    .pipe(Effect.orDie)
  const [row] = yield* Schema.decodeUnknownEffect(Schema.Array(EpochRowSchema))(result.rows).pipe(
    Effect.orDie,
  )
  if (row === undefined) {
    assert.fail("未读到 PostgreSQL 当前时间")
  }
  return row.epochSeconds
})

const readAllActionsForIssue = Effect.fnUntraced(function* (issueId: IssueId) {
  const db = yield* Db
  return yield* db
    .select({
      id: issueActionLog.id,
      type: issueActionLog.type,
      source: issueActionLog.source,
      actorId: issueActionLog.actorId,
      data: issueActionLog.data,
    })
    .from(issueActionLog)
    .where(eq(issueActionLog.issueId, issueId))
    .orderBy(issueActionLog.id)
    .pipe(Effect.orDie)
})

const readResolutionRows = Effect.fnUntraced(function* (issueId: IssueId) {
  const db = yield* Db
  return yield* db
    .select()
    .from(groupResolutions)
    .where(eq(groupResolutions.issueId, issueId))
    .pipe(Effect.orDie)
})

const insertEventIndex = Effect.fnUntraced(function* (input: {
  readonly projectId: ProjectId
  readonly issueId: IssueId
  readonly eventId: EventId
  readonly timestamp: number
  readonly title?: string
  readonly environment?: string
  readonly release?: string
}) {
  const db = yield* Db
  yield* db
    .insert(testEventsTable)
    .values({
      projectId: input.projectId,
      issueId: input.issueId,
      eventId: input.eventId,
      timestamp: toDate(input.timestamp),
      type: "error",
      level: "error",
      environment: input.environment ?? null,
      release: input.release ?? null,
      userKey: null,
      configRevision: 1,
      grouping: { strategy: "exception:stacktrace", hash: "h", values: [] },
      title: input.title ?? "TypeError: test",
    })
    .pipe(Effect.orDie)
})

const recordInNewTx = Effect.fnUntraced(function* (input: RecordInput) {
  const store = yield* IssueStore
  return yield* inTx(store.record(input))
})

withTestPostgresLayer("IssueStore 归组、并发锁定与代表字段不变量", issuesLayer, (test) => {
  test.effect("相同指纹归入同一 Issue，缺失位置与级别不覆盖已有值，迟到事件不倒退代表字段", () =>
    Effect.gen(function* () {
      const store = yield* IssueStore
      const db = yield* Db
      const pid = projectId("101")
      const otherPid = projectId("102")
      const initialLocation: Location = { filename: "app.ts", function: "submit", lineno: 42 }

      const first = yield* inTx(
        store.record(
          makeRecord({
            projectId: pid,
            hash: "same-hash",
            eventId: eventId(1),
            title: "初始标题",
            location: Option.some(initialLocation),
            level: Option.some("error"),
            timestamp: 1_700_000_100,
          }),
        ),
      )
      assert.isTrue(first.isNew)

      const second = yield* inTx(
        store.record(
          makeRecord({
            projectId: pid,
            hash: "same-hash",
            eventId: eventId(2),
            title: "较新标题",
            location: Option.none(),
            level: Option.none(),
            timestamp: 1_700_000_200,
          }),
        ),
      )
      assert.isFalse(second.isNew)
      assert.strictEqual(second.issueId, first.issueId)

      const late = yield* inTx(
        store.record(
          makeRecord({
            projectId: pid,
            hash: "same-hash",
            eventId: eventId(3),
            title: "迟到旧标题",
            location: Option.some({ filename: "old.ts", lineno: 1 }),
            level: Option.some("warning"),
            timestamp: 1_700_000_050,
          }),
        ),
      )
      assert.isFalse(late.isNew)
      assert.strictEqual(late.issueId, first.issueId)

      const otherProject = yield* inTx(
        store.record(
          makeRecord({
            projectId: otherPid,
            hash: "same-hash",
            eventId: eventId(4),
            timestamp: 1_700_000_300,
          }),
        ),
      )
      assert.isTrue(otherProject.isNew)
      assert.notStrictEqual(otherProject.issueId, first.issueId)

      const detail = yield* store.get(pid, first.issueId, defaultDetailOptions)
      assert.strictEqual(detail.count, 3)
      assert.strictEqual(detail.first_seen, 1_700_000_050)
      assert.strictEqual(detail.last_seen, 1_700_000_200)
      assert.strictEqual(detail.title, "较新标题")
      assert.deepStrictEqual(detail.level, Option.some("error"))
      assert.deepStrictEqual(detail.location, Option.some(initialLocation))

      const [rawRow] = yield* db
        .select({ representativeEventId: issues.representativeEventId })
        .from(issues)
        .where(eq(issues.id, first.issueId))
        .pipe(Effect.orDie)
      assert.strictEqual(rawRow?.representativeEventId, eventId(2))
    }),
  )

  test.effect("事务回滚时不增加 Issue 计数且不残留事实日志", () =>
    Effect.gen(function* () {
      const store = yield* IssueStore
      const pid = projectId("103")

      const created = yield* inTx(
        store.record(
          makeRecord({
            projectId: pid,
            hash: "rollback-hash",
            eventId: eventId(10),
            timestamp: 1_700_000_100,
          }),
        ),
      )

      const exit = yield* Effect.exit(
        inTx(
          Effect.gen(function* () {
            yield* store.record(
              makeRecord({
                projectId: pid,
                hash: "rollback-hash",
                eventId: eventId(11),
                timestamp: 1_700_000_200,
              }),
            )
            return yield* Effect.fail("模拟重复事件回滚" as const)
          }),
        ),
      )
      assert.isTrue(Exit.isFailure(exit))

      const detail = yield* store.get(pid, created.issueId, defaultDetailOptions)
      assert.strictEqual(detail.count, 1)

      const actions = yield* readAllActionsForIssue(created.issueId)
      assert.deepStrictEqual(
        actions.map((item) => item.type),
        ["event_counted", "issue_created"],
      )
    }),
  )

  test.effect("4 个并发事务同时写入同一新指纹只创建 1 个 Issue 且计数准确为 4", () =>
    Effect.gen(function* () {
      const store = yield* IssueStore
      const pid = projectId("104")

      const inputs = [1, 2, 3, 4].map((index) =>
        makeRecord({
          projectId: pid,
          hash: "concurrent-hash",
          eventId: eventId(100 + index),
          timestamp: 1_700_000_000 + index,
        }),
      )

      const results = yield* Effect.forEach(inputs, recordInNewTx, { concurrency: 4 })
      const uniqueIds = new Set(results.map((item) => item.issueId))
      const createdCount = results.filter((item) => item.isNew).length

      assert.strictEqual(uniqueIds.size, 1)
      assert.strictEqual(createdCount, 1)

      const targetId = results[0]?.issueId
      if (targetId === undefined) {
        assert.fail("并发写入未返回 IssueId")
      }
      const detail = yield* store.get(pid, targetId, defaultDetailOptions)
      assert.strictEqual(detail.count, 4)
    }),
  )
})

withTestPostgresLayer("IssueStore 状态机、活动记录与删除级联不变量", issuesLayer, (test) => {
  test.effect("相同状态、优先级或负责人不重复写活动与事实流，真实变更按序落账", () =>
    Effect.gen(function* () {
      const store = yield* IssueStore
      const log = yield* ActionLog
      const pid = projectId("201")

      const { issueId } = yield* inTx(
        store.record(
          makeRecord({
            projectId: pid,
            hash: "state-hash",
            eventId: eventId(201),
            timestamp: 1_700_001_000,
          }),
        ),
      )

      yield* inTx(store.setStatus(pid, issueId, "unresolved", "user-1", Option.none()))
      yield* inTx(store.setPriority(pid, issueId, "medium", "user-1"))
      yield* inTx(store.setAssignee(pid, issueId, Option.none(), "user-1"))

      const initialActivities = yield* log.listForIssue(pid, issueId, 20, Option.none())
      assert.deepStrictEqual(
        initialActivities.items.map((item) => item.action.type),
        ["issue_created"],
      )

      yield* inTx(store.setStatus(pid, issueId, "resolved", "user-1", Option.none()))
      yield* inTx(store.setStatus(pid, issueId, "resolved", "user-2", Option.none()))
      yield* inTx(store.setStatus(pid, issueId, "ignored", "user-2", Option.none()))
      yield* inTx(store.setPriority(pid, issueId, "high", "user-2"))
      yield* inTx(store.setAssignee(pid, issueId, Option.some("owner-1"), "user-2"))
      yield* inTx(store.setAssignee(pid, issueId, Option.some("owner-1"), "user-3"))

      const activities = yield* log.listForIssue(pid, issueId, 20, Option.none())
      assert.deepStrictEqual(
        activities.items.map((item) => item.action.type),
        [
          "assignee_changed",
          "priority_changed",
          "status_changed",
          "status_changed",
          "issue_created",
        ],
      )
      const statusItems = activities.items.filter((item) => item.action.type === "status_changed")
      if (statusItems[0]?.action.type === "status_changed") {
        assert.strictEqual(statusItems[0].action.previousStatus, "resolved")
        assert.strictEqual(statusItems[0].action.status, "ignored")
        assert.deepStrictEqual(statusItems[0].actorId, Option.some("user-2"))
      }
      if (statusItems[1]?.action.type === "status_changed") {
        assert.strictEqual(statusItems[1].action.previousStatus, "unresolved")
        assert.strictEqual(statusItems[1].action.status, "resolved")
        assert.deepStrictEqual(statusItems[1].actorId, Option.some("user-1"))
      }

      const actions = yield* readAllActionsForIssue(issueId)
      assert.deepStrictEqual(
        actions.map((item) => item.type),
        [
          "event_counted",
          "issue_created",
          "status_changed",
          "status_changed",
          "priority_changed",
          "assignee_changed",
        ],
      )
    }),
  )

  test.effect("删除 Issue 清理索引行与级联表、保留事实流并追加删除事实，同指纹再报建新 Issue", () =>
    Effect.gen(function* () {
      const store = yield* IssueStore
      const db = yield* Db
      const pid = projectId("202")
      const releaseId = "019845e1-682f-4b02-a706-3b2422d13a01"

      const { issueId } = yield* inTx(
        store.record(
          makeRecord({
            projectId: pid,
            hash: "delete-hash",
            eventId: eventId(210),
            timestamp: 1_700_002_000,
          }),
        ),
      )
      yield* insertEventIndex({
        projectId: pid,
        issueId,
        eventId: eventId(210),
        timestamp: 1_700_002_000,
      })
      yield* inTx(
        store.recordRelease({
          issueId,
          releaseId,
          environment: "prod",
          timestamp: 1_700_002_000,
        }),
      )
      yield* inTx(
        store.setStatus(
          pid,
          issueId,
          "resolved",
          "user-1",
          Option.some({ type: "in_next_release", anchorAt: 1_700_002_100 }),
        ),
      )

      const deleted = yield* inTx(store.delete(pid, issueId, "admin-1"))
      assert.isTrue(deleted)

      const deletedAgain = yield* inTx(store.delete(pid, issueId, "admin-1"))
      assert.isFalse(deletedAgain)

      const remainingEvents = yield* db
        .select()
        .from(testEventsTable)
        .where(eq(testEventsTable.issueId, issueId))
        .pipe(Effect.orDie)
      const remainingHashes = yield* db
        .select()
        .from(groupHashes)
        .where(eq(groupHashes.issueId, issueId))
        .pipe(Effect.orDie)
      const remainingResolutions = yield* readResolutionRows(issueId)
      const remainingReleases = yield* db
        .select()
        .from(groupReleases)
        .where(eq(groupReleases.issueId, issueId))
        .pipe(Effect.orDie)

      assert.strictEqual(remainingEvents.length, 0)
      assert.strictEqual(remainingHashes.length, 0)
      assert.strictEqual(remainingResolutions.length, 0)
      assert.strictEqual(remainingReleases.length, 0)

      const actions = yield* readAllActionsForIssue(issueId)
      assert.strictEqual(actions.at(-1)?.type, "issue_deleted")
      assert.strictEqual(actions.at(-1)?.actorId, "admin-1")

      const recreated = yield* inTx(
        store.record(
          makeRecord({
            projectId: pid,
            hash: "delete-hash",
            eventId: eventId(211),
            timestamp: 1_700_002_200,
          }),
        ),
      )
      assert.isTrue(recreated.isNew)
      assert.notStrictEqual(recreated.issueId, issueId)
    }),
  )
})

withTestPostgresLayer("IssueStore 5 秒回归宽限与迟到事件不变量", issuesLayer, (test) => {
  test.effect("迟到事件与 5 秒宽限边界内不重开，超过 5 秒自动回归并记无操作者活动与事实", () =>
    Effect.gen(function* () {
      const store = yield* IssueStore
      const log = yield* ActionLog
      const pid = projectId("301")
      const pgNow = yield* readPgEpochSeconds()

      const { issueId } = yield* inTx(
        store.record(
          makeRecord({
            projectId: pid,
            hash: "grace-hash",
            eventId: eventId(301),
            timestamp: pgNow - 60,
          }),
        ),
      )

      yield* inTx(store.setStatus(pid, issueId, "resolved", "user-1", Option.none()))
      const resolvedPage = yield* log.listForIssue(pid, issueId, 10, Option.none())
      const resolvedAt = resolvedPage.items.find(
        (item) => item.action.type === "status_changed" && item.action.status === "resolved",
      )?.position.occurredAt
      if (resolvedAt === undefined) {
        assert.fail("未记录解决活动时间")
      }

      yield* inTx(
        store.record(
          makeRecord({
            projectId: pid,
            hash: "grace-hash",
            eventId: eventId(302),
            timestamp: resolvedAt - 30,
          }),
        ),
      )
      assert.strictEqual((yield* store.get(pid, issueId, defaultDetailOptions)).status, "resolved")

      yield* inTx(
        store.record(
          makeRecord({
            projectId: pid,
            hash: "grace-hash",
            eventId: eventId(303),
            timestamp: resolvedAt + 3,
          }),
        ),
      )
      assert.strictEqual((yield* store.get(pid, issueId, defaultDetailOptions)).status, "resolved")

      yield* inTx(
        store.record(
          makeRecord({
            projectId: pid,
            hash: "grace-hash",
            eventId: eventId(304),
            timestamp: resolvedAt + 5,
          }),
        ),
      )
      assert.strictEqual((yield* store.get(pid, issueId, defaultDetailOptions)).status, "resolved")

      const actionsBeforeRegression = yield* readAllActionsForIssue(issueId)
      assert.isFalse(actionsBeforeRegression.some((item) => item.type === "issue_regressed"))

      yield* inTx(
        store.record(
          makeRecord({
            projectId: pid,
            hash: "grace-hash",
            eventId: eventId(305),
            timestamp: resolvedAt + 6,
          }),
        ),
      )

      const regressed = yield* store.get(pid, issueId, defaultDetailOptions)
      assert.strictEqual(regressed.status, "unresolved")
      assert.strictEqual(regressed.count, 5)

      const activities = yield* log.listForIssue(pid, issueId, 10, Option.none())
      assert.strictEqual(activities.items[0]?.action.type, "issue_regressed")
      assert.isTrue(Option.isNone(activities.items[0]?.actorId ?? Option.some("unexpected")))

      const actions = yield* readAllActionsForIssue(issueId)
      const regressionActions = actions.filter((item) => item.type === "issue_regressed")
      assert.strictEqual(regressionActions.length, 1)
    }),
  )

  test.effect("ignored 状态的 Issue 收到远晚于忽略时刻的新事件不自动重开", () =>
    Effect.gen(function* () {
      const store = yield* IssueStore
      const pid = projectId("302")
      const pgNow = yield* readPgEpochSeconds()

      const { issueId } = yield* inTx(
        store.record(
          makeRecord({
            projectId: pid,
            hash: "ignored-hash",
            eventId: eventId(310),
            timestamp: pgNow - 60,
          }),
        ),
      )
      yield* inTx(store.setStatus(pid, issueId, "ignored", "user-1", Option.none()))

      yield* inTx(
        store.record(
          makeRecord({
            projectId: pid,
            hash: "ignored-hash",
            eventId: eventId(311),
            timestamp: pgNow + 120,
          }),
        ),
      )

      const detail = yield* store.get(pid, issueId, defaultDetailOptions)
      assert.strictEqual(detail.status, "ignored")
      assert.strictEqual(detail.count, 2)
    }),
  )
})

withTestPostgresLayer("IssueStore 在下一个 Release 中解决重开闸门不变量", issuesLayer, (test) => {
  test.effect(
    "闸门拦下无 Release、旧 Release 与锚点同刻 Release，且闸门之外仍受 5 秒宽限约束，回归后删除 group_resolutions",
    () =>
      Effect.gen(function* () {
        const store = yield* IssueStore
        const log = yield* ActionLog
        const pid = projectId("401")
        const pgNow = yield* readPgEpochSeconds()

        const { issueId } = yield* inTx(
          store.record(
            makeRecord({
              projectId: pid,
              hash: "release-gate-hash",
              eventId: eventId(401),
              timestamp: pgNow - 60,
              release: Option.some({ createdAt: pgNow - 120 }),
            }),
          ),
        )

        const anchorAt = Math.floor(pgNow)
        yield* inTx(
          store.setStatus(
            pid,
            issueId,
            "resolved",
            "user-1",
            Option.some({ type: "in_next_release", anchorAt }),
          ),
        )
        const resolvedPage = yield* log.listForIssue(pid, issueId, 10, Option.none())
        const resolvedAt = resolvedPage.items.find(
          (item) => item.action.type === "status_changed" && item.action.status === "resolved",
        )?.position.occurredAt
        if (resolvedAt === undefined) {
          assert.fail("未记录解决活动时间")
        }
        assert.strictEqual((yield* readResolutionRows(issueId)).length, 1)

        yield* inTx(
          store.record(
            makeRecord({
              projectId: pid,
              hash: "release-gate-hash",
              eventId: eventId(402),
              timestamp: resolvedAt + 60,
              release: Option.none(),
            }),
          ),
        )
        assert.strictEqual(
          (yield* store.get(pid, issueId, defaultDetailOptions)).status,
          "resolved",
        )

        yield* inTx(
          store.record(
            makeRecord({
              projectId: pid,
              hash: "release-gate-hash",
              eventId: eventId(403),
              timestamp: resolvedAt + 60,
              release: Option.some({ createdAt: anchorAt }),
            }),
          ),
        )
        assert.strictEqual(
          (yield* store.get(pid, issueId, defaultDetailOptions)).status,
          "resolved",
        )

        const gateOnlyIssue = yield* inTx(
          store.record(
            makeRecord({
              projectId: pid,
              hash: "release-gate-plus-grace",
              eventId: eventId(404),
              timestamp: pgNow - 60,
            }),
          ),
        )
        yield* inTx(
          store.setStatus(
            pid,
            gateOnlyIssue.issueId,
            "resolved",
            "user-1",
            Option.some({ type: "in_next_release", anchorAt }),
          ),
        )
        const secondResolved = yield* log.listForIssue(
          pid,
          gateOnlyIssue.issueId,
          10,
          Option.none(),
        )
        const secondResolvedAt = secondResolved.items.find(
          (item) => item.action.type === "status_changed" && item.action.status === "resolved",
        )?.position.occurredAt
        if (secondResolvedAt === undefined) {
          assert.fail("未记录第二个 Issue 的解决活动时间")
        }

        yield* inTx(
          store.record(
            makeRecord({
              projectId: pid,
              hash: "release-gate-plus-grace",
              eventId: eventId(405),
              timestamp: secondResolvedAt + 3,
              release: Option.some({ createdAt: anchorAt + 1 }),
            }),
          ),
        )
        assert.strictEqual(
          (yield* store.get(pid, gateOnlyIssue.issueId, defaultDetailOptions)).status,
          "resolved",
        )

        yield* inTx(
          store.record(
            makeRecord({
              projectId: pid,
              hash: "release-gate-plus-grace",
              eventId: eventId(406),
              timestamp: secondResolvedAt + 10,
              release: Option.some({ createdAt: anchorAt + 1 }),
            }),
          ),
        )
        assert.strictEqual(
          (yield* store.get(pid, gateOnlyIssue.issueId, defaultDetailOptions)).status,
          "unresolved",
        )
        assert.strictEqual(
          (yield* readResolutionRows(gateOnlyIssue.issueId)).length,
          0,
          "自动回归为 unresolved 后应删除 group_resolutions 行",
        )
      }),
  )

  test.effect("手动转为非 resolved 或普通解决覆盖时删除 group_resolutions 行", () =>
    Effect.gen(function* () {
      const store = yield* IssueStore
      const log = yield* ActionLog
      const pid = projectId("402")

      const { issueId } = yield* inTx(
        store.record(
          makeRecord({
            projectId: pid,
            hash: "clear-resolution-hash",
            eventId: eventId(410),
            timestamp: 1_700_004_000,
          }),
        ),
      )

      yield* inTx(
        store.setStatus(
          pid,
          issueId,
          "resolved",
          "user-1",
          Option.some({ type: "in_next_release", anchorAt: 1_700_004_100 }),
        ),
      )
      assert.strictEqual((yield* readResolutionRows(issueId)).length, 1)

      yield* inTx(store.setStatus(pid, issueId, "resolved", "user-1", Option.none()))
      assert.strictEqual((yield* readResolutionRows(issueId)).length, 0)

      yield* inTx(
        store.setStatus(
          pid,
          issueId,
          "resolved",
          "user-1",
          Option.some({ type: "in_next_release", anchorAt: 1_700_004_200 }),
        ),
      )
      assert.strictEqual((yield* readResolutionRows(issueId)).length, 1)

      yield* inTx(
        store.setStatus(
          pid,
          issueId,
          "resolved",
          "user-2",
          Option.some({ type: "in_next_release", anchorAt: 1_700_004_300 }),
        ),
      )
      const updatedRows = yield* readResolutionRows(issueId)
      assert.strictEqual(updatedRows.length, 1)
      assert.strictEqual(updatedRows[0]?.anchorAt.getTime(), 1_700_004_300 * 1000)
      assert.strictEqual(updatedRows[0]?.actorId, "user-2")
      const activities = yield* log.listForIssue(pid, issueId, 10, Option.none())
      assert.strictEqual(
        activities.items.filter((item) => item.action.type === "status_changed").length,
        1,
      )

      yield* inTx(store.setStatus(pid, issueId, "ignored", "user-1", Option.none()))
      assert.strictEqual((yield* readResolutionRows(issueId)).length, 0)
    }),
  )
})

withTestPostgresLayer("ActionLog 数据库时钟提交窗口与纯 id 游标不变量", issuesLayer, (test) => {
  test.effect(
    "未跨过 COMMIT_WINDOW_SECONDS 前不可见，越过数据库时钟窗口后读出且推进游标不重读",
    () =>
      Effect.gen(function* () {
        const store = yield* IssueStore
        const log = yield* ActionLog
        const db = yield* Db
        const pid = projectId("501")

        const { issueId } = yield* inTx(
          store.record(
            makeRecord({
              projectId: pid,
              hash: "action-log-hash",
              eventId: eventId(501),
              timestamp: 1_700_005_000,
            }),
          ),
        )

        const beforeWindow = yield* log.read({ cursor: Option.none(), limit: 50 })
        assert.strictEqual(beforeWindow.length, 0)

        yield* db
          .execute(
            sql`UPDATE issue_action_log
                  SET occurred_at = now() - make_interval(secs => ${COMMIT_WINDOW_SECONDS + 1})
                  WHERE issue_id = ${issueId}::uuid`,
          )
          .pipe(Effect.orDie)

        const firstBatch: readonly RecordedAction[] = yield* log.read({
          cursor: Option.none(),
          limit: 50,
        })
        assert.deepStrictEqual(
          firstBatch.map((item) => item.action.type),
          ["event_counted", "issue_created"],
        )

        const lastPosition = firstBatch.at(-1)?.position
        if (lastPosition === undefined) {
          assert.fail("未读到事实流位置")
        }
        yield* log.advance("test-consumer", lastPosition)

        const savedCursor = yield* log.cursor("test-consumer")
        assert.isTrue(Option.isSome(savedCursor))
        if (Option.isNone(savedCursor)) {
          assert.fail("未保存事实流游标")
        }

        const secondBatch = yield* log.read({ cursor: savedCursor, limit: 50 })
        assert.strictEqual(secondBatch.length, 0)

        const baseSeconds = yield* readPgEpochSeconds()
        assert.strictEqual(yield* log.countOccurrences(issueId, baseSeconds - 10), 1)
        assert.strictEqual(yield* log.countOccurrences(issueId, baseSeconds), 0)

        const pruned = yield* log.pruneOccurrences(toDate(baseSeconds))
        assert.strictEqual(pruned, 1)
        assert.strictEqual(yield* log.countOccurrences(issueId, baseSeconds - 10), 0)
        const keptActions = yield* readAllActionsForIssue(issueId)
        assert.deepStrictEqual(
          keptActions.map((item) => item.type),
          ["issue_created"],
        )
      }),
  )
})

withTestPostgresLayer("IssueStore 列表筛选与游标分页不变量", issuesLayer, (test) => {
  test.effect("按 last_seen 游标分页走完所有页不重复不漏行，且按 releaseId 精确过滤", () =>
    Effect.gen(function* () {
      const store = yield* IssueStore
      const pid = projectId("601")
      const releaseA = "019845e1-682f-4b02-a706-3b2422d13b01"
      const releaseB = "019845e1-682f-4b02-a706-3b2422d13b02"

      const timestamps = [1_700_006_100, 1_700_006_200, 1_700_006_200, 1_700_006_300, 1_700_006_400]
      const createdIds: IssueId[] = []

      for (const [index, ts] of timestamps.entries()) {
        const result = yield* inTx(
          store.record(
            makeRecord({
              projectId: pid,
              hash: `page-hash-${String(index)}`,
              eventId: eventId(600 + index),
              title: `错误 ${String(index)}`,
              timestamp: ts,
            }),
          ),
        )
        createdIds.push(result.issueId)
        yield* inTx(
          store.recordRelease({
            issueId: result.issueId,
            releaseId: index % 2 === 0 ? releaseA : releaseB,
            environment: "prod",
            timestamp: ts,
          }),
        )
      }

      const full = yield* store.list(pid, makeListOptions({ limit: 50 }))
      assert.strictEqual(full.items.length, 5)
      assert.isTrue(Option.isNone(full.nextCursor))

      const paged: Issue[] = []
      let cursor: Option.Option<Cursor> = Option.none()
      for (let guard = 0; guard < 10; guard += 1) {
        const page = yield* store.list(pid, makeListOptions({ limit: 2, cursor }))
        paged.push(...page.items)
        if (Option.isNone(page.nextCursor)) break
        cursor = page.nextCursor
      }

      assert.deepStrictEqual(
        paged.map((item) => item.id),
        full.items.map((item) => item.id),
      )

      const onlyReleaseA = yield* store.list(
        pid,
        makeListOptions({ releaseId: Option.some(releaseA), limit: 50 }),
      )
      assert.strictEqual(onlyReleaseA.items.length, 3)
      const expectedReleaseA = new Set([createdIds[0], createdIds[2], createdIds[4]])
      for (const item of onlyReleaseA.items) {
        assert.isTrue(expectedReleaseA.has(item.id))
      }
    }),
  )

  test.effect("按 events 指标三元复合游标分页走完所有页不重复不漏行", () =>
    Effect.gen(function* () {
      const store = yield* IssueStore
      const pid = projectId("602")
      const windowStart = 1_700_010_000
      const windowEnd = 1_700_011_000

      const eventCounts = [1, 3, 3, 2, 4]
      let nextEventSeq = 700
      for (const [index, count] of eventCounts.entries()) {
        const ts = windowStart + 100 + index * 10
        const { issueId } = yield* inTx(
          store.record(
            makeRecord({
              projectId: pid,
              hash: `metric-page-${String(index)}`,
              eventId: eventId(nextEventSeq),
              title: `指标错误 ${String(index)}`,
              timestamp: ts,
            }),
          ),
        )
        for (let step = 0; step < count; step += 1) {
          yield* insertEventIndex({
            projectId: pid,
            issueId,
            eventId: eventId(nextEventSeq),
            timestamp: ts + step,
          })
          nextEventSeq += 1
        }
      }

      const full = yield* store.list(
        pid,
        makeListOptions({
          sort: Option.some("events"),
          start: Option.some(windowStart),
          end: Option.some(windowEnd),
          limit: 50,
        }),
      )
      assert.strictEqual(full.items.length, 5)
      assert.deepStrictEqual(
        full.items.map((item) => Option.getOrUndefined(item.period_count)),
        [4, 3, 3, 2, 1],
      )

      const paged: Issue[] = []
      let cursor: Option.Option<Cursor> = Option.none()
      for (let guard = 0; guard < 10; guard += 1) {
        const page = yield* store.list(
          pid,
          makeListOptions({
            sort: Option.some("events"),
            start: Option.some(windowStart),
            end: Option.some(windowEnd),
            limit: 2,
            cursor,
          }),
        )
        paged.push(...page.items)
        if (Option.isNone(page.nextCursor)) break
        cursor = page.nextCursor
      }

      assert.deepStrictEqual(
        paged.map((item) => item.id),
        full.items.map((item) => item.id),
      )
    }),
  )
})
