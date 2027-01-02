import { assert, describe } from "@effect/vitest"
import { events } from "@watchpost/eventstore/db"
import { Db, toDate } from "@watchpost/postgres"
import { collectCursorPages, expectDefined } from "@watchpost/testing/effect"
import { eventId, projectId } from "@watchpost/testing/ids"
import { postgresNowSeconds, inTx, withTestPostgresLayer } from "@watchpost/testing/postgres"
import type { IssueId } from "@watchpost/wire"
import { eq } from "drizzle-orm"
import { Effect, Layer, Option } from "effect"

import { ACTION_CONSUMER_VALUES } from "../src/action-log/model.ts"
import {
  ActionLog,
  IssueStore,
  groupHashes,
  groupReleases,
  issues,
  type ListOptions,
} from "../src/db.ts"
import {
  getDetail,
  insertEventIndex,
  makeListOptions,
  makeRecord,
  readAllActionsForIssue,
  readResolutionRows,
  readResolvedAt,
  recordInNewTx,
  recordIssue,
  recordIssueIn,
  setStatus,
} from "./fixtures.ts"

const issuesLayer = Layer.merge(IssueStore.layer, ActionLog.layer)

withTestPostgresLayer("IssueStore 与 ActionLog 存储不变量", issuesLayer, (test) => {
  describe("归组、并发锁定与代表字段", () => {
    test.effect("相同指纹归入同一 Issue，缺失位置与级别不覆盖已有值，迟到事件不倒退代表字段", () =>
      Effect.gen(function* () {
        const db = yield* Db
        const pid = projectId("101")
        const otherPid = projectId("102")
        const initialLocation = { filename: "app.ts", function: "submit", lineno: 42 }

        const first = yield* recordIssue(pid, "same-hash", 1, 1_700_000_100, {
          title: "初始标题",
          location: Option.some(initialLocation),
          level: Option.some("error"),
        })
        assert.isTrue(first.isNew)

        const second = yield* recordIssue(pid, "same-hash", 2, 1_700_000_200, {
          title: "较新标题",
          location: Option.none(),
          level: Option.none(),
        })
        assert.isFalse(second.isNew)
        assert.strictEqual(second.issueId, first.issueId)

        const late = yield* recordIssue(pid, "same-hash", 3, 1_700_000_050, {
          title: "迟到旧标题",
          location: Option.some({ filename: "old.ts", lineno: 1 }),
          level: Option.some("warning"),
        })
        assert.isFalse(late.isNew)
        assert.strictEqual(late.issueId, first.issueId)

        const otherProject = yield* recordIssue(otherPid, "same-hash", 4, 1_700_000_300)
        assert.isTrue(otherProject.isNew)
        assert.notStrictEqual(otherProject.issueId, first.issueId)

        const detail = yield* getDetail(pid, first.issueId)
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
        const pi = projectId("103")
        const created = yield* recordIssue(pi, "rollback-hash", 10, 1_700_000_100)

        const failure = yield* Effect.flip(
          inTx(
            Effect.gen(function* () {
              yield* recordIssueIn(pi, "rollback-hash", 11, 1_700_000_200)
              return yield* Effect.fail("模拟重复事件回滚" as const)
            }),
          ),
        )
        assert.strictEqual(failure, "模拟重复事件回滚")

        const detail = yield* getDetail(pi, created.issueId)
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
        assert.strictEqual(uniqueIds.size, 1)
        assert.strictEqual(results.filter((item) => item.isNew).length, 1)

        const targetId = expectDefined(results[0]?.issueId, "并发写入未返回 IssueId")
        const detail = yield* getDetail(pid, targetId)
        assert.strictEqual(detail.count, 4)
      }),
    )
  })

  describe("状态机、活动记录与删除级联", () => {
    test.effect("相同状态、优先级或负责人不重复写活动与事实流，真实变更按序落账", () =>
      Effect.gen(function* () {
        const store = yield* IssueStore
        const log = yield* ActionLog
        const pid = projectId("201")

        const { issueId } = yield* recordIssue(pid, "state-hash", 201, 1_700_001_000)

        yield* setStatus(pid, issueId, "unresolved", "user-1")
        yield* inTx(store.setPriority(pid, issueId, "medium", "user-1"))
        yield* inTx(store.setAssignee(pid, issueId, Option.none(), "user-1"))

        const initialActivities = yield* log.listForIssue(pid, issueId, 20, Option.none())
        assert.deepStrictEqual(
          initialActivities.items.map((item) => item.action.type),
          ["issue_created"],
        )

        yield* setStatus(pid, issueId, "resolved", "user-1")
        yield* setStatus(pid, issueId, "resolved", "user-2")
        yield* setStatus(pid, issueId, "ignored", "user-2")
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
        const statusItems = activities.items.flatMap((item) =>
          item.action.type === "status_changed"
            ? [
                {
                  previousStatus: item.action.previousStatus,
                  status: item.action.status,
                  actorId: item.actorId,
                },
              ]
            : [],
        )
        assert.deepStrictEqual(statusItems, [
          { previousStatus: "resolved", status: "ignored", actorId: Option.some("user-2") },
          { previousStatus: "unresolved", status: "resolved", actorId: Option.some("user-1") },
        ])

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

    test.effect(
      "删除 Issue 清理索引行与级联表、保留事实流并追加删除事实，同指纹再报建新 Issue",
      () =>
        Effect.gen(function* () {
          const store = yield* IssueStore
          const db = yield* Db
          const pid = projectId("202")
          const releaseId = "019845e1-682f-4b02-a706-3b2422d13a01"

          const { issueId, hashId } = yield* recordIssue(pid, "delete-hash", 210, 1_700_002_000)
          yield* insertEventIndex({
            projectId: pid,
            issueId,
            eventId: eventId(210),
            timestamp: 1_700_002_000,
          })
          yield* inTx(
            store.recordRelease({
              hashId,
              releaseId,
              environment: "prod",
              timestamp: 1_700_002_000,
            }),
          )
          yield* setStatus(
            pid,
            issueId,
            "resolved",
            "user-1",
            Option.some({ type: "in_next_release", anchorAt: 1_700_002_100 }),
          )

          assert.isTrue(yield* inTx(store.delete(pid, issueId, "admin-1")))
          assert.isFalse(yield* inTx(store.delete(pid, issueId, "admin-1")))

          const remainingEvents = yield* db
            .select()
            .from(events)
            .where(eq(events.issueId, issueId))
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
            .where(eq(groupReleases.hashId, hashId))
            .pipe(Effect.orDie)

          assert.strictEqual(remainingEvents.length, 0)
          assert.strictEqual(remainingHashes.length, 0)
          assert.strictEqual(remainingResolutions.length, 0)
          assert.strictEqual(remainingReleases.length, 0)

          const actions = yield* readAllActionsForIssue(issueId)
          assert.strictEqual(actions.at(-1)?.type, "issue_deleted")
          assert.strictEqual(actions.at(-1)?.actorId, "admin-1")

          const recreated = yield* recordIssue(pid, "delete-hash", 211, 1_700_002_200)
          assert.isTrue(recreated.isNew)
          assert.notStrictEqual(recreated.issueId, issueId)
        }),
    )
  })

  describe("5 秒回归宽限与迟到事件", () => {
    test.effect("迟到事件与 5 秒宽限边界内不重开，超过 5 秒自动回归并记无操作者活动与事实", () =>
      Effect.gen(function* () {
        const log = yield* ActionLog
        const pid = projectId("301")
        const pgNow = yield* postgresNowSeconds

        const { issueId } = yield* recordIssue(pid, "grace-hash", 301, pgNow - 60)
        yield* setStatus(pid, issueId, "resolved", "user-1")
        const resolvedAt = yield* readResolvedAt(pid, issueId)

        for (const [eid, delta] of [
          [302, -30],
          [303, 3],
          [304, 5],
        ] as const) {
          yield* recordIssue(pid, "grace-hash", eid, resolvedAt + delta)
          assert.strictEqual((yield* getDetail(pid, issueId)).status, "resolved")
        }

        const actionsBeforeRegression = yield* readAllActionsForIssue(issueId)
        assert.isFalse(actionsBeforeRegression.some((item) => item.type === "issue_regressed"))

        yield* recordIssue(pid, "grace-hash", 305, resolvedAt + 6)

        const regressed = yield* getDetail(pid, issueId)
        assert.strictEqual(regressed.status, "unresolved")
        assert.strictEqual(regressed.count, 5)

        const activities = yield* log.listForIssue(pid, issueId, 10, Option.none())
        assert.strictEqual(activities.items[0]?.action.type, "issue_regressed")
        assert.deepStrictEqual(activities.items[0]?.actorId, Option.none())

        const actions = yield* readAllActionsForIssue(issueId)
        assert.strictEqual(actions.filter((item) => item.type === "issue_regressed").length, 1)
      }),
    )

    test.effect("ignored 状态的 Issue 收到远晚于忽略时刻的新事件不自动重开", () =>
      Effect.gen(function* () {
        const pid = projectId("302")
        const pgNow = yield* postgresNowSeconds

        const { issueId } = yield* recordIssue(pid, "ignored-hash", 310, pgNow - 60)
        yield* setStatus(pid, issueId, "ignored", "user-1")
        yield* recordIssue(pid, "ignored-hash", 311, pgNow + 120)

        const detail = yield* getDetail(pid, issueId)
        assert.strictEqual(detail.status, "ignored")
        assert.strictEqual(detail.count, 2)
      }),
    )
  })

  describe("在下一个 Release 中解决重开闸门", () => {
    test.effect("闸门拦下无 Release 与旧/同刻 Release 事件", () =>
      Effect.gen(function* () {
        const pid = projectId("401")
        const pgNow = yield* postgresNowSeconds

        const { issueId } = yield* recordIssue(pid, "release-gate-hash", 401, pgNow - 60, {
          release: Option.some({ createdAt: pgNow - 120 }),
        })

        const anchorAt = Math.floor(pgNow)
        yield* setStatus(
          pid,
          issueId,
          "resolved",
          "user-1",
          Option.some({ type: "in_next_release", anchorAt }),
        )
        const resolvedAt = yield* readResolvedAt(pid, issueId)
        assert.strictEqual((yield* readResolutionRows(issueId)).length, 1)

        yield* recordIssue(pid, "release-gate-hash", 402, resolvedAt + 60, {
          release: Option.none(),
        })
        assert.strictEqual((yield* getDetail(pid, issueId)).status, "resolved")

        yield* recordIssue(pid, "release-gate-hash", 403, resolvedAt + 60, {
          release: Option.some({ createdAt: anchorAt }),
        })
        assert.strictEqual((yield* getDetail(pid, issueId)).status, "resolved")
      }),
    )

    test.effect("新 Release 通过闸门后仍受 5 秒宽限约束，回归后删除 group_resolutions", () =>
      Effect.gen(function* () {
        const pid = projectId("401")
        const pgNow = yield* postgresNowSeconds
        const anchorAt = Math.floor(pgNow)

        const { issueId } = yield* recordIssue(pid, "release-gate-plus-grace", 404, pgNow - 60)
        yield* setStatus(
          pid,
          issueId,
          "resolved",
          "user-1",
          Option.some({ type: "in_next_release", anchorAt }),
        )
        const resolvedAt = yield* readResolvedAt(pid, issueId)

        yield* recordIssue(pid, "release-gate-plus-grace", 405, resolvedAt + 3, {
          release: Option.some({ createdAt: anchorAt + 1 }),
        })
        assert.strictEqual((yield* getDetail(pid, issueId)).status, "resolved")

        yield* recordIssue(pid, "release-gate-plus-grace", 406, resolvedAt + 10, {
          release: Option.some({ createdAt: anchorAt + 1 }),
        })
        assert.strictEqual((yield* getDetail(pid, issueId)).status, "unresolved")
        assert.strictEqual((yield* readResolutionRows(issueId)).length, 0)
      }),
    )

    test.effect("手动转为非 resolved 或普通解决覆盖时删除 group_resolutions 行", () =>
      Effect.gen(function* () {
        const log = yield* ActionLog
        const pid = projectId("402")

        const { issueId } = yield* recordIssue(pid, "clear-resolution-hash", 410, 1_700_004_000)
        yield* setStatus(
          pid,
          issueId,
          "resolved",
          "user-1",
          Option.some({ type: "in_next_release", anchorAt: 1_700_004_100 }),
        )
        assert.strictEqual((yield* readResolutionRows(issueId)).length, 1)

        yield* setStatus(pid, issueId, "resolved", "user-1")
        assert.strictEqual((yield* readResolutionRows(issueId)).length, 0)

        yield* setStatus(
          pid,
          issueId,
          "resolved",
          "user-1",
          Option.some({ type: "in_next_release", anchorAt: 1_700_004_200 }),
        )
        assert.strictEqual((yield* readResolutionRows(issueId)).length, 1)

        yield* setStatus(
          pid,
          issueId,
          "resolved",
          "user-2",
          Option.some({ type: "in_next_release", anchorAt: 1_700_004_300 }),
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

        yield* setStatus(pid, issueId, "ignored", "user-1")
        assert.strictEqual((yield* readResolutionRows(issueId)).length, 0)
      }),
    )
  })

  describe("ActionLog 提交顺序与纯 id 游标", () => {
    test.effect("已提交事实可立即读取，游标推进后不重读，清理不越过最慢消费者", () =>
      Effect.gen(function* () {
        const log = yield* ActionLog
        const pid = projectId("501")

        const { issueId } = yield* recordIssue(pid, "action-log-hash", 501, 1_700_005_000)

        const firstBatch = yield* inTx(log.read({ cursor: Option.none(), limit: 50 }))
        assert.deepStrictEqual(
          firstBatch.map((item) => item.action.type),
          ["event_counted", "issue_created"],
        )

        const lastPosition = expectDefined(firstBatch.at(-1)?.position, "未读到事实流位置")
        const [firstConsumer, secondConsumer] = ACTION_CONSUMER_VALUES
        yield* inTx(log.advance(firstConsumer, lastPosition))

        const savedCursor = yield* log.cursor(firstConsumer)
        assert.isTrue(Option.isSome(savedCursor))
        assert.strictEqual((yield* inTx(log.read({ cursor: savedCursor, limit: 50 }))).length, 0)

        const baseSeconds = yield* postgresNowSeconds
        const window = {
          throughId: lastPosition.id,
          since: baseSeconds - 10,
          environment: Option.none<string>(),
        }
        assert.deepStrictEqual(
          yield* log.countOccurrencesBatch([window, { ...window, since: baseSeconds }]),
          [1, 0],
        )

        const cutoff = toDate(baseSeconds + 1)
        assert.strictEqual(yield* log.pruneOccurrences(cutoff), 0)
        yield* inTx(log.advance(secondConsumer, lastPosition))
        assert.strictEqual(yield* log.pruneOccurrences(cutoff), 1)
        assert.deepStrictEqual(yield* log.countOccurrencesBatch([window]), [0])
        const keptActions = yield* readAllActionsForIssue(issueId)
        assert.deepStrictEqual(
          keptActions.map((item) => item.type),
          ["issue_created"],
        )
      }),
    )
  })

  describe("列表筛选与游标分页", () => {
    test.effect("按 last_seen 游标分页走完所有页不重复不漏行，且按 releaseId 精确过滤", () =>
      Effect.gen(function* () {
        const store = yield* IssueStore
        const pid = projectId("601")
        const releaseA = "019845e1-682f-4b02-a706-3b2422d13b01"
        const releaseB = "019845e1-682f-4b02-a706-3b2422d13b02"

        const timestamps = [
          1_700_006_100, 1_700_006_200, 1_700_006_200, 1_700_006_300, 1_700_006_400,
        ]
        const createdIds: IssueId[] = []

        for (const [index, ts] of timestamps.entries()) {
          const result = yield* recordIssue(pid, `page-hash-${String(index)}`, 600 + index, ts, {
            title: `错误 ${String(index)}`,
          })
          createdIds.push(result.issueId)
          yield* inTx(
            store.recordRelease({
              hashId: result.hashId,
              releaseId: index % 2 === 0 ? releaseA : releaseB,
              environment: "prod",
              timestamp: ts,
            }),
          )
        }

        const full = yield* store.list(pid, makeListOptions({ limit: 50 }))
        assert.strictEqual(full.items.length, 5)
        assert.isTrue(Option.isNone(full.nextCursor))

        const paged = yield* collectCursorPages((cursor: ListOptions["cursor"]) =>
          store.list(pid, makeListOptions({ limit: 2, cursor })),
        )
        assert.deepStrictEqual(
          paged.map((item) => item.id),
          full.items.map((item) => item.id),
        )

        const onlyReleaseA = yield* store.list(
          pid,
          makeListOptions({ release: Option.some({ id: releaseA, version: "v1" }), limit: 50 }),
        )
        assert.strictEqual(onlyReleaseA.items.length, 3)
        assert.deepStrictEqual(
          new Set(onlyReleaseA.items.map((item) => item.id)),
          new Set([createdIds[0], createdIds[2], createdIds[4]]),
        )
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
          const { issueId } = yield* recordIssue(
            pid,
            `metric-page-${String(index)}`,
            nextEventSeq,
            ts,
            { title: `指标错误 ${String(index)}` },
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

        const paged = yield* collectCursorPages((cursor: ListOptions["cursor"]) =>
          store.list(
            pid,
            makeListOptions({
              sort: Option.some("events"),
              start: Option.some(windowStart),
              end: Option.some(windowEnd),
              limit: 2,
              cursor,
            }),
          ),
        )
        assert.deepStrictEqual(
          paged.map((item) => item.id),
          full.items.map((item) => item.id),
        )
      }),
    )
  })
})
