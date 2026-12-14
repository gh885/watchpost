import { assert } from "@effect/vitest"
import { IssueSchema, StatusActivitySchema } from "@watchpost/issues/model"
import { DateTime, Effect, Option, Schema } from "effect"

import { EndToEndEnv, waitUntil, withEndToEnd } from "./harness.ts"

const IssueListResponseSchema = Schema.Struct({
  issues: Schema.Array(IssueSchema),
})

const ActivityListResponseSchema = Schema.Struct({
  activities: Schema.Array(StatusActivitySchema),
})

const ReleaseSummarySchema = Schema.Struct({
  version: Schema.String,
  created_at: Schema.Finite,
  released_at: Schema.OptionFromNullOr(Schema.Finite),
  first_seen: Schema.Finite,
  last_seen: Schema.Finite,
  new_groups: Schema.Int,
})

const ReleaseListResponseSchema = Schema.Struct({
  releases: Schema.Array(ReleaseSummarySchema),
})

const IssueReleaseListSchema = Schema.Struct({
  releases: Schema.Array(
    Schema.Struct({
      version: Schema.String,
      environment: Schema.String,
      first_seen: Schema.Finite,
      last_seen: Schema.Finite,
    }),
  ),
})

const stringifyJson = (value: unknown): string => JSON.stringify(value)

const buildReleaseEventEnvelope = (options: {
  readonly eventId: string
  readonly release: string
  readonly timestamp: number
}): string => {
  const payload = {
    event_id: options.eventId,
    timestamp: options.timestamp,
    level: "error",
    environment: "prod",
    release: options.release,
    exception: {
      values: [
        {
          type: "RangeError",
          value: "invalid page index",
          stacktrace: {
            frames: [
              {
                filename: "app/pager.ts",
                function: "nextPage",
                lineno: 18,
                colno: 9,
                in_app: true,
              },
            ],
          },
        },
      ],
    },
  }
  return `${stringifyJson({ event_id: options.eventId })}\n${stringifyJson({ type: "event" })}\n${stringifyJson(payload)}\n`
}

withEndToEnd("跨应用闭环：Issue 处置与「在下一个 Release 中解决」回归重开", (test) => {
  test.effect(
    "旧 Release 再次上报不回归，新 Release 越过宽限后自动回归并写入活动流与 Release 视图",
    () =>
      Effect.gen(function* () {
        const env = yield* EndToEndEnv
        const tenant = yield* env.provisionTenant()
        const authHeaders = { authorization: `Bearer ${tenant.token}` }

        const sendReleaseEvent = (eventId: string, release: string, timestamp: number) =>
          Effect.gen(function* () {
            const response = yield* env.relayFetch(`/api/${tenant.projectId}/envelope/`, {
              method: "POST",
              headers: {
                "content-type": "application/x-sentry-envelope",
                "x-sentry-auth": `Sentry sentry_version=7, sentry_key=${tenant.publicKey}`,
              },
              body: buildReleaseEventEnvelope({ eventId, release, timestamp }),
            })
            assert.strictEqual(response.status, 200, response.text)
          })

        const start = DateTime.toEpochMillis(yield* DateTime.now) / 1000
        yield* sendReleaseEvent("30000000000040008000000000000001", "1.0.0", start)

        const initialIssue = yield* waitUntil(
          "首条 1.0.0 事件建立 Issue",
          Effect.gen(function* () {
            const listed = yield* env.apiJson(
              IssueListResponseSchema,
              `/api/${tenant.projectId}/issues`,
              { headers: authHeaders },
            )
            return Option.fromUndefinedOr(listed.issues[0])
          }),
        )
        assert.strictEqual(initialIssue.count, 1)
        assert.strictEqual(initialIssue.status, "unresolved")

        const releasesAfterFirst = yield* env.apiJson(
          ReleaseListResponseSchema,
          `/api/${tenant.projectId}/releases`,
          { headers: authHeaders },
        )
        assert.strictEqual(releasesAfterFirst.releases.length, 1)
        assert.strictEqual(releasesAfterFirst.releases[0]?.version, "1.0.0")
        assert.strictEqual(releasesAfterFirst.releases[0]?.new_groups, 1)

        const resolved = yield* env.apiJson(
          IssueSchema,
          `/api/${tenant.projectId}/issues/${initialIssue.id}`,
          {
            method: "PATCH",
            headers: { ...authHeaders, "content-type": "application/json" },
            body: stringifyJson({ status: "resolved", resolvedInNextRelease: true }),
          },
        )
        assert.strictEqual(resolved.status, "resolved")

        const afterResolve = DateTime.toEpochMillis(yield* DateTime.now) / 1000
        yield* sendReleaseEvent("30000000000040008000000000000002", "1.0.0", afterResolve + 10)

        const afterOldRelease = yield* waitUntil(
          "旧 Release 1.0.0 第二条事件被计数",
          Effect.gen(function* () {
            const current = yield* env.apiJson(
              IssueSchema,
              `/api/${tenant.projectId}/issues/${initialIssue.id}`,
              { headers: authHeaders },
            )
            return current.count === 2 ? Option.some(current) : Option.none()
          }),
        )
        assert.strictEqual(
          afterOldRelease.status,
          "resolved",
          "处于「在下一个 Release 中解决」时，旧 Release 事件不应触发回归",
        )

        const afterSecond = DateTime.toEpochMillis(yield* DateTime.now) / 1000
        yield* sendReleaseEvent("30000000000040008000000000000003", "1.1.0", afterSecond + 12)

        const regressed = yield* waitUntil(
          "新 Release 1.1.0 事件触发自动回归",
          Effect.gen(function* () {
            const current = yield* env.apiJson(
              IssueSchema,
              `/api/${tenant.projectId}/issues/${initialIssue.id}`,
              { headers: authHeaders },
            )
            return current.count === 3 ? Option.some(current) : Option.none()
          }),
        )
        assert.strictEqual(
          regressed.status,
          "unresolved",
          "新 Release 创建晚于解决锚点且越过 5 秒宽限后应自动重开为 unresolved",
        )

        const activity = yield* env.apiJson(
          ActivityListResponseSchema,
          `/api/${tenant.projectId}/issues/${initialIssue.id}/activity`,
          { headers: authHeaders },
        )
        const autoRegression = activity.activities.find(
          (entry) =>
            entry.previousStatus === "resolved" &&
            entry.status === "unresolved" &&
            Option.isNone(entry.actorId),
        )
        assert.isDefined(autoRegression, "活动流应记录 actorId 为空的自动回归条目")

        const issueReleases = yield* env.apiJson(
          IssueReleaseListSchema,
          `/api/${tenant.projectId}/issues/${initialIssue.id}/releases`,
          { headers: authHeaders },
        )
        assert.deepStrictEqual(issueReleases.releases.map((item) => item.version).toSorted(), [
          "1.0.0",
          "1.1.0",
        ])

        const newRelease = yield* env.apiJson(
          ReleaseSummarySchema,
          `/api/${tenant.projectId}/releases/1.1.0`,
          { headers: authHeaders },
        )
        assert.strictEqual(newRelease.version, "1.1.0")
        assert.strictEqual(newRelease.new_groups, 0)
      }),
  )
})
