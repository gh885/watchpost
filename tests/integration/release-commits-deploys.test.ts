import { assert } from "@effect/vitest"
import { nowSeconds } from "@watchpost/testing/effect"
import { Effect, Option, Schema } from "effect"

import { buildEventEnvelope, errorPayload, makeEventId } from "../shared/envelope.ts"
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

withEndToEnd("跨应用闭环：Release CLI 协议转换、输入校验与删除保护", (test) => {
  test.effect(
    "CLI camelCase/ISO 与内部 snake_case/unix 秒互操作，拒绝非法项目与非空 refs 并支持清空",
    () =>
      Effect.gen(function* () {
        const env = yield* EndToEndEnv
        const tenant = yield* env.provisionTenant()
        const client = yield* env.forTenant(tenant)
        const cliPath = (suffix: string) =>
          `/api/0/organizations/${encodeURIComponent(tenant.organizationSlug)}${suffix}`
        const releaseSummary = (version: string) =>
          client.api.releases.getRelease({ params: { projectId: tenant.projectId, version } })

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
        assert.deepStrictEqual(created.url, Option.some("https://example.com/releases/2.5.0"))
        assert.strictEqual(created.commitCount, 0)
        assert.strictEqual(
          (yield* client.sendJson("POST", cliPath("/releases/"), {
            version: "2.5.1",
            projects: ["missing-project"],
          })).status,
          400,
        )

        const put = yield* client.sendJson("PUT", cliPath("/releases/2.5.0/"), {
          commits: [
            {
              id: shaOf("b"),
              repository: "watchpost/app",
              message: "fix: handle release commits",
              author_name: "Ada",
              author_email: "ada@example.com",
              timestamp: isoFromSeconds(1_700_600_300),
              patch_set: [
                { path: "src/release.ts", type: "M" },
                { path: "src/new.ts", type: "A" },
              ],
            },
          ],
        })
        assert.strictEqual(put.status, 200, put.text)

        const cliCommits = yield* client.getJson(
          CommitListSchema,
          cliPath("/releases/2.5.0/commits/"),
        )
        assert.deepStrictEqual(
          cliCommits.map((commit) => commit.id),
          [shaOf("b")],
        )
        assert.strictEqual((yield* releaseSummary("2.5.0")).commit_count, 1)

        const internalCommits = yield* client.api.releases.listReleaseCommits({
          params: { projectId: tenant.projectId, version: "2.5.0" },
        })
        assert.deepStrictEqual(internalCommits.commits[0]?.author_name, Option.some("Ada"))

        const internalFiles = yield* client.api.releases.listReleaseFiles({
          params: { projectId: tenant.projectId, version: "2.5.0" },
        })
        assert.deepStrictEqual(
          internalFiles.files.map((file) => [file.filename, file.type, file.commit_id]),
          [
            ["src/new.ts", "A", shaOf("b")],
            ["src/release.ts", "M", shaOf("b")],
          ],
        )

        yield* client.postJson(ReleaseInfoSchema, cliPath("/releases/"), {
          version: "2.6.0",
          projects: [tenant.projectSlug],
        })
        assert.strictEqual(
          (yield* client.getJson(
            ReleaseInfoSchema,
            cliPath("/releases/2.6.0/previous-with-commits/"),
          )).version,
          "2.5.0",
        )

        const finalizedAt = 1_700_700_000
        const finalized = yield* client.putJson(ReleaseInfoSchema, cliPath("/releases/2.6.0/"), {
          projects: [tenant.projectSlug],
          dateReleased: isoFromSeconds(finalizedAt),
        })
        assert.deepStrictEqual(finalized.dateReleased, Option.some(isoFromSeconds(finalizedAt)))
        assert.deepStrictEqual(
          (yield* releaseSummary("2.6.0")).released_at,
          Option.some(finalizedAt),
        )

        const deploy = yield* client.postJson(
          DeployInfoSchema,
          cliPath("/releases/2.6.0/deploys/"),
          {
            environment: "production",
            name: "deploy-1",
            dateStarted: isoFromSeconds(1_700_700_010),
            dateFinished: isoFromSeconds(1_700_700_100),
          },
        )
        assert.strictEqual(deploy.dateFinished, isoFromSeconds(1_700_700_100))
        const internalDeploys = yield* client.api.releases.listReleaseDeploys({
          params: { projectId: tenant.projectId, version: "2.6.0" },
        })
        assert.deepStrictEqual(
          internalDeploys.deploys.map((item) => [item.environment, item.date_finished]),
          [["production", 1_700_700_100]],
        )

        const archived = yield* client.postJson(ReleaseInfoSchema, cliPath("/releases/"), {
          version: "2.5.0",
          projects: [],
          status: "archived",
        })
        assert.strictEqual(archived.status, "archived")
        assert.strictEqual((yield* releaseSummary("2.5.0")).status, "archived")

        assert.strictEqual(
          (yield* client.sendJson("PUT", cliPath("/releases/2.5.0/"), {
            refs: [{ repository: "watchpost/app", commit: shaOf("d") }],
          })).status,
          400,
        )
        const cleared = yield* client.sendJson("PUT", cliPath("/releases/2.5.0/"), { refs: [] })
        assert.strictEqual(cleared.status, 200, cleared.text)
        assert.deepStrictEqual(
          yield* client.getJson(CommitListSchema, cliPath("/releases/2.5.0/commits/")),
          [],
        )
        assert.strictEqual((yield* releaseSummary("2.5.0")).commit_count, 0)
      }),
  )

  test.effect(
    "Relay 上报产生未解决 Issue 时 CLI 删除 Release 返回 400，解决后返回 204 并清除",
    () =>
      Effect.gen(function* () {
        const env = yield* EndToEndEnv
        const tenant = yield* env.provisionTenant()
        const client = yield* env.forTenant(tenant)
        const cliReleasePath = `/api/0/organizations/${encodeURIComponent(tenant.organizationSlug)}/releases/2.6.0/`

        const payload = errorPayload({
          timestamp: Math.floor(yield* nowSeconds) - 5,
          environment: "production",
          release: "2.6.0",
          type: "TypeError",
          value: "cannot read release commits",
          frames: [
            { filename: "app/release.ts", function: "loadRelease", lineno: 12, in_app: true },
          ],
        })
        yield* client.sendEventOk(buildEventEnvelope(makeEventId(0x601), payload))

        const issue = yield* client.waitForIssue("Release 事件建立未解决 Issue", (issues) =>
          issues.find((item) => item.count === 1),
        )
        assert.strictEqual(issue.status, "unresolved")

        assert.strictEqual((yield* client.sendJson("DELETE", cliReleasePath)).status, 400)
        yield* client.api.issues.setIssueStatus({
          params: { projectId: tenant.projectId, issueId: issue.id },
          payload: { status: "resolved" },
        })
        const deleted = yield* client.sendJson("DELETE", cliReleasePath)
        assert.strictEqual(deleted.status, 204, deleted.text)
        const missing = yield* Effect.flip(
          client.api.releases.getRelease({
            params: { projectId: tenant.projectId, version: "2.6.0" },
          }),
        )
        assert.strictEqual(missing._tag, "NotFoundError")
      }),
  )
})
