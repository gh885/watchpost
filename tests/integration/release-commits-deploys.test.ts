import { assert } from "@effect/vitest"
import { IssueSchema } from "@watchpost/issues"
import {
  ReleaseCommitSchema,
  ReleaseDeploySchema,
  ReleaseFileChangeSchema,
  ReleaseSummarySchema,
} from "@watchpost/releases"
import { listSchema, nowSeconds } from "@watchpost/testing/effect"
import { Effect, Option, Schema } from "effect"

import { buildEventEnvelope, errorPayload } from "../shared/envelope.ts"
import { EndToEndEnv, withEndToEnd } from "./harness.ts"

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
const DeployInfoSchema = Schema.Struct({ environment: Schema.String, dateFinished: Schema.String })

const isoFromSeconds = (seconds: number) => new Date(seconds * 1000).toISOString()
const shaOf = (char: string) => char.repeat(40)

withEndToEnd("跨应用闭环：Release 提交、部署、归档与删除保护", (test) => {
  test.effect("CLI 契约与内部 API 共享提交、文件、部署数据并执行删除保护", () =>
    Effect.gen(function* () {
      const env = yield* EndToEndEnv
      const tenant = yield* env.provisionTenant()
      const client = env.forTenant(tenant)
      const cliPath = (suffix: string) =>
        `/api/0/organizations/${encodeURIComponent(tenant.organizationSlug)}${suffix}`
      const cliFetch = (suffix: string, method: "POST" | "PUT" | "DELETE", body?: unknown) =>
        client.fetch(
          cliPath(suffix),
          body === undefined
            ? { method }
            : {
                method,
                headers: { "content-type": "application/json" },
                body: JSON.stringify(body),
              },
        )
      const releaseSummary = (version: string) =>
        client.getJson(ReleaseSummarySchema, `/releases/${version}`)

      assert.strictEqual((yield* env.apiFetch(cliPath("/repos/"))).status, 401)
      assert.deepStrictEqual(
        yield* client.getJson(Schema.Array(Schema.Unknown), cliPath("/repos/")),
        [],
      )

      const created = yield* client.postJson(ReleaseInfoSchema, cliPath("/releases/"), {
        version: "2.5.0",
        projects: [tenant.projectSlug],
        url: "https://example.com/releases/2.5.0",
        dateStarted: isoFromSeconds(1_700_600_000),
        dateReleased: null,
      })
      assert.strictEqual(created.version, "2.5.0")
      assert.deepStrictEqual(
        created.projects.map((project) => project.slug),
        [tenant.projectSlug],
      )
      assert.strictEqual(Option.getOrNull(created.url), "https://example.com/releases/2.5.0")
      assert.strictEqual(created.commitCount, 0)
      assert.strictEqual(
        (yield* cliFetch("/releases/", "POST", { version: "2.5.1", projects: ["missing-project"] }))
          .status,
        400,
      )

      const commits = [
        {
          id: shaOf("b"),
          repository: "watchpost/app",
          message: "fix: handle empty release commits\n\nbody",
          author_name: "Ada",
          author_email: "ada@example.com",
          timestamp: isoFromSeconds(1_700_600_300),
          patch_set: [
            { path: "src/release.ts", type: "M" },
            { path: "src/new.ts", type: "A" },
          ],
        },
        {
          id: shaOf("a"),
          repository: "watchpost/app",
          message: "chore: earlier commit #skipsentry",
          timestamp: isoFromSeconds(1_700_600_200),
          patch_set: [{ path: "src/old.ts", type: "D" }],
        },
        {
          id: shaOf("c"),
          repository: "watchpost/app",
          message: "feat: previous change",
          timestamp: isoFromSeconds(1_700_600_100),
          patch_set: [{ path: "src/release.ts", type: "M" }],
        },
      ]
      const put = yield* cliFetch("/releases/2.5.0/", "PUT", { commits })
      assert.strictEqual(put.status, 200, put.text)

      const cliCommits = yield* client.getJson(
        CommitListSchema,
        cliPath("/releases/2.5.0/commits/"),
      )
      assert.deepStrictEqual(
        cliCommits.map((commit) => commit.id),
        [shaOf("b"), shaOf("c")],
      )
      assert.strictEqual((yield* releaseSummary("2.5.0")).commit_count, 2)

      const internalCommits = yield* client.getJson(
        listSchema("commits", ReleaseCommitSchema),
        "/releases/2.5.0/commits",
      )
      assert.strictEqual(
        Option.getOrNull(internalCommits.commits[0]?.author_name ?? Option.none()),
        "Ada",
      )
      const internalFiles = yield* client.getJson(
        listSchema("files", ReleaseFileChangeSchema),
        "/releases/2.5.0/files",
      )
      assert.deepStrictEqual(
        internalFiles.files.map((file) => ({
          filename: file.filename,
          type: file.type,
          commitId: file.commit_id,
        })),
        [
          { filename: "src/new.ts", type: "A", commitId: shaOf("b") },
          { filename: "src/release.ts", type: "M", commitId: shaOf("b") },
          { filename: "src/release.ts", type: "M", commitId: shaOf("c") },
        ],
      )

      yield* client.postJson(ReleaseInfoSchema, cliPath("/releases/"), {
        version: "2.6.0",
        projects: [tenant.projectSlug],
      })
      const previous = yield* client.getJson(
        ReleaseInfoSchema,
        cliPath("/releases/2.6.0/previous-with-commits/"),
      )
      assert.strictEqual(previous.version, "2.5.0")

      const finalizedAt = 1_700_700_000
      const finalized = yield* client.putJson(ReleaseInfoSchema, cliPath("/releases/2.6.0/"), {
        projects: [tenant.projectSlug],
        dateReleased: isoFromSeconds(finalizedAt),
      })
      assert.strictEqual(Option.getOrNull(finalized.dateReleased), isoFromSeconds(finalizedAt))
      assert.strictEqual(
        Option.getOrNull((yield* releaseSummary("2.6.0")).released_at),
        finalizedAt,
      )

      const deploy = yield* client.postJson(DeployInfoSchema, cliPath("/releases/2.6.0/deploys/"), {
        environment: "production",
        name: "deploy-1",
        dateStarted: isoFromSeconds(1_700_700_010),
        dateFinished: isoFromSeconds(1_700_700_100),
      })
      assert.strictEqual(deploy.dateFinished, isoFromSeconds(1_700_700_100))
      const internalDeploys = yield* client.getJson(
        listSchema("deploys", ReleaseDeploySchema),
        "/releases/2.6.0/deploys",
      )
      assert.deepStrictEqual(
        internalDeploys.deploys.map((item) => ({
          environment: item.environment,
          dateFinished: item.date_finished,
        })),
        [{ environment: "production", dateFinished: 1_700_700_100 }],
      )

      const archived = yield* client.postJson(ReleaseInfoSchema, cliPath("/releases/"), {
        version: "2.5.0",
        projects: [],
        status: "archived",
      })
      assert.strictEqual(archived.status, "archived")
      assert.strictEqual((yield* releaseSummary("2.5.0")).status, "archived")

      assert.strictEqual(
        (yield* cliFetch("/releases/2.5.0/", "PUT", {
          refs: [{ repository: "watchpost/app", commit: shaOf("d") }],
        })).status,
        400,
      )
      const cleared = yield* cliFetch("/releases/2.5.0/", "PUT", { refs: [] })
      assert.strictEqual(cleared.status, 200, cleared.text)

      const payload = errorPayload({
        timestamp: Math.floor(yield* nowSeconds) - 5,
        environment: "production",
        release: "2.6.0",
        type: "TypeError",
        value: "cannot read release commits",
        frames: [{ filename: "app/release.ts", function: "loadRelease", lineno: 12, in_app: true }],
      })
      const response = yield* client.sendEnvelope(
        buildEventEnvelope("40000000000040008000000000000001", payload),
      )
      assert.strictEqual(response.status, 200, response.text)
      const issue = yield* client.waitForIssue("Release 事件建立未解决 Issue", (issues) =>
        issues.find((item) => item.count === 1),
      )
      assert.strictEqual(issue.status, "unresolved")

      assert.strictEqual((yield* cliFetch("/releases/2.6.0/", "DELETE")).status, 400)
      yield* client.patchJson(IssueSchema, `/issues/${issue.id}`, { status: "resolved" })
      const deleted = yield* cliFetch("/releases/2.6.0/", "DELETE")
      assert.strictEqual(deleted.status, 204, deleted.text)
      assert.strictEqual((yield* client.fetch("/releases/2.6.0")).status, 404)
    }),
  )
})
