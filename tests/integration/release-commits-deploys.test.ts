import { assert } from "@effect/vitest"
import {
  ReleaseCommitSchema,
  ReleaseDeploySchema,
  ReleaseFileChangeSchema,
  ReleaseSummarySchema,
} from "@watchpost/releases"
import { Clock, Effect, Option, Schema } from "effect"

import { EndToEndEnv, waitUntil, withEndToEnd } from "./harness.ts"

const ReleaseInfoSchema = Schema.Struct({
  version: Schema.String,
  dateReleased: Schema.OptionFromNullOr(Schema.String),
  projects: Schema.Array(Schema.Struct({ slug: Schema.String })),
  commitCount: Schema.Int,
  status: Schema.String,
  url: Schema.OptionFromNullOr(Schema.String),
})

const CommitListSchema = Schema.Array(
  Schema.Struct({ id: Schema.String, repository: Schema.Struct({ name: Schema.String }) }),
)

const DeploySchema = Schema.Struct({
  environment: Schema.String,
  dateFinished: Schema.String,
})

const IssuesSchema = Schema.Struct({
  issues: Schema.Array(
    Schema.Struct({ id: Schema.String, status: Schema.String, count: Schema.Int }),
  ),
})

const iso = (seconds: number) => new Date(seconds * 1000).toISOString()
const stringifyJson = (value: unknown): string => JSON.stringify(value)

const releaseEventEnvelope = (eventId: string, release: string, timestamp: number): string => {
  const payload = {
    event_id: eventId,
    timestamp,
    level: "error",
    environment: "production",
    release,
    exception: {
      values: [
        {
          type: "TypeError",
          value: "cannot read release commits",
          stacktrace: {
            frames: [
              { filename: "app/release.ts", function: "loadRelease", lineno: 12, in_app: true },
            ],
          },
        },
      ],
    },
  }
  return `${stringifyJson({ event_id: eventId })}\n${stringifyJson({ type: "event" })}\n${stringifyJson(payload)}\n`
}

