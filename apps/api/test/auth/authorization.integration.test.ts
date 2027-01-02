import { assert } from "@effect/vitest"
import { OutcomeStore } from "@watchpost/inbox/db"
import { nowSeconds } from "@watchpost/testing/effect"
import { GET, PATCH, POST, expectStatus } from "@watchpost/testing/http"
import { TestDatabase, withTestPostgresLayer } from "@watchpost/testing/postgres"
import { Context, Effect, Layer, Option } from "effect"

import { apiClient, apiTestLayer, expectMatrixStatus, type MatrixCase } from "../api-server.ts"
import {
  createProject,
  createProjectWithoutTeams,
  createTeam,
  provisionOwner,
  registerMember,
  seedIssue,
} from "../tenant.ts"

const seedRbac = Effect.gen(function* () {
  yield* (yield* TestDatabase).truncate
  const outcomes = yield* OutcomeStore
  const owner = yield* provisionOwner({
    email: "owner-rbac@example.com",
    organization: "org-rbac",
    team: "team-a",
  })
  const teamB = yield* createTeam(owner.organizationId, "team-b")
  const projA = yield* createProject(owner.organizationId, "proj-a", [owner.teamId])
  const projB = yield* createProject(owner.organizationId, "proj-b", [teamB])
  const projNoTeam = yield* createProjectWithoutTeams(owner.organizationId, "proj-orphan")
  const issueA = yield* seedIssue(projA.projectId, 1)
  const issueB = yield* seedIssue(projB.projectId, 2)
  const nowSec = yield* nowSeconds
  yield* outcomes
    .record(projA.projectId, nowSec - 60, [
      { category: "error", outcome: "accepted", reason: Option.none(), quantity: 3 },
    ])
    .pipe(Effect.orDie)
  yield* outcomes
    .record(projB.projectId, nowSec - 60, [
      { category: "error", outcome: "accepted", reason: Option.none(), quantity: 7 },
    ])
    .pipe(Effect.orDie)

  const manager = yield* registerMember({
    email: "manager@example.com",
    organizationId: owner.organizationId,
    role: "manager",
    teamIds: [],
  })
  const adminInA = yield* registerMember({
    email: "admin-a@example.com",
    organizationId: owner.organizationId,
    role: "admin",
    teamIds: [owner.teamId],
  })
  const memberInA = yield* registerMember({
    email: "member-a@example.com",
    organizationId: owner.organizationId,
    role: "member",
    teamIds: [owner.teamId],
  })
  const billingInA = yield* registerMember({
    email: "billing-a@example.com",
    organizationId: owner.organizationId,
    role: "billing",
    teamIds: [owner.teamId],
  })

  return {
    owner,
    manager,
    adminInA,
    memberInA,
    billingInA,
    teamB,
    projA,
    projB,
    projNoTeam,
    issueA,
    issueB,
  }
})

type RbacSeed = Effect.Success<typeof seedRbac>

class RbacFixture extends Context.Service<RbacFixture, RbacSeed>()(
  "watchpost/api/test/RbacFixture",
) {}

const SAMPLE_RULE = {
  name: "角色校验规则",
  condition: { type: "new_issue" },
  throttleSeconds: 60,
  enabled: true,
  actions: [],
} as const

const MEMBER_MATRIX_CASES: readonly MatrixCase<RbacSeed>[] = [
  {
    expected: 200,
    method: "GET",
    path: (f) => `/api/${f.projA.projectId}/issues`,
    reason: "member 可读 issues",
  },
  {
    expected: 200,
    method: "GET",
    path: (f) => `/api/${f.projA.projectId}/keys`,
    reason: "member 可读 keys",
  },
  {
    expected: 200,
    method: "GET",
    path: (f) => `/api/${f.projA.projectId}/alert-rules`,
    reason: "member 可读告警规则",
  },
  {
    expected: 200,
    method: "PATCH",
    path: (f) => `/api/${f.projA.projectId}/issues/${f.issueA}`,
    body: () => ({ status: "resolved" }),
    reason: "member 可改 Issue 状态",
  },
  {
    expected: 403,
    method: "POST",
    path: (f) => `/api/${f.projA.projectId}/alert-rules`,
    body: () => SAMPLE_RULE,
    reason: "member 缺 alert:write",
  },
  {
    expected: 403,
    method: "PATCH",
    path: (f) => `/api/${f.projA.projectId}`,
    body: () => ({ slug: "proj-a-member" }),
    reason: "member 缺 project:write",
  },
  {
    expected: 403,
    method: "POST",
    path: (f) => `/api/${f.projA.projectId}/keys`,
    body: () => ({}),
    reason: "member 不可建 key",
  },
  {
    expected: 403,
    method: "POST",
    path: () => "/api/projects",
    body: (f) => ({
      organizationId: f.owner.organizationId,
      slug: "member-created",
      teamIds: [f.owner.teamId],
    }),
    reason: "member 无权建项目",
  },
  {
    expected: 403,
    method: "GET",
    path: (f) => `/api/${f.projB.projectId}/issues/${f.issueB}`,
    reason: "member 不可跨 team 读项目",
  },
]

