import { createServer } from "node:http"

import { NodeHttpServer } from "@effect/platform-node"
import { assert, layer as vitestLayer, type Vitest } from "@effect/vitest"
import {
  alertStoreLayer as alertsPostgres,
  notificationOutboxLayer as alertOutbox,
} from "@watchpost/alerts/db"
import { AlertStore } from "@watchpost/alerts/service"
import { artifactStoreLayer as artifactsPostgres } from "@watchpost/artifacts/db"
import { EventIdSchema, type EventId } from "@watchpost/events/interfaces"
import { eventStoreLayer as eventStorePostgres } from "@watchpost/eventstore/db"
import { events as eventTable } from "@watchpost/eventstore/db/schema"
import { AUTH_SCOPE_VALUES, type OrgRole } from "@watchpost/identity"
import {
  identityLayer,
  membershipStoreLayer as membershipStore,
  organizationStoreLayer as organizationStore,
  provisionIdentity,
  provisionToken,
  tokenStoreLayer as tokenStore,
  userTokenStoreLayer as userTokenStore,
} from "@watchpost/identity/db"
import {
  authTokens,
  organizationMembers,
  teamMembers,
  teams,
  users,
} from "@watchpost/identity/db/schema"
import { passwordResetNotifier } from "@watchpost/identity/service"
import { outcomeStoreLayer as outcomesPostgres } from "@watchpost/inbox/db"
import { OutcomeStore } from "@watchpost/inbox/service"
import {
  actionLogLayer as actionsPostgres,
  issueStoreLayer as issueStorePostgres,
} from "@watchpost/issues/db"
import { IssueStore } from "@watchpost/issues/service"
import { Database, Db } from "@watchpost/postgres"
import {
  OrganizationIdSchema,
  ProjectIdSchema,
  ProjectSlugSchema,
  TeamIdSchema,
  type OrganizationId,
  type ProjectId,
  type TeamId,
} from "@watchpost/projects"
import {
  projectKeyStoreLayer as projectKeysStore,
  projectStoreLayer as projectsPostgres,
} from "@watchpost/projects/db"
import { projects as projectsTable } from "@watchpost/projects/db/schema"
import { ProjectKeyStore, ProjectStore } from "@watchpost/projects/service"
import { releaseStoreLayer as releasesPostgres } from "@watchpost/releases/db"
import {
  cleanDatabaseLayer,
  testPostgresLayer,
  type TestPostgresServices,
} from "@watchpost/testing/postgres"
import { and, eq, sql } from "drizzle-orm"
import {
  Context,
  DateTime,
  Effect,
  Exit,
  Layer,
  Option,
  Redacted,
  References,
  Schema,
} from "effect"
import { Digest, SecureRandom } from "effect/crypto"
import { HttpRouter, HttpServer } from "effect/http"
import type { NetAddress } from "effect/net"

import { apiRoutes } from "../src/api.ts"
import { artifactRoutes } from "../src/artifacts/routes.ts"
import { authorization } from "../src/auth/authorization.ts"
import { authRoutes } from "../src/auth/routes.ts"
import { authProviders, eventRetention } from "../src/config/handler.ts"
import { pageSize } from "../src/http/pagination.ts"
import { reporting } from "../src/http/reporting.ts"

const AUTH_SECRET = Redacted.make("watchpost-authz-integration-test-secret-0123456789")
const DEFAULT_PASSWORD = "watchpost-test-password-123"
const SAMPLE_SHA1 = "da39a3ee5e6b4b0d3255bfef95601890afd80709"

const tcpUrlOf = (address: NetAddress.SocketAddress): string => {
  if (address._tag === "InetAddressV4" || address._tag === "InetAddressV6") {
    return `http://127.0.0.1:${address.port}`
  }
  throw new Error(`预期 TCP 地址，实际收到：${address._tag}`)
}

const cookieFromHeaders = (headers: Headers): string => {
  const raw = headers.get("set-cookie") ?? ""
  return raw
    .split(/,(?=[^;]+?=)/u)
    .map((part) => part.split(";")[0] ?? "")
    .filter((pair) => pair.includes("="))
    .join("; ")
}

type HttpResult = {
  readonly status: number
  readonly headers: Headers
  readonly text: string
}

class AuthzTestEnv extends Context.Service<
  AuthzTestEnv,
  {
    readonly apiUrl: string
    readonly request: (path: string, init?: RequestInit) => Effect.Effect<HttpResult>
    readonly json: <S extends Schema.Top>(
      schema: S,
      path: string,
      init?: RequestInit,
    ) => Effect.Effect<
      { readonly status: number; readonly body: S["Type"] },
      never,
      S["DecodingServices"]
    >
  }
>()("watchpost/api/test/AuthzTestEnv") {}

const cryptoLayer = Layer.merge(Digest.layerWebCrypto, SecureRandom.layerWebCrypto)

const sharedStoresLayer = Layer.provideMerge(
  Layer.mergeAll(
    eventStorePostgres,
    issueStorePostgres(eventTable),
    actionsPostgres,
    releasesPostgres,
    alertsPostgres,
    alertOutbox,
    outcomesPostgres,
    artifactsPostgres({ retentionDays: 30 }),
    projectsPostgres,
    projectKeysStore({ ingestUrl: "http://127.0.0.1:1" }),
    tokenStore,
    userTokenStore,
    membershipStore,
    organizationStore,
    passwordResetNotifier(() => Effect.void),
  ),
  cryptoLayer,
)

