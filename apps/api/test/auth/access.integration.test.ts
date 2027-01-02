import { assert } from "@effect/vitest"
import { AlertStore } from "@watchpost/alerts/db"
import { Db } from "@watchpost/postgres"
import { ProjectKeyStore } from "@watchpost/projects/db"
import { PATCH, expectStatus } from "@watchpost/testing/http"
import { TestDatabase, withTestPostgresLayer } from "@watchpost/testing/postgres"
import { sql } from "drizzle-orm"
import { Context, Effect, Layer, Option } from "effect"

import { apiClient, apiTestLayer, expectMatrixStatus, type MatrixCase } from "../api-server.ts"
import { createProject, createTeam, provisionOwner, registerMember, seedIssue } from "../tenant.ts"

const seedIsolation = Effect.gen(function* () {
  yield* (yield* TestDatabase).truncate
  const keys = yield* ProjectKeyStore
  const alerts = yield* AlertStore
  const orgA = yield* provisionOwner({
    email: "owner-a@example.com",
    organization: "org-iso-a",
    team: "team-a",
  })
  const orgB = yield* provisionOwner({
    email: "owner-b@example.com",
    organization: "org-iso-b",
    team: "team-b",
  })
  const teamA2 = yield* createTeam(orgA.organizationId, "team-a2")
  const projA1 = yield* createProject(orgA.organizationId, "a-one", [orgA.teamId])
  const projA2 = yield* createProject(orgA.organizationId, "a-two", [teamA2])
  const projB1 = yield* createProject(orgB.organizationId, "b-one", [orgB.teamId])
  const issueA1 = yield* seedIssue(projA1.projectId, 11)
  const issueA2 = yield* seedIssue(projA2.projectId, 10)
  const keyA2 = yield* keys
    .create({ projectId: projA2.projectId, name: Option.some("A2 key") })
    .pipe(Effect.orDie)
  const ruleA2 = yield* alerts
    .createRule({
      projectId: projA2.projectId,
      name: "A2 规则",
      environment: Option.none(),
      condition: { type: "new_issue" },
      throttleSeconds: 60,
      enabled: true,
      actions: [],
    })
    .pipe(Effect.orDie)
  const adminA1 = yield* registerMember({
    email: "admin-a1@example.com",
    organizationId: orgA.organizationId,
    role: "admin",
    teamIds: [orgA.teamId],
  })

  return { orgA, orgB, adminA1, projA1, projA2, projB1, issueA1, issueA2, keyA2, ruleA2 }
})

type IsolationSeed = Effect.Success<typeof seedIsolation>

class IsolationFixture extends Context.Service<IsolationFixture, IsolationSeed>()(
  "watchpost/api/test/IsolationFixture",
) {}

const ISOLATION_MATRIX_CASES: readonly MatrixCase<IsolationSeed>[] = [
  {
    expected: 403,
    method: "GET",
    path: (f) => `/api/${f.projB1.projectId}/issues`,
    reason: "不可读他组织项目",
  },
  {
    expected: 403,
    method: "GET",
    path: (f) => `/api/projects?organizationId=${f.orgB.organizationId}`,
    reason: "不可列他组织项目",
  },
  {
    expected: 403,
    method: "GET",
    path: (f) => `/api/organizations/${f.orgB.organizationId}/usage`,
    reason: "不可查他组织用量",
  },
  {
    expected: 403,
    method: "GET",
    path: (f) => `/api/0/organizations/${f.orgB.organizationSlug}/chunk-upload/`,
    reason: "不可访问他组织上传配置",
  },
  {
    expected: 403,
    method: "POST",
    path: () => "/api/projects",
    body: (f) => ({
      organizationId: f.orgA.organizationId,
      slug: "smuggled",
      teamIds: [f.orgB.teamId],
    }),
    reason: "建项目禁传他组织 teamId",
  },
  {
    expected: 403,
    method: "PATCH",
    path: (f) => `/api/${f.projA1.projectId}`,
    body: (f) => ({ teamIds: [f.orgB.teamId] }),
    reason: "改项目禁传他组织 teamId",
  },
  {
    expected: 404,
    method: "GET",
    path: (f) => `/api/${f.projA1.projectId}/issues/${f.issueA2}`,
    reason: "跨项目读 issueId 必 404",
  },
  {
    expected: 404,
    method: "PATCH",
    path: (f) => `/api/${f.projA1.projectId}/issues/${f.issueA2}`,
    body: () => ({ status: "resolved" }),
    reason: "跨项目改 issueId 必 404",
  },
  {
    expected: 404,
    method: "DELETE",
    path: (f) => `/api/${f.projA1.projectId}/alert-rules/${f.ruleA2.id}`,
    reason: "跨项目删告警规则必 404",
  },
  {
    expected: 404,
    method: "PATCH",
    path: (f) => `/api/${f.projA1.projectId}/keys/${f.keyA2.publicKey}`,
    body: () => ({ enabled: false }),
    reason: "跨项目改 key 必 404",
  },
]

