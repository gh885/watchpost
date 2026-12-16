import { assert } from "@effect/vitest"
import { IssueSchema, StatusActivitySchema } from "@watchpost/issues"
import { IssueReleaseSchema, ReleaseSummarySchema } from "@watchpost/releases"
import { listSchema, nowSeconds, waitUntil } from "@watchpost/testing/effect"
import { Effect, Option } from "effect"

import { buildEventEnvelope, errorPayload } from "../shared/envelope.ts"
import { EndToEndEnv, withEndToEnd } from "./harness.ts"

const ActivityListSchema = listSchema("activities", StatusActivitySchema)
const ReleaseListSchema = listSchema("releases", ReleaseSummarySchema)
const IssueReleaseListSchema = listSchema("releases", IssueReleaseSchema)

const releaseEnvelope = (eventId: string, release: string, timestamp: number): string =>
  buildEventEnvelope(
    eventId,
    errorPayload({
      timestamp,
      release,
      type: "RangeError",
      value: "invalid page index",
      frames: [
        { filename: "app/pager.ts", function: "nextPage", lineno: 18, colno: 9, in_app: true },
      ],
    }),
  )

withEndToEnd("跨应用闭环：Issue 处置与「在下一个 Release 中解决」回归重开", (test) => {
  test.effect(
    "旧 Release 再次上报不回归，新 Release 越过宽限后自动回归并写入活动流与 Release 视图",
    () =>
      Effect.gen(function* () {
        const env = yield* EndToEndEnv
        const client = env.forTenant(yield* env.provisionTenant())

        const send = (eventId: string, release: string, offset = 0) =>
          Effect.flatMap(nowSeconds, (now) =>
            Effect.map(
              client.sendEnvelope(releaseEnvelope(eventId, release, now + offset)),
              (response) => {
                assert.strictEqual(response.status, 200, response.text)
              },
            ),
          )

        const waitCount = (issueId: string, count: number, label: string) =>
          waitUntil(
            label,
            Effect.map(client.getJson(IssueSchema, `/issues/${issueId}`), (issue) =>
              issue.count === count ? Option.some(issue) : Option.none(),
            ),
          )

        yield* send("30000000000040008000000000000001", "1.0.0")
        const initial = yield* client.waitForIssue("首条 1.0.0 事件建立 Issue")
        assert.strictEqual(initial.count, 1)
        assert.strictEqual(initial.status, "unresolved")

        const afterFirst = yield* client.getJson(ReleaseListSchema, "/releases")
        assert.strictEqual(afterFirst.releases.length, 1)
        assert.strictEqual(afterFirst.releases[0]?.version, "1.0.0")
        assert.strictEqual(afterFirst.releases[0]?.new_groups, 1)

        const resolved = yield* client.patchJson(IssueSchema, `/issues/${initial.id}`, {
          status: "resolved",
          resolvedInNextRelease: true,
        })
        assert.strictEqual(resolved.status, "resolved")

        yield* send("30000000000040008000000000000002", "1.0.0", 10)
        const afterOld = yield* waitCount(initial.id, 2, "旧 Release 1.0.0 第二条事件被计数")
        assert.strictEqual(
          afterOld.status,
          "resolved",
          "处于「在下一个 Release 中解决」时，旧 Release 事件不应触发回归",
        )

        yield* send("30000000000040008000000000000003", "1.1.0", 12)
        const regressed = yield* waitCount(initial.id, 3, "新 Release 1.1.0 事件触发自动回归")
        assert.strictEqual(
          regressed.status,
          "unresolved",
          "新 Release 创建晚于解决锚点且越过 5 秒宽限后应自动重开为 unresolved",
        )

        const activity = yield* client.getJson(ActivityListSchema, `/issues/${initial.id}/activity`)
        const autoRegression = activity.activities.find(
          (entry) =>
            entry.previousStatus === "resolved" &&
            entry.status === "unresolved" &&
            Option.isNone(entry.actorId),
        )
        assert.isDefined(autoRegression, "活动流应记录 actorId 为空的自动回归条目")

        const issueReleases = yield* client.getJson(
          IssueReleaseListSchema,
          `/issues/${initial.id}/releases`,
        )
        assert.deepStrictEqual(issueReleases.releases.map((item) => item.version).toSorted(), [
          "1.0.0",
          "1.1.0",
        ])

        const newRelease = yield* client.getJson(ReleaseSummarySchema, "/releases/1.1.0")
        assert.strictEqual(newRelease.version, "1.1.0")
        assert.strictEqual(newRelease.new_groups, 0)
      }),
  )
})