const makeApiServer = Effect.gen(function* () {
  const baseContext = yield* Effect.context<
    TestPostgresServices | Layer.Success<typeof sharedStoresLayer>
  >()
  const apiServer = yield* NodeHttpServer.make(() => createServer(), {
    host: "127.0.0.1",
    port: 0,
    gracefulShutdownTimeout: "1 second",
  })
  const apiUrl = tcpUrlOf(apiServer.address)

  const authLayer = identityLayer({
    secret: AUTH_SECRET,
    baseUrl: apiUrl,
    consoleUrl: apiUrl,
    trustedOrigins: [apiUrl],
  })

  const serverLayer = HttpRouter.serve(Layer.mergeAll(apiRoutes, authRoutes, artifactRoutes), {
    disableListenLog: true,
    disableLogger: true,
  }).pipe(
    Layer.provide(reporting),
    Layer.provide(pageSize(25)),
    Layer.provide(authProviders([])),
    Layer.provide(eventRetention(30)),
    Layer.provide(authorization),
    Layer.provide(authLayer),
    Layer.provide(Layer.succeed(HttpServer.HttpServer, apiServer)),
    Layer.provide(NodeHttpServer.layerHttpServices),
    Layer.provide(Layer.succeedContext(baseContext)),
  )

  yield* Layer.build(serverLayer)

  const request = Effect.fnUntraced(function* (path: string, init?: RequestInit) {
    return yield* Effect.promise(async () => {
      const response = await fetch(`${apiUrl}${path}`, init)
      const text = await response.text()
      return { status: response.status, headers: response.headers, text } satisfies HttpResult
    })
  })

  const json = <S extends Schema.Top>(schema: S, path: string, init?: RequestInit) =>
    Effect.gen(function* () {
      const result = yield* request(path, init)
      const decoded = yield* Schema.decodeEffect(Schema.fromJsonString(schema))(result.text).pipe(
        Effect.orDie,
      )
      return { status: result.status, body: decoded }
    })

  return AuthzTestEnv.of({ apiUrl, request, json })
})

const suiteLayer = Layer.provideMerge(
  Layer.provideMerge(
    Layer.merge(
      Layer.effect(AuthzTestEnv, makeApiServer),
      Layer.succeed(References.MinimumLogLevel, "Error"),
    ),
    sharedStoresLayer,
  ),
  testPostgresLayer,
)

const decodeOrgId = (value: string): OrganizationId =>
  Option.getOrThrow(Schema.decodeOption(OrganizationIdSchema)(value))

const decodeTeamId = (value: string): TeamId =>
  Option.getOrThrow(Schema.decodeOption(TeamIdSchema)(value))

const decodeProjectId = (value: string): ProjectId =>
  Option.getOrThrow(Schema.decodeOption(ProjectIdSchema)(value))

const decodeSlug = (value: string) =>
  Option.getOrThrow(Schema.decodeOption(ProjectSlugSchema)(value))

const eventId = (index: number): EventId =>
  Option.getOrThrow(Schema.decodeOption(EventIdSchema)(index.toString(16).padStart(32, "0")))

const encodeJson = <S extends Schema.Top>(schema: S) =>
  Schema.encodeEffect(Schema.fromJsonString(schema))

const encodeSignInBody = encodeJson(
  Schema.Struct({ email: Schema.String, password: Schema.String }),
)

const encodeSignUpBody = encodeJson(
  Schema.Struct({ email: Schema.String, password: Schema.String, name: Schema.String }),
)

const encodeAlertRuleBody = encodeJson(
  Schema.Struct({
    name: Schema.String,
    condition: Schema.Struct({ type: Schema.Literal("new_issue") }),
    throttleSeconds: Schema.Int,
    enabled: Schema.Boolean,
    actions: Schema.Array(Schema.Struct({ type: Schema.Literal("webhook"), url: Schema.String })),
  }),
)

const encodeIssueStatusBody = encodeJson(
  Schema.Struct({ status: Schema.Literals(["resolved", "unresolved"]) }),
)

const encodeProjectCreateBody = encodeJson(
  Schema.Struct({
    organizationId: OrganizationIdSchema,
    slug: ProjectSlugSchema,
    teamIds: Schema.Array(TeamIdSchema),
  }),
)

const encodeProjectUpdateBody = encodeJson(
  Schema.Struct({
    slug: Schema.optionalKey(ProjectSlugSchema),
    teamIds: Schema.optionalKey(Schema.Array(TeamIdSchema)),
  }),
)

const encodeCreateTokenBody = encodeJson(
  Schema.Struct({
    name: Schema.optionalKey(Schema.String),
    scopes: Schema.Array(Schema.String),
    projectIds: Schema.optionalKey(Schema.Array(Schema.String)),
  }),
)

const encodeAssembleBody = encodeJson(
  Schema.Struct({
    checksum: Schema.String,
    chunks: Schema.Array(Schema.String),
    projects: Schema.Array(Schema.String),
  }),
)

const ProjectsResponseSchema = Schema.Struct({
  projects: Schema.Array(
    Schema.Struct({
      projectId: ProjectIdSchema,
      slug: ProjectSlugSchema,
      canWrite: Schema.Boolean,
      canAdmin: Schema.Boolean,
    }),
  ),
})

const UsageSeriesResponseSchema = Schema.Struct({
  groups: Schema.Array(
    Schema.Struct({
      projectId: Schema.NullOr(ProjectIdSchema),
      totals: Schema.Int,
    }),
  ),
})

const IssuedTokenResponseSchema = Schema.Struct({
  tokenId: Schema.String,
  token: Schema.String,
})

const RevokeResponseSchema = Schema.Struct({
  deleted: Schema.Boolean,
})

const AlertRuleResponseSchema = Schema.Struct({
  id: Schema.String,
})

const AssembleResponseSchema = Schema.Struct({
  state: Schema.String,
  missingChunks: Schema.Array(Schema.String),
})

const signInCookie = Effect.fnUntraced(function* (email: string, password: string) {
  const env = yield* AuthzTestEnv
  const body = yield* encodeSignInBody({ email, password }).pipe(Effect.orDie)
  const response = yield* env.request("/api/auth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json", origin: env.apiUrl },
    body,
  })
  assert.strictEqual(response.status, 200, `登录失败：${email} (${response.text})`)
  const cookie = cookieFromHeaders(response.headers)
  assert.isAbove(cookie.length, 0, "登录响应必须携带会话 cookie")
  return cookie
})