withEndToEnd("跨应用闭环：Release 提交、部署、归档与删除保护", (test) => {
  test.effect("CLI 契约与内部 API 共享提交、文件、部署数据并执行删除保护", () =>
    Effect.gen(function* () {
      const env = yield* EndToEndEnv
      const tenant = yield* env.provisionTenant()
      const authHeaders = { authorization: `Bearer ${tenant.token}` }
      const jsonHeaders = { ...authHeaders, "content-type": "application/json" }
      const org = encodeURIComponent(tenant.organizationSlug)
      const cli = (path: string, init?: RequestInit) =>
        env.apiFetch(`/api/0/organizations/${org}${path}`, { ...init, headers: jsonHeaders })
      const internal = (path: string) =>
        env.apiJson(ReleaseSummarySchema, `/api/${tenant.projectId}${path}`, {
          headers: authHeaders,
        })

      const unauthenticated = yield* env.apiFetch(`/api/0/organizations/${org}/repos/`)
      assert.strictEqual(unauthenticated.status, 401)
      const repos = yield* env.apiJson(
        Schema.Array(Schema.Unknown),
        `/api/0/organizations/${org}/repos/`,
        { headers: authHeaders },
      )
      assert.deepStrictEqual(repos, [])

      const created = yield* env.apiJson(
        ReleaseInfoSchema,
        `/api/0/organizations/${org}/releases/`,
        {
          method: "POST",
          headers: jsonHeaders,
          body: stringifyJson({
            version: "2.5.0",
            projects: [tenant.projectSlug],
            url: "https://example.com/releases/2.5.0",
            dateStarted: iso(1_700_600_000),
            dateReleased: null,
          }),
        },
      )
      assert.strictEqual(created.version, "2.5.0")
      assert.deepStrictEqual(
        created.projects.map((project) => project.slug),
        [tenant.projectSlug],
      )
      assert.strictEqual(Option.getOrNull(created.url), "https://example.com/releases/2.5.0")
      assert.strictEqual(created.commitCount, 0)

      const invalidProject = yield* cli("/releases/", {
        method: "POST",
        body: stringifyJson({ version: "2.5.1", projects: ["missing-project"] }),
      })
      assert.strictEqual(invalidProject.status, 400)

      const commits = [
        {
          id: "b".repeat(40),
          repository: "watchpost/app",
          message: "fix: handle empty release commits\n\nbody",
          author_name: "Ada",
          author_email: "ada@example.com",
          timestamp: iso(1_700_600_300),
          patch_set: [
            { path: "src/release.ts", type: "M" },
            { path: "src/new.ts", type: "A" },
          ],
        },
        {
          id: "a".repeat(40),
          repository: "watchpost/app",
          message: "chore: earlier commit #skipsentry",
          timestamp: iso(1_700_600_200),
          patch_set: [{ path: "src/old.ts", type: "D" }],
        },
        {
          id: "c".repeat(40),
          repository: "watchpost/app",
          message: "feat: previous change",
          timestamp: iso(1_700_600_100),
          patch_set: [{ path: "src/release.ts", type: "M" }],
        },
      ]
      const putCommits = yield* cli("/releases/2.5.0/", {
        method: "PUT",
        body: stringifyJson({ commits }),
      })
      assert.strictEqual(putCommits.status, 200, putCommits.text)

      const cliCommits = yield* env.apiJson(
        CommitListSchema,
        `/api/0/organizations/${org}/releases/2.5.0/commits/`,
        { headers: authHeaders },
      )
      assert.deepStrictEqual(
        cliCommits.map((commit) => commit.id),
        ["b".repeat(40), "c".repeat(40)],
      )
      const summary = yield* internal("/releases/2.5.0")
      assert.strictEqual(summary.commit_count, 2)

      const internalCommits = yield* env.apiJson(
        Schema.Struct({ commits: Schema.Array(ReleaseCommitSchema) }),
        `/api/${tenant.projectId}/releases/2.5.0/commits`,
        { headers: authHeaders },
      )
      assert.strictEqual(
        Option.getOrNull(internalCommits.commits[0]?.author_name ?? Option.none()),
        "Ada",
      )
      const internalFiles = yield* env.apiJson(
        Schema.Struct({ files: Schema.Array(ReleaseFileChangeSchema) }),
        `/api/${tenant.projectId}/releases/2.5.0/files`,
        { headers: authHeaders },
      )
      assert.deepStrictEqual(
        internalFiles.files.map((file) => [file.filename, file.type, file.commit_id]),
        [
          ["src/new.ts", "A", "b".repeat(40)],
          ["src/release.ts", "M", "b".repeat(40)],
          ["src/release.ts", "M", "c".repeat(40)],
        ],
      )

      yield* env.apiJson(ReleaseInfoSchema, `/api/0/organizations/${org}/releases/`, {
        method: "POST",
        headers: jsonHeaders,
        body: stringifyJson({ version: "2.6.0", projects: [tenant.projectSlug] }),
      })
      const previous = yield* env.apiJson(
        ReleaseInfoSchema,
        `/api/0/organizations/${org}/releases/2.6.0/previous-with-commits/`,
        { headers: authHeaders },
      )
      assert.strictEqual(previous.version, "2.5.0")

      const finalizedAt = 1_700_700_000
      const finalized = yield* env.apiJson(
        ReleaseInfoSchema,
        `/api/0/organizations/${org}/releases/2.6.0/`,
        {
          method: "PUT",
          headers: jsonHeaders,
          body: stringifyJson({
            projects: [tenant.projectSlug],
            dateReleased: iso(finalizedAt),
          }),
        },
      )
      assert.strictEqual(Option.getOrNull(finalized.dateReleased), iso(finalizedAt))
      assert.strictEqual(
        Option.getOrNull((yield* internal("/releases/2.6.0")).released_at),
        finalizedAt,
      )

      const deploy = yield* env.apiJson(
        DeploySchema,
        `/api/0/organizations/${org}/releases/2.6.0/deploys/`,
        {
          method: "POST",
          headers: jsonHeaders,
          body: stringifyJson({
            environment: "production",
            name: "deploy-1",
            dateStarted: iso(1_700_700_010),
            dateFinished: iso(1_700_700_100),
          }),
        },
      )
      assert.strictEqual(deploy.dateFinished, iso(1_700_700_100))
      const internalDeploys = yield* env.apiJson(
        Schema.Struct({ deploys: Schema.Array(ReleaseDeploySchema) }),
        `/api/${tenant.projectId}/releases/2.6.0/deploys`,
        { headers: authHeaders },
      )
      assert.deepStrictEqual(
        internalDeploys.deploys.map((item) => [item.environment, item.date_finished]),
        [["production", 1_700_700_100]],
      )

      const archived = yield* env.apiJson(
        ReleaseInfoSchema,
        `/api/0/organizations/${org}/releases/`,
        {
          method: "POST",
          headers: jsonHeaders,
          body: stringifyJson({ version: "2.5.0", projects: [], status: "archived" }),
        },
      )
      assert.strictEqual(archived.status, "archived")
      assert.strictEqual((yield* internal("/releases/2.5.0")).status, "archived")

      const rejectedRefs = yield* cli("/releases/2.5.0/", {
        method: "PUT",
        body: stringifyJson({ refs: [{ repository: "watchpost/app", commit: "d".repeat(40) }] }),
      })
      assert.strictEqual(rejectedRefs.status, 400)
      const cleared = yield* cli("/releases/2.5.0/", {
        method: "PUT",
        body: stringifyJson({ refs: [] }),
      })
      assert.strictEqual(cleared.status, 200, cleared.text)

      const now = Math.floor((yield* Clock.currentTimeMillis) / 1000)
      const response = yield* env.relayFetch(`/api/${tenant.projectId}/envelope/`, {
        method: "POST",
        headers: {
          "content-type": "application/x-sentry-envelope",
          "x-sentry-auth": `Sentry sentry_version=7, sentry_key=${tenant.publicKey}`,
        },
        body: releaseEventEnvelope("40000000000040008000000000000001", "2.6.0", now - 5),
      })
      assert.strictEqual(response.status, 200, response.text)
      const issue = yield* waitUntil(
        "Release 事件建立未解决 Issue",
        Effect.gen(function* () {
          const listed = yield* env.apiJson(IssuesSchema, `/api/${tenant.projectId}/issues`, {
            headers: authHeaders,
          })
          return Option.fromUndefinedOr(listed.issues.find((item) => item.count === 1))
        }),
      )
      assert.strictEqual(issue.status, "unresolved")

      const blocked = yield* cli("/releases/2.6.0/", { method: "DELETE" })
      assert.strictEqual(blocked.status, 400)
      yield* env.apiJson(
        Schema.Struct({ status: Schema.String }),
        `/api/${tenant.projectId}/issues/${issue.id}`,
        {
          method: "PATCH",
          headers: jsonHeaders,
          body: stringifyJson({ status: "resolved" }),
        },
      )
      const deleted = yield* cli("/releases/2.6.0/", { method: "DELETE" })
      assert.strictEqual(deleted.status, 204, deleted.text)
      const gone = yield* env.apiFetch(`/api/${tenant.projectId}/releases/2.6.0`, {
        headers: authHeaders,
      })
      assert.strictEqual(gone.status, 404)
    }),
  )
})