withTestPostgresLayer(
  "API 角色授权",
  apiTestLayer,
  (suite) => {
    suite.layer(Layer.effect(RbacFixture, seedRbac))(
      "五类组织角色（owner/manager/admin/member/billing）与团队归属矩阵严格生效",
      (test) => {
        test.effect.each(["owner", "manager"] as const)(
          "%s 可见全组织全部项目并可访问跨 team 与无 team 项目",
          (role) =>
            Effect.gen(function* () {
              const fixture = yield* RbacFixture
              const cookie = role === "owner" ? fixture.owner.cookie : fixture.manager.cookie
              const actorApi = yield* apiClient({ cookie })
              const listed = yield* actorApi.projects.listProjects({
                query: { organizationId: fixture.owner.organizationId },
              })
              assert.strictEqual(listed.projects.length, 3, `${role} 应看到全组织全部项目`)
              yield* expectStatus(200, GET(`/api/${fixture.projB.projectId}/issues`, { cookie }))
              yield* expectStatus(200, GET(`/api/${fixture.projNoTeam}/issues`, { cookie }))
            }),
        )

        test.effect("admin 仅见所属 team 项目，可写同 team 资源且被跨 team 与无 team 拒绝", () =>
          Effect.gen(function* () {
            const { owner, adminInA, projA, projB, projNoTeam } = yield* RbacFixture

            const adminApi = yield* apiClient({ cookie: adminInA.cookie })
            const adminProjects = yield* adminApi.projects.listProjects({
              query: { organizationId: owner.organizationId },
            })
            assert.deepStrictEqual(
              adminProjects.projects.map((item) => item.projectId),
              [projA.projectId],
              "admin 仅能看到所属 team 的项目",
            )
            yield* expectStatus(
              200,
              POST(`/api/${projA.projectId}/alert-rules`, {
                cookie: adminInA.cookie,
                body: SAMPLE_RULE,
              }),
            )
            yield* expectStatus(
              200,
              PATCH(`/api/${projA.projectId}`, {
                cookie: adminInA.cookie,
                body: { slug: "proj-a-renamed" },
              }),
            )
            yield* expectStatus(
              200,
              PATCH(`/api/${projA.projectId}`, {
                cookie: adminInA.cookie,
                body: { slug: "proj-a" },
              }),
            )
            yield* expectStatus(
              403,
              GET(`/api/${projB.projectId}/issues`, { cookie: adminInA.cookie }),
            )
            yield* expectStatus(403, GET(`/api/${projNoTeam}/issues`, { cookie: adminInA.cookie }))
          }),
        )

        test.effect("admin 不得为非所属团队创建项目或把项目改绑到非所属团队", () =>
          Effect.gen(function* () {
            const { owner, adminInA, teamB, projA } = yield* RbacFixture
            yield* expectStatus(
              403,
              POST("/api/projects", {
                cookie: adminInA.cookie,
                body: {
                  organizationId: owner.organizationId,
                  slug: "cross-team-project",
                  teamIds: [teamB],
                },
              }),
            )
            yield* expectStatus(
              403,
              PATCH(`/api/${projA.projectId}/`, {
                cookie: adminInA.cookie,
                body: { teamIds: [owner.teamId, teamB] },
              }),
            )
          }),
        )

        test.effect("member 仅见所属 team 项目且组织用量过滤无权项目", () =>
          Effect.gen(function* () {
            const { owner, memberInA, projA, projB } = yield* RbacFixture

            const memberApi = yield* apiClient({ cookie: memberInA.cookie })
            const memberProjects = yield* memberApi.projects.listProjects({
              query: { organizationId: owner.organizationId },
            })
            assert.deepStrictEqual(
              memberProjects.projects.map((item) => item.projectId),
              [projA.projectId],
              "member 仅能看到所属 team 的项目",
            )
            const firstMemberProject = memberProjects.projects[0]
            assert.isDefined(firstMemberProject)
            assert.isTrue(firstMemberProject.canWrite)
            assert.isFalse(firstMemberProject.canAdmin)

            const memberOrgUsage = yield* memberApi.usage.getOrganizationUsage({
              params: { organizationId: owner.organizationId },
              query: { groupBy: ["project"], projectIds: [projA.projectId, projB.projectId] },
            })
            assert.deepStrictEqual(
              memberOrgUsage.groups.map((g) => ({ projectId: g.projectId, totals: g.totals })),
              [{ projectId: Option.some(projA.projectId), totals: 3 }],
              "组织用量必须过滤掉 member 无权查看的项目 B",
            )
          }),
        )

        test.effect.each(MEMBER_MATRIX_CASES)(
          "member 权限矩阵：$reason（$method -> $expected）",
          (check) =>
            Effect.flatMap(RbacFixture, (fixture) =>
              expectMatrixStatus(check, fixture, { cookie: fixture.memberInA.cookie }),
            ),
        )

        test.effect("billing 不可见任何项目、组织用量为零且访问同 team 项目返回 403", () =>
          Effect.gen(function* () {
            const { owner, billingInA, projA } = yield* RbacFixture

            const billingApi = yield* apiClient({ cookie: billingInA.cookie })
            const billingProjects = yield* billingApi.projects.listProjects({
              query: { organizationId: owner.organizationId },
            })
            assert.strictEqual(billingProjects.projects.length, 0, "billing 不可见任何项目")

            const billingUsage = yield* billingApi.usage.getOrganizationUsage({
              params: { organizationId: owner.organizationId },
              query: { groupBy: ["project"] },
            })
            assert.strictEqual(billingUsage.groups.length, 0, "billing 组织用量必须为空")
            yield* expectStatus(
              403,
              GET(`/api/${projA.projectId}/issues`, { cookie: billingInA.cookie }),
            )
          }),
        )
      },
    )
  },
  { truncateEach: false },
)