const provisionOrgOwner = Effect.fnUntraced(function* (input: {
  readonly email: string
  readonly organizationSlug: string
  readonly teamSlug: string
}) {
  const env = yield* AuthzTestEnv
  const db = yield* Db
  const seeded = yield* provisionIdentity({
    email: input.email,
    organization: decodeSlug(input.organizationSlug),
    team: decodeSlug(input.teamSlug),
    password: Option.some(DEFAULT_PASSWORD),
    secret: AUTH_SECRET,
    baseUrl: env.apiUrl,
    trustedOrigins: [env.apiUrl],
  }).pipe(Effect.orDie)
  const [userRow] = yield* db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, input.email))
    .pipe(Effect.orDie)
  assert.isDefined(userRow)
  const cookie = yield* signInCookie(input.email, DEFAULT_PASSWORD)
  return {
    userId: userRow.id,
    email: input.email,
    organizationId: decodeOrgId(seeded.organizationId),
    organizationSlug: decodeSlug(input.organizationSlug),
    teamId: decodeTeamId(seeded.teamId),
    cookie,
  }
})

const createAdditionalTeam = Effect.fnUntraced(function* (
  organizationId: OrganizationId,
  name: string,
) {
  const db = yield* Db
  const now = DateTime.toDate(yield* DateTime.now)
  const [row] = yield* db
    .insert(teams)
    .values({
      name,
      memberCount: 0,
      organizationId,
      createdAt: now,
      updatedAt: now,
    })
    .returning({ id: teams.id })
    .pipe(Effect.orDie)
  assert.isDefined(row)
  return decodeTeamId(row.id)
})

const registerMember = Effect.fnUntraced(function* (input: {
  readonly email: string
  readonly organizationId: OrganizationId
  readonly role: OrgRole
  readonly teamIds: readonly TeamId[]
}) {
  const env = yield* AuthzTestEnv
  const db = yield* Db
  const body = yield* encodeSignUpBody({
    email: input.email,
    password: DEFAULT_PASSWORD,
    name: input.email,
  }).pipe(Effect.orDie)
  const signUp = yield* env.request("/api/auth/sign-up/email", {
    method: "POST",
    headers: { "content-type": "application/json", origin: env.apiUrl },
    body,
  })
  assert.strictEqual(signUp.status, 200, `注册失败：${input.email} (${signUp.text})`)
  const cookie = cookieFromHeaders(signUp.headers)
  const [userRow] = yield* db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, input.email))
    .pipe(Effect.orDie)
  assert.isDefined(userRow)

  const now = DateTime.toDate(yield* DateTime.now)
  yield* db
    .insert(organizationMembers)
    .values({
      organizationId: input.organizationId,
      userId: userRow.id,
      role: input.role,
      createdAt: now,
    })
    .pipe(Effect.orDie)

  for (const teamId of input.teamIds) {
    yield* db
      .insert(teamMembers)
      .values({
        teamId,
        userId: userRow.id,
        createdAt: now,
      })
      .pipe(Effect.orDie)
  }

  return {
    userId: userRow.id,
    email: input.email,
    cookie,
  }
})

const createProjectWithoutTeams = Effect.fnUntraced(function* (
  organizationId: OrganizationId,
  slug: string,
) {
  const db = yield* Db
  const [row] = yield* db
    .insert(projectsTable)
    .values({
      id: "99999",
      organizationId,
      slug,
    })
    .returning({ id: projectsTable.id })
    .pipe(Effect.orDie)
  assert.isDefined(row)
  return decodeProjectId(row.id)
})

const seedIssue = Effect.fnUntraced(function* (projectId: ProjectId, index: number) {
  const issues = yield* IssueStore
  const database = yield* Database
  const nowSec = DateTime.toEpochMillis(yield* DateTime.now) / 1000
  const recorded = yield* database
    .transaction(
      issues.record({
        projectId,
        type: "error",
        hash: `authz-hash-${index}`,
        strategy: "message",
        eventId: eventId(index),
        title: `AuthzTestError #${index}`,
        location: Option.none(),
        level: Option.some("error"),
        timestamp: nowSec,
        release: Option.none(),
      }),
    )
    .pipe(Effect.orDie)
  return recorded.issueId
})

const withAuthzSuite = (
  name: string,
  body: (it: Vitest.MethodsNonLive<Layer.Success<typeof suiteLayer>>) => void,
) => {
  vitestLayer(suiteLayer, { excludeTestServices: true })(name, (outerIt) => {
    outerIt.layer(cleanDatabaseLayer, { buildPerTest: true })(body)
  })
}