withTestPostgresLayer(
  "API 多租户隔离",
  apiTestLayer,
  (suite) => {
    suite.layer(Layer.effect(IsolationFixture, seedIsolation))(
      "跨组织与同组织跨项目资源 ID 严格隔离，不得越权读取或修改",
      (test) => {
        test.effect.each(ISOLATION_MATRIX_CASES)(
          "隔离矩阵：$reason（$method -> $expected）",
          (check) =>
            Effect.flatMap(IsolationFixture, (fixture) =>
              expectMatrixStatus(check, fixture, { cookie: fixture.orgA.cookie }),
            ),
        )

        test.effect("跨项目删除尝试不得影响项目 A2 规则", () =>
          Effect.gen(function* () {
            const alerts = yield* AlertStore
            const { projA2 } = yield* IsolationFixture
            assert.strictEqual(
              (yield* alerts.allRules(projA2.projectId).pipe(Effect.orDie)).length,
              1,
              "跨项目删除尝试不得影响项目 A2 规则",
            )
          }),
        )

        test.effect("不得把 Issue 指派给其他组织的成员", () =>
          Effect.gen(function* () {
            const { orgA, orgB, projA1, issueA1 } = yield* IsolationFixture
            yield* expectStatus(
              400,
              PATCH(`/api/${projA1.projectId}/issues/${issueA1}/assignee`, {
                cookie: orgA.cookie,
                body: { assigneeId: orgB.userId },
              }),
            )
          }),
        )

        test.effect("不得通过项目 A1 的路径泄漏项目 A2 的 issueReleases", () =>
          Effect.gen(function* () {
            const db = yield* Db
            const { orgA, adminA1, projA1, projA2, issueA2 } = yield* IsolationFixture
            yield* db
              .execute(
                sql`WITH rel AS (
                INSERT INTO releases (organization_id, version, created_at)
                VALUES (${orgA.organizationId}::uuid, 'hardening-cross@0.1.0', now())
                RETURNING id
              ), linked AS (
                INSERT INTO release_projects (release_id, project_id, first_seen, last_seen)
                SELECT id, ${projA2.projectId}, now(), now() FROM rel
              )
              INSERT INTO group_releases (hash_id, release_id, environment, first_seen, last_seen)
              SELECT h.id, rel.id, 'prod', now(), now() FROM rel, group_hashes h WHERE h.issue_id = ${issueA2}::uuid`,
              )
              .pipe(Effect.orDie)

            const adminA1Api = yield* apiClient({ cookie: adminA1.cookie })
            const crossProject = yield* adminA1Api.releases.listIssueReleases({
              params: { projectId: projA1.projectId, issueId: issueA2 },
            })
            assert.deepStrictEqual(
              crossProject.releases,
              [],
              "不得通过 project A1 的路径泄漏 project A2 的 issueReleases",
            )
          }),
        )
      },
    )
  },
  { truncateEach: false },
)