withAuthzSuite("API 授权与多租户隔离矩阵", (test) => {
  test.effect("未认证请求与无效、禁用、过期、已吊销 Bearer token 一律返回 401", () =>
    Effect.gen(function* () {
      const env = yield* AuthzTestEnv
      const db = yield* Db
      const projects = yield* ProjectStore

      const owner = yield* provisionOrgOwner({
        email: "owner-401@example.com",
        organizationSlug: "org-auth-401",
        teamSlug: "core",
      })
      const project = yield* projects
        .create({
          organizationId: owner.organizationId,
          slug: decodeSlug("web"),
          platform: Option.none(),
          teamIds: [owner.teamId],
        })
        .pipe(Effect.orDie)

      const anonymousPaths = [
        `/api/${project.projectId}/issues`,
        `/api/${project.projectId}/alert-rules`,
        `/api/${project.projectId}/keys`,
        `/api/${project.projectId}/usage`,
        `/api/projects?organizationId=${owner.organizationId}`,
        `/api/organizations/${owner.organizationId}/usage`,
        "/api/tokens",
        `/api/0/organizations/${owner.organizationSlug}/chunk-upload/`,
      ]
      for (const path of anonymousPaths) {
        const res = yield* env.request(path)
        assert.strictEqual(res.status, 401, `匿名访问 ${path} 必须返回 401`)
      }

      const unknownRes = yield* env.request(`/api/${project.projectId}/issues`, {
        headers: { authorization: "Bearer nonexistent-token-value" },
      })
      assert.strictEqual(unknownRes.status, 401, "不存在的 token 必须返回 401")

      const disabledToken = yield* provisionToken({
        name: "禁用令牌",
        email: Option.some(owner.email),
        organization: Option.none(),
        scopes: ["event:read"],
        projectIds: [project.projectId],
        expiresInDays: Option.none(),
      }).pipe(Effect.orDie)
      yield* db
        .update(authTokens)
        .set({ enabled: false })
        .where(eq(authTokens.id, disabledToken.tokenId))
        .pipe(Effect.orDie)
      const disabledRes = yield* env.request(`/api/${project.projectId}/issues`, {
        headers: { authorization: `Bearer ${disabledToken.token}` },
      })
      assert.strictEqual(disabledRes.status, 401, "已禁用 token 必须返回 401")

      const expiredToken = yield* provisionToken({
        name: "过期令牌",
        email: Option.some(owner.email),
        organization: Option.none(),
        scopes: ["event:read"],
        projectIds: [project.projectId],
        expiresInDays: Option.some(1),
      }).pipe(Effect.orDie)
      yield* db
        .update(authTokens)
        .set({ expiresAt: sql`now() - interval '1 minute'` })
        .where(eq(authTokens.id, expiredToken.tokenId))
        .pipe(Effect.orDie)
      const expiredRes = yield* env.request(`/api/${project.projectId}/issues`, {
        headers: { authorization: `Bearer ${expiredToken.token}` },
      })
      assert.strictEqual(expiredRes.status, 401, "已过期 token 必须返回 401")

      const revokedToken = yield* provisionToken({
        name: "吊销令牌",
        email: Option.some(owner.email),
        organization: Option.none(),
        scopes: ["event:read"],
        projectIds: [project.projectId],
        expiresInDays: Option.none(),
      }).pipe(Effect.orDie)
      const revokeRes = yield* env.json(
        RevokeResponseSchema,
        `/api/tokens/${revokedToken.tokenId}`,
        { method: "DELETE", headers: { cookie: owner.cookie } },
      )
      assert.strictEqual(revokeRes.status, 200)
      assert.isTrue(revokeRes.body.deleted)

      const afterRevoke = yield* env.request(`/api/${project.projectId}/issues`, {
        headers: { authorization: `Bearer ${revokedToken.token}` },
      })
      assert.strictEqual(afterRevoke.status, 401, "已吊销 token 必须立即返回 401")
    }),
  )

  test.effect("五类组织角色（owner/manager/admin/member/billing）与团队归属矩阵严格生效", () =>
    Effect.gen(function* () {
      const env = yield* AuthzTestEnv
      const projects = yield* ProjectStore
      const outcomes = yield* OutcomeStore

      const owner = yield* provisionOrgOwner({
        email: "owner-rbac@example.com",
        organizationSlug: "org-rbac",
        teamSlug: "team-a",
      })
      const teamB = yield* createAdditionalTeam(owner.organizationId, "team-b")

      const projA = yield* projects
        .create({
          organizationId: owner.organizationId,
          slug: decodeSlug("proj-a"),
          platform: Option.none(),
          teamIds: [owner.teamId],
        })
        .pipe(Effect.orDie)
      const projB = yield* projects
        .create({
          organizationId: owner.organizationId,
          slug: decodeSlug("proj-b"),
          platform: Option.none(),
          teamIds: [teamB],
        })
        .pipe(Effect.orDie)
      const projNoTeam = yield* createProjectWithoutTeams(owner.organizationId, "proj-orphan")

      const issueA = yield* seedIssue(projA.projectId, 1)
      const issueB = yield* seedIssue(projB.projectId, 2)
      const nowSec = DateTime.toEpochMillis(yield* DateTime.now) / 1000
      yield* outcomes
        .record(projA.projectId, nowSec - 60, [
          {
            eventId: Option.some(eventId(101)),
            category: "error",
            outcome: "accepted",
            reason: Option.none(),
            quantity: 3,
          },
        ])
        .pipe(Effect.orDie)
      yield* outcomes
        .record(projB.projectId, nowSec - 60, [
          {
            eventId: Option.some(eventId(102)),
            category: "error",
            outcome: "accepted",
            reason: Option.none(),
            quantity: 7,
          },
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

      const ruleBody = yield* encodeAlertRuleBody({
        name: "角色校验规则",
        condition: { type: "new_issue" },
        throttleSeconds: 60,
        enabled: true,
        actions: [],
      }).pipe(Effect.orDie)
      const resolveBody = yield* encodeIssueStatusBody({ status: "resolved" }).pipe(Effect.orDie)
      const reopenBody = yield* encodeIssueStatusBody({ status: "unresolved" }).pipe(Effect.orDie)
      const updateProjBody = yield* encodeProjectUpdateBody({
        slug: decodeSlug("proj-a-renamed"),
      }).pipe(Effect.orDie)
      const restoreProjBody = yield* encodeProjectUpdateBody({
        slug: decodeSlug("proj-a"),
      }).pipe(Effect.orDie)

      const managerProjects = yield* env.json(
        ProjectsResponseSchema,
        `/api/projects?organizationId=${owner.organizationId}`,
        { headers: { cookie: manager.cookie } },
      )
      assert.strictEqual(managerProjects.status, 200)
      assert.strictEqual(
        managerProjects.body.projects.length,
        3,
        "manager 虽不在任何 team 仍应看到全组织全部项目",
      )
      assert.strictEqual(
        (yield* env.request(`/api/${projB.projectId}/issues`, {
          headers: { cookie: manager.cookie },
        })).status,
        200,
      )
      assert.strictEqual(
        (yield* env.request(`/api/${projNoTeam}/issues`, {
          headers: { cookie: manager.cookie },
        })).status,
        200,
        "manager 可访问无 team 项目",
      )

      const adminProjects = yield* env.json(
        ProjectsResponseSchema,
        `/api/projects?organizationId=${owner.organizationId}`,
        { headers: { cookie: adminInA.cookie } },
      )
      assert.deepStrictEqual(
        adminProjects.body.projects.map((item) => item.projectId),
        [projA.projectId],
        "admin 仅能看到所属 team 的项目",
      )
      assert.strictEqual(
        (yield* env.request(`/api/${projA.projectId}/alert-rules`, {
          method: "POST",
          headers: { "content-type": "application/json", cookie: adminInA.cookie },
          body: ruleBody,
        })).status,
        200,
        "同 team admin 应可写告警规则",
      )
      assert.strictEqual(
        (yield* env.request(`/api/${projA.projectId}`, {
          method: "PATCH",
          headers: { "content-type": "application/json", cookie: adminInA.cookie },
          body: updateProjBody,
        })).status,
        200,
        "同 team admin 应可修改项目",
      )
      yield* env.request(`/api/${projA.projectId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json", cookie: adminInA.cookie },
        body: restoreProjBody,
      })
      assert.strictEqual(
        (yield* env.request(`/api/${projB.projectId}/issues`, {
          headers: { cookie: adminInA.cookie },
        })).status,
        403,
        "admin 不可访问非所属 team 的项目",
      )
      assert.strictEqual(
        (yield* env.request(`/api/${projNoTeam}/issues`, {
          headers: { cookie: adminInA.cookie },
        })).status,
        403,
        "admin 访问无 team 项目必须返回 403",
      )

      const memberProjects = yield* env.json(
        ProjectsResponseSchema,
        `/api/projects?organizationId=${owner.organizationId}`,
        { headers: { cookie: memberInA.cookie } },
      )
      assert.deepStrictEqual(
        memberProjects.body.projects.map((item) => item.projectId),
        [projA.projectId],
        "member 仅能看到所属 team 的项目",
      )
      const firstMemberProject = memberProjects.body.projects[0]
      assert.isDefined(firstMemberProject)
      assert.isTrue(firstMemberProject.canWrite)
      assert.isFalse(firstMemberProject.canAdmin)

      const memberOrgUsage = yield* env.json(
        UsageSeriesResponseSchema,
        `/api/organizations/${owner.organizationId}/usage?groupBy=project&projectIds=${projA.projectId}&projectIds=${projB.projectId}`,
        { headers: { cookie: memberInA.cookie } },
      )
      assert.strictEqual(memberOrgUsage.status, 200)
      assert.deepStrictEqual(
        memberOrgUsage.body.groups.map((g) => ({ projectId: g.projectId, totals: g.totals })),
        [{ projectId: projA.projectId, totals: 3 }],
        "组织用量必须过滤掉 member 无权查看的项目 B",
      )

      assert.strictEqual(
        (yield* env.request(`/api/${projA.projectId}/issues`, {
          headers: { cookie: memberInA.cookie },
        })).status,
        200,
      )
      assert.strictEqual(
        (yield* env.request(`/api/${projA.projectId}/keys`, {
          headers: { cookie: memberInA.cookie },
        })).status,
        200,
        "member 具有 project:read，应可读 keys",
      )
      assert.strictEqual(
        (yield* env.request(`/api/${projA.projectId}/alert-rules`, {
          headers: { cookie: memberInA.cookie },
        })).status,
        200,
        "member 具有 alert:read，应可读告警规则",
      )
      assert.strictEqual(
        (yield* env.request(`/api/${projA.projectId}/issues/${issueA}`, {
          method: "PATCH",
          headers: { "content-type": "application/json", cookie: memberInA.cookie },
          body: resolveBody,
        })).status,
        200,
        "member 具有 event:write，应可修改 Issue 状态",
      )
      yield* env.request(`/api/${projA.projectId}/issues/${issueA}`, {
        method: "PATCH",
        headers: { "content-type": "application/json", cookie: memberInA.cookie },
        body: reopenBody,
      })
      assert.strictEqual(
        (yield* env.request(`/api/${projA.projectId}/alert-rules`, {
          method: "POST",
          headers: { "content-type": "application/json", cookie: memberInA.cookie },
          body: ruleBody,
        })).status,
        403,
        "member 缺少 alert:write，创建告警规则必须返回 403",
      )
      assert.strictEqual(
        (yield* env.request(`/api/${projA.projectId}`, {
          method: "PATCH",
          headers: { "content-type": "application/json", cookie: memberInA.cookie },
          body: updateProjBody,
        })).status,
        403,
        "member 缺少 project:write，修改项目必须返回 403",
      )
      assert.strictEqual(
        (yield* env.request(`/api/${projA.projectId}/keys`, {
          method: "POST",
          headers: { "content-type": "application/json", cookie: memberInA.cookie },
          body: "{}",
        })).status,
        403,
        "member 缺少 project:write，创建 key 必须返回 403",
      )
      const createProjBody = yield* encodeProjectCreateBody({
        organizationId: owner.organizationId,
        slug: decodeSlug("member-created"),
        teamIds: [owner.teamId],
      }).pipe(Effect.orDie)
      assert.strictEqual(
        (yield* env.request("/api/projects", {
          method: "POST",
          headers: { "content-type": "application/json", cookie: memberInA.cookie },
          body: createProjBody,
        })).status,
        403,
        "member 无权创建项目",
      )
      assert.strictEqual(
        (yield* env.request(`/api/${projB.projectId}/issues/${issueB}`, {
          headers: { cookie: memberInA.cookie },
        })).status,
        403,
        "member 不可访问其他 team 的项目",
      )

      const billingProjects = yield* env.json(
        ProjectsResponseSchema,
        `/api/projects?organizationId=${owner.organizationId}`,
        { headers: { cookie: billingInA.cookie } },
      )
      assert.strictEqual(billingProjects.status, 200)
      assert.strictEqual(billingProjects.body.projects.length, 0, "billing 不可见任何项目")

      const billingUsage = yield* env.json(
        UsageSeriesResponseSchema,
        `/api/organizations/${owner.organizationId}/usage?groupBy=project`,
        { headers: { cookie: billingInA.cookie } },
      )
      assert.strictEqual(billingUsage.status, 200)
      assert.strictEqual(billingUsage.body.groups.length, 0, "billing 组织用量必须为空")

      assert.strictEqual(
        (yield* env.request(`/api/${projA.projectId}/issues`, {
          headers: { cookie: billingInA.cookie },
        })).status,
        403,
        "billing 即使在 team 内访问项目接口也必须返回 403",
      )
    }),
  )

  test.effect("跨组织与同组织跨项目资源 ID 严格隔离，不得越权读取或修改", () =>
    Effect.gen(function* () {
      const env = yield* AuthzTestEnv
      const projects = yield* ProjectStore
      const keys = yield* ProjectKeyStore
      const alerts = yield* AlertStore

      const orgA = yield* provisionOrgOwner({
        email: "owner-a@example.com",
        organizationSlug: "org-iso-a",
        teamSlug: "team-a",
      })
      const orgB = yield* provisionOrgOwner({
        email: "owner-b@example.com",
        organizationSlug: "org-iso-b",
        teamSlug: "team-b",
      })

      const projA1 = yield* projects
        .create({
          organizationId: orgA.organizationId,
          slug: decodeSlug("a-one"),
          platform: Option.none(),
          teamIds: [orgA.teamId],
        })
        .pipe(Effect.orDie)
      const projA2 = yield* projects
        .create({
          organizationId: orgA.organizationId,
          slug: decodeSlug("a-two"),
          platform: Option.none(),
          teamIds: [orgA.teamId],
        })
        .pipe(Effect.orDie)
      const projB1 = yield* projects
        .create({
          organizationId: orgB.organizationId,
          slug: decodeSlug("b-one"),
          platform: Option.none(),
          teamIds: [orgB.teamId],
        })
        .pipe(Effect.orDie)

      const issueA2 = yield* seedIssue(projA2.projectId, 10)
      const keyA2 = yield* keys
        .create({ projectId: projA2.projectId, name: Option.some("A2 key") })
        .pipe(Effect.orDie)
      const ruleA2 = yield* alerts
        .createRule({
          projectId: projA2.projectId,
          name: "A2 规则",
          condition: { type: "new_issue" },
          throttleSeconds: 60,
          enabled: true,
          actions: [],
        })
        .pipe(Effect.orDie)

      assert.strictEqual(
        (yield* env.request(`/api/${projB1.projectId}/issues`, {
          headers: { cookie: orgA.cookie },
        })).status,
        403,
        "组织 A owner 不可读取组织 B 项目",
      )
      assert.strictEqual(
        (yield* env.request(`/api/projects?organizationId=${orgB.organizationId}`, {
          headers: { cookie: orgA.cookie },
        })).status,
        403,
        "组织 A owner 不可列出组织 B 项目",
      )
      assert.strictEqual(
        (yield* env.request(`/api/organizations/${orgB.organizationId}/usage`, {
          headers: { cookie: orgA.cookie },
        })).status,
        403,
        "组织 A owner 不可查询组织 B 用量",
      )
      assert.strictEqual(
        (yield* env.request(`/api/0/organizations/${orgB.organizationSlug}/chunk-upload/`, {
          headers: { cookie: orgA.cookie },
        })).status,
        403,
        "组织 A owner 不可访问组织 B 产物上传配置",
      )

      const crossTeamCreate = yield* encodeProjectCreateBody({
        organizationId: orgA.organizationId,
        slug: decodeSlug("smuggled"),
        teamIds: [orgB.teamId],
      }).pipe(Effect.orDie)
      assert.strictEqual(
        (yield* env.request("/api/projects", {
          method: "POST",
          headers: { "content-type": "application/json", cookie: orgA.cookie },
          body: crossTeamCreate,
        })).status,
        403,
        "创建项目时传入他组织 teamId 必须被拒绝",
      )

      const crossTeamUpdate = yield* encodeProjectUpdateBody({
        teamIds: [orgB.teamId],
      }).pipe(Effect.orDie)
      assert.strictEqual(
        (yield* env.request(`/api/${projA1.projectId}`, {
          method: "PATCH",
          headers: { "content-type": "application/json", cookie: orgA.cookie },
          body: crossTeamUpdate,
        })).status,
        403,
        "更新项目时传入他组织 teamId 必须被拒绝",
      )

      assert.strictEqual(
        (yield* env.request(`/api/${projA1.projectId}/issues/${issueA2}`, {
          headers: { cookie: orgA.cookie },
        })).status,
        404,
        "经项目 A1 路径查询项目 A2 的 issueId 必须返回 404",
      )
      const resolveBody = yield* encodeIssueStatusBody({ status: "resolved" }).pipe(Effect.orDie)
      assert.strictEqual(
        (yield* env.request(`/api/${projA1.projectId}/issues/${issueA2}`, {
          method: "PATCH",
          headers: { "content-type": "application/json", cookie: orgA.cookie },
          body: resolveBody,
        })).status,
        404,
        "经项目 A1 路径修改项目 A2 的 issueId 必须返回 404",
      )
      assert.strictEqual(
        (yield* env.request(`/api/${projA1.projectId}/alert-rules/${ruleA2.id}`, {
          method: "DELETE",
          headers: { cookie: orgA.cookie },
        })).status,
        404,
        "经项目 A1 路径删除项目 A2 的告警规则必须返回 404",
      )
      assert.strictEqual(
        (yield* env.request(`/api/${projA1.projectId}/keys/${keyA2.publicKey}`, {
          method: "PATCH",
          headers: { "content-type": "application/json", cookie: orgA.cookie },
          body: '{"enabled":false}',
        })).status,
        404,
        "经项目 A1 路径修改项目 A2 的 key 必须返回 404",
      )
      assert.strictEqual(
        (yield* alerts.allRules(projA2.projectId).pipe(Effect.orDie)).length,
        1,
        "跨项目删除尝试不得影响项目 A2 规则",
      )
    }),
  )

  test.effect(
    "组织只读 token、个人 token 的 scope/项目白名单/全项目 assemble 与角色降权即时生效",
    () =>
      Effect.gen(function* () {
        const env = yield* AuthzTestEnv
        const db = yield* Db
        const projects = yield* ProjectStore

        const orgA = yield* provisionOrgOwner({
          email: "owner-tok@example.com",
          organizationSlug: "org-tok-a",
          teamSlug: "team-a1",
        })
        const teamA2 = yield* createAdditionalTeam(orgA.organizationId, "team-a2")
        const orgB = yield* provisionOrgOwner({
          email: "owner-tok-b@example.com",
          organizationSlug: "org-tok-b",
          teamSlug: "team-b1",
        })

        const projA1 = yield* projects
          .create({
            organizationId: orgA.organizationId,
            slug: decodeSlug("app-1"),
            platform: Option.none(),
            teamIds: [orgA.teamId],
          })
          .pipe(Effect.orDie)
        const projA2 = yield* projects
          .create({
            organizationId: orgA.organizationId,
            slug: decodeSlug("app-2"),
            platform: Option.none(),
            teamIds: [teamA2],
          })
          .pipe(Effect.orDie)
        const projB1 = yield* projects
          .create({
            organizationId: orgB.organizationId,
            slug: decodeSlug("app-b"),
            platform: Option.none(),
            teamIds: [orgB.teamId],
          })
          .pipe(Effect.orDie)

        const issueA1 = yield* seedIssue(projA1.projectId, 20)

        const writableOrgExit = yield* Effect.exit(
          provisionToken({
            name: "非法可写组织令牌",
            email: Option.none(),
            organization: Option.some(orgA.organizationSlug),
            scopes: ["event:write"],
            projectIds: [],
            expiresInDays: Option.none(),
          }),
        )
        assert.isTrue(Exit.isFailure(writableOrgExit), "组织 token 严禁申请写 scope")

        const orgReadOnly = yield* provisionToken({
          name: "限项目只读组织令牌",
          email: Option.none(),
          organization: Option.some(orgA.organizationSlug),
          scopes: ["event:read", "project:read", "alert:read"],
          projectIds: [projA1.projectId],
          expiresInDays: Option.none(),
        }).pipe(Effect.orDie)

        assert.strictEqual(
          (yield* env.request(`/api/${projA1.projectId}/issues`, {
            headers: { authorization: `Bearer ${orgReadOnly.token}` },
          })).status,
          200,
        )
        assert.strictEqual(
          (yield* env.request(`/api/${projA2.projectId}/issues`, {
            headers: { authorization: `Bearer ${orgReadOnly.token}` },
          })).status,
          403,
          "限定项目白名单的组织 token 不可访问同组织其他项目",
        )
        assert.strictEqual(
          (yield* env.request(`/api/${projB1.projectId}/issues`, {
            headers: { authorization: `Bearer ${orgReadOnly.token}` },
          })).status,
          403,
          "组织 token 不可跨组织访问",
        )
        const resolveBody = yield* encodeIssueStatusBody({ status: "resolved" }).pipe(Effect.orDie)
        assert.strictEqual(
          (yield* env.request(`/api/${projA1.projectId}/issues/${issueA1}`, {
            method: "PATCH",
            headers: {
              "content-type": "application/json",
              authorization: `Bearer ${orgReadOnly.token}`,
            },
            body: resolveBody,
          })).status,
          403,
          "只读组织 token 不得写 Issue",
        )

        const assembleA1 = yield* encodeAssembleBody({
          checksum: SAMPLE_SHA1,
          chunks: [SAMPLE_SHA1],
          projects: [projA1.slug],
        }).pipe(Effect.orDie)
        const assembleA2 = yield* encodeAssembleBody({
          checksum: SAMPLE_SHA1,
          chunks: [SAMPLE_SHA1],
          projects: [projA2.slug],
        }).pipe(Effect.orDie)

        const unrestrictedOwnerToken = yield* provisionToken({
          name: "全项目个人令牌",
          email: Option.some(orgA.email),
          organization: Option.none(),
          scopes: [...AUTH_SCOPE_VALUES],
          projectIds: [],
          expiresInDays: Option.none(),
        }).pipe(Effect.orDie)

        const assembleUnrestricted = yield* env.json(
          AssembleResponseSchema,
          `/api/0/organizations/${orgA.organizationSlug}/artifactbundle/assemble/`,
          {
            method: "POST",
            headers: {
              "content-type": "application/json",
              authorization: `Bearer ${unrestrictedOwnerToken.token}`,
            },
            body: assembleA1,
          },
        )
        assert.strictEqual(
          assembleUnrestricted.status,
          200,
          "不限项目的个人 token（projectIds: []）应可通过 artifactbundle assemble 授权",
        )
        assert.strictEqual(assembleUnrestricted.body.state, "not_found")

        const restrictedOwnerToken = yield* provisionToken({
          name: "仅 A1 个人令牌",
          email: Option.some(orgA.email),
          organization: Option.none(),
          scopes: [...AUTH_SCOPE_VALUES],
          projectIds: [projA1.projectId],
          expiresInDays: Option.none(),
        }).pipe(Effect.orDie)

        assert.strictEqual(
          (yield* env.request(
            `/api/0/organizations/${orgA.organizationSlug}/artifactbundle/assemble/`,
            {
              method: "POST",
              headers: {
                "content-type": "application/json",
                authorization: `Bearer ${restrictedOwnerToken.token}`,
              },
              body: assembleA2,
            },
          )).status,
          403,
          "限定 A1 的个人 token 对 A2 发起 assemble 必须返回 403",
        )

        const demotedUser = yield* registerMember({
          email: "demote-me@example.com",
          organizationId: orgA.organizationId,
          role: "admin",
          teamIds: [orgA.teamId],
        })
        const demotedToken = yield* provisionToken({
          name: "降权前高权限令牌",
          email: Option.some(demotedUser.email),
          organization: Option.none(),
          scopes: [
            "project:read",
            "project:write",
            "event:read",
            "event:write",
            "alert:read",
            "alert:write",
          ],
          projectIds: [],
          expiresInDays: Option.none(),
        }).pipe(Effect.orDie)

        const ruleBody = yield* encodeAlertRuleBody({
          name: "降权测试规则",
          condition: { type: "new_issue" },
          throttleSeconds: 60,
          enabled: true,
          actions: [],
        }).pipe(Effect.orDie)

        const beforeDemote = yield* env.json(
          AlertRuleResponseSchema,
          `/api/${projA1.projectId}/alert-rules`,
          {
            method: "POST",
            headers: {
              "content-type": "application/json",
              authorization: `Bearer ${demotedToken.token}`,
            },
            body: ruleBody,
          },
        )
        assert.strictEqual(beforeDemote.status, 200, "降权前 admin 令牌可创建告警规则")

        assert.strictEqual(
          (yield* env.request(
            `/api/0/organizations/${orgA.organizationSlug}/artifactbundle/assemble/`,
            {
              method: "POST",
              headers: {
                "content-type": "application/json",
                authorization: `Bearer ${demotedToken.token}`,
              },
              body: assembleA2,
            },
          )).status,
          403,
          "admin 不在 A2 所属 team 时，即使全项目 token 也不可对 A2 发起 assemble",
        )

        yield* db
          .update(organizationMembers)
          .set({ role: "member" })
          .where(
            and(
              eq(organizationMembers.organizationId, orgA.organizationId),
              eq(organizationMembers.userId, demotedUser.userId),
            ),
          )
          .pipe(Effect.orDie)

        assert.strictEqual(
          (yield* env.request(`/api/${projA1.projectId}/alert-rules`, {
            method: "POST",
            headers: {
              "content-type": "application/json",
              authorization: `Bearer ${demotedToken.token}`,
            },
            body: ruleBody,
          })).status,
          403,
          "降权为 member 后，旧令牌的 alert:write 必须立即失效",
        )
        assert.strictEqual(
          (yield* env.request(
            `/api/0/organizations/${orgA.organizationSlug}/artifactbundle/assemble/`,
            {
              method: "POST",
              headers: {
                "content-type": "application/json",
                authorization: `Bearer ${demotedToken.token}`,
              },
              body: assembleA1,
            },
          )).status,
          403,
          "降权为 member 后，旧令牌的 project:write 必须立即失效",
        )
        assert.strictEqual(
          (yield* env.request(`/api/${projA1.projectId}/issues/${issueA1}`, {
            method: "PATCH",
            headers: {
              "content-type": "application/json",
              authorization: `Bearer ${demotedToken.token}`,
            },
            body: resolveBody,
          })).status,
          200,
          "降权为 member 后，角色交集内保留的 event:write 仍可使用",
        )

        yield* db
          .delete(teamMembers)
          .where(eq(teamMembers.userId, demotedUser.userId))
          .pipe(Effect.orDie)

        assert.strictEqual(
          (yield* env.request(`/api/${projA1.projectId}/issues`, {
            headers: { authorization: `Bearer ${demotedToken.token}` },
          })).status,
          403,
          "移出 team 后，同一旧令牌连只读接口也必须立即返回 403",
        )
      }),
  )

  test.effect("个人令牌自助管理仅认会话 Cookie，拒绝 Bearer 自我续命、跨权绑项目与跨人吊销", () =>
    Effect.gen(function* () {
      const env = yield* AuthzTestEnv
      const projects = yield* ProjectStore

      const orgA = yield* provisionOrgOwner({
        email: "self-owner@example.com",
        organizationSlug: "org-self-a",
        teamSlug: "team-s1",
      })
      const teamS2 = yield* createAdditionalTeam(orgA.organizationId, "team-s2")
      const orgB = yield* provisionOrgOwner({
        email: "self-other@example.com",
        organizationSlug: "org-self-b",
        teamSlug: "team-sb",
      })

      const projS1 = yield* projects
        .create({
          organizationId: orgA.organizationId,
          slug: decodeSlug("s-one"),
          platform: Option.none(),
          teamIds: [orgA.teamId],
        })
        .pipe(Effect.orDie)
      const projS2 = yield* projects
        .create({
          organizationId: orgA.organizationId,
          slug: decodeSlug("s-two"),
          platform: Option.none(),
          teamIds: [teamS2],
        })
        .pipe(Effect.orDie)
      const projB = yield* projects
        .create({
          organizationId: orgB.organizationId,
          slug: decodeSlug("s-other"),
          platform: Option.none(),
          teamIds: [orgB.teamId],
        })
        .pipe(Effect.orDie)

      const memberInS1 = yield* registerMember({
        email: "self-member@example.com",
        organizationId: orgA.organizationId,
        role: "member",
        teamIds: [orgA.teamId],
      })

      const validCreateBody = yield* encodeCreateTokenBody({
        name: "自助令牌",
        scopes: ["event:read"],
        projectIds: [projS1.projectId],
      }).pipe(Effect.orDie)

      const created = yield* env.json(IssuedTokenResponseSchema, "/api/tokens", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: memberInS1.cookie },
        body: validCreateBody,
      })
      assert.strictEqual(created.status, 200)
      const issued = created.body

      assert.strictEqual(
        (yield* env.request("/api/tokens", {
          headers: {
            cookie: memberInS1.cookie,
            authorization: `Bearer ${issued.token}`,
          },
        })).status,
        403,
        "即使同时带会话 Cookie，携带 Bearer 时也必须拒绝列举 token",
      )
      assert.strictEqual(
        (yield* env.request("/api/tokens", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            cookie: memberInS1.cookie,
            authorization: `Bearer ${issued.token}`,
          },
          body: validCreateBody,
        })).status,
        403,
        "携带 Bearer 时禁止签发新 token（防止自我续命）",
      )
      assert.strictEqual(
        (yield* env.request(`/api/tokens/${issued.tokenId}`, {
          method: "DELETE",
          headers: {
            cookie: memberInS1.cookie,
            authorization: `Bearer ${issued.token}`,
          },
        })).status,
        403,
        "携带 Bearer 时禁止吊销 token",
      )

      const unownedTeamBody = yield* encodeCreateTokenBody({
        name: "越权团队项目令牌",
        scopes: ["event:read"],
        projectIds: [projS2.projectId],
      }).pipe(Effect.orDie)
      assert.strictEqual(
        (yield* env.request("/api/tokens", {
          method: "POST",
          headers: { "content-type": "application/json", cookie: memberInS1.cookie },
          body: unownedTeamBody,
        })).status,
        403,
        "member 不得为非所属 team 的项目签发令牌",
      )

      const crossOrgProjectBody = yield* encodeCreateTokenBody({
        name: "跨组织项目令牌",
        scopes: ["event:read"],
        projectIds: [projB.projectId],
      }).pipe(Effect.orDie)
      assert.strictEqual(
        (yield* env.request("/api/tokens", {
          method: "POST",
          headers: { "content-type": "application/json", cookie: orgA.cookie },
          body: crossOrgProjectBody,
        })).status,
        403,
        "不得为他组织项目签发个人令牌",
      )

      const crossRevoke = yield* env.json(RevokeResponseSchema, `/api/tokens/${issued.tokenId}`, {
        method: "DELETE",
        headers: { cookie: orgA.cookie },
      })
      assert.strictEqual(crossRevoke.status, 200)
      assert.isFalse(crossRevoke.body.deleted, "用户 A 不可吊销用户 B 的个人令牌")

      assert.strictEqual(
        (yield* env.request(`/api/${projS1.projectId}/issues`, {
          headers: { authorization: `Bearer ${issued.token}` },
        })).status,
        200,
        "他人尝试吊销后，原个人令牌必须仍然有效",
      )
    }),
  )
})
