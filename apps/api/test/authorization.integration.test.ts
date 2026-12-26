import { createServer } from "node:http"

import { NodeHttpServer } from "@effect/platform-node"
import { assert } from "@effect/vitest"
import { AlertStore } from "@watchpost/alerts/service"
import { api } from "@watchpost/contract"
import { EventIdSchema, type EventId } from "@watchpost/events/interfaces"
import { UnavailableError } from "@watchpost/failure"
import { AUTH_SCOPE_VALUES, type AuthScope, type OrgRole } from "@watchpost/identity"
import { provisionIdentity, provisionToken } from "@watchpost/identity/db"
import {
  authTokens,
  organizationMembers,
  teamMembers,
  teams,
  users,
} from "@watchpost/identity/db/schema"
import { passwordResetNotifier } from "@watchpost/identity/service"
import { OutcomeStore } from "@watchpost/inbox/service"
import { IssueStore } from "@watchpost/issues/service"
import { Database, Db } from "@watchpost/postgres"
import {
  OrganizationIdSchema,
  ProjectIdSchema,
  SlugSchema,
  TeamIdSchema,
  type OrganizationId,
  type ProjectId,
  type Slug,
  type TeamId,
} from "@watchpost/projects"
import { projects as projectsTable } from "@watchpost/projects/db/schema"
import { ProjectKeyStore, ProjectStore } from "@watchpost/projects/service"
import { decodeJson, makeDecoder, nowSeconds, type SyncSchema } from "@watchpost/testing/effect"
import { extractCookie, fetchHttp, tcpUrlOf, type HttpResult } from "@watchpost/testing/http"
import {
  cleanDatabaseLayer,
  inTx,
  TestDatabase,
  withTestPostgresLayer,
  type TestPostgresServices,
} from "@watchpost/testing/postgres"
import { and, eq, sql } from "drizzle-orm"
import { Context, DateTime, Effect, Layer, Option, Redacted, References, Schema } from "effect"
import { FetchHttpClient, HttpClient, HttpClientRequest, HttpServer } from "effect/http"
import { HttpApiClient } from "effect/http-api"

import { apiServerLayer, apiStoresLayer } from "../src/layer.ts"

const AUTH_SECRET = Redacted.make("watchpost-authz-integration-test-secret-0123456789")
const DEFAULT_PASSWORD = "watchpost-test-password-123"
const SAMPLE_SHA1 = "da39a3ee5e6b4b0d3255bfef95601890afd80709"

type HttpMethod = "GET" | "POST" | "PATCH" | "DELETE"

type RequestOptions = {
  readonly cookie?: string
  readonly bearer?: string
  readonly body?: unknown
  readonly headers?: Readonly<Record<string, string>>
}

type ApiClient = HttpApiClient.ForApi<typeof api>

class AuthzTestEnv extends Context.Service<
  AuthzTestEnv,
  {
    readonly apiUrl: string
    readonly apiClient: (auth: {
      readonly cookie?: string
      readonly bearer?: string
    }) => Effect.Effect<ApiClient>
    readonly send: (
      method: HttpMethod,
      path: string,
      options?: RequestOptions,
    ) => Effect.Effect<HttpResult>
    readonly expectStatus: (
      expected: number,
      method: HttpMethod,
      path: string,
      options?: RequestOptions,
      message?: string,
    ) => Effect.Effect<HttpResult>
    readonly json: <S extends SyncSchema>(
      schema: S,
      method: HttpMethod,
      path: string,
      options?: RequestOptions,
    ) => Effect.Effect<{ readonly status: number; readonly body: S["Type"] }>
  }
>()("watchpost/api/test/AuthzTestEnv") {}

const sharedStoresLayer = Layer.merge(
  apiStoresLayer({ ingestUrl: "http://127.0.0.1:1", artifactsRetentionDays: 30 }),
  passwordResetNotifier(() => Effect.void),
)

const makeApiServer = Effect.gen(function* () {
  const httpClient = yield* HttpClient.HttpClient
  const baseContext = yield* Effect.context<
    TestPostgresServices | Layer.Success<typeof sharedStoresLayer>
  >()
  const apiServer = yield* NodeHttpServer.make(() => createServer(), {
    host: "127.0.0.1",
    port: 0,
    gracefulShutdownTimeout: "1 second",
  })
  const apiUrl = tcpUrlOf(apiServer.address)

  yield* Layer.build(
    apiServerLayer({
      authSecret: AUTH_SECRET,
      authBaseUrl: apiUrl,
      authConsoleUrl: apiUrl,
      authTrustedOrigins: [apiUrl],
      pageSize: 25,
      eventRetentionDays: 30,
      disableListenLog: true,
      disableLogger: true,
    }).pipe(
      Layer.provide([
        Layer.succeed(HttpServer.HttpServer, apiServer),
        NodeHttpServer.layerHttpServices,
        Layer.succeedContext(baseContext),
      ]),
    ),
  )

  const apiClient = (auth: { readonly cookie?: string; readonly bearer?: string }) =>
    HttpApiClient.makeWith(api, {
      baseUrl: apiUrl,
      httpClient: HttpClient.mapRequest(httpClient, (request) => {
        let next = request
        if (auth.cookie !== undefined)
          next = HttpClientRequest.setHeader(next, "cookie", auth.cookie)
        if (auth.bearer !== undefined) next = HttpClientRequest.bearerToken(next, auth.bearer)
        return next
      }),
    })

  const send = (method: HttpMethod, path: string, options?: RequestOptions) => {
    const headers: Record<string, string> = { ...options?.headers }
    if (options?.cookie !== undefined) headers.cookie = options.cookie
    if (options?.bearer !== undefined) headers.authorization = `Bearer ${options.bearer}`
    const hasBody = options?.body !== undefined
    if (hasBody && headers["content-type"] === undefined) {
      headers["content-type"] = "application/json"
    }
    return Effect.promise(() =>
      fetchHttp(`${apiUrl}${path}`, {
        method,
        headers,
        ...(hasBody ? { body: JSON.stringify(options.body) } : {}),
      }),
    )
  }

  const expectStatus = (
    expected: number,
    method: HttpMethod,
    path: string,
    options?: RequestOptions,
    message?: string,
  ) =>
    Effect.tap(send(method, path, options), (res) =>
      Effect.sync(() => {
        assert.strictEqual(
          res.status,
          expected,
          message ?? `${method} ${path} 期望 ${String(expected)}，实际 ${String(res.status)}`,
        )
      }),
    )

  const json = <S extends SyncSchema>(
    schema: S,
    method: HttpMethod,
    path: string,
    options?: RequestOptions,
  ) =>
    Effect.gen(function* () {
      const result = yield* send(method, path, options)
      const body = yield* decodeJson(schema, result.text)
      return { status: result.status, body }
    })

  return AuthzTestEnv.of({ apiUrl, apiClient, send, expectStatus, json })
})

const authzExtensionLayer = Layer.provideMerge(
  Layer.merge(
    Layer.effect(AuthzTestEnv, makeApiServer).pipe(Layer.provide(FetchHttpClient.layer)),
    Layer.succeed(References.MinimumLogLevel, "Error"),
  ),
  sharedStoresLayer,
)

const decodeOrgId = makeDecoder(OrganizationIdSchema)
const decodeTeamId = makeDecoder(TeamIdSchema)
const decodeProjectId = makeDecoder(ProjectIdSchema)
const decodeSlug = makeDecoder(SlugSchema)
const decodeEventId = makeDecoder(EventIdSchema)
const eventId = (index: number): EventId => decodeEventId(index.toString(16).padStart(32, "0"))

const AssembleResponseSchema = Schema.Struct({
  state: Schema.String,
  missingChunks: Schema.Array(Schema.String),
})

const SAMPLE_RULE = {
  name: "角色校验规则",
  condition: { type: "new_issue" },
  throttleSeconds: 60,
  enabled: true,
  actions: [],
} as const

const assembleBody = (slug: Slug) => ({
  checksum: SAMPLE_SHA1,
  chunks: [SAMPLE_SHA1],
  projects: [slug],
})

const signInCookie = Effect.fnUntraced(function* (email: string, password: string) {
  const env = yield* AuthzTestEnv
  const response = yield* env.expectStatus(
    200,
    "POST",
    "/api/auth/sign-in/email",
    { headers: { origin: env.apiUrl }, body: { email, password } },
    `登录失败：${email}`,
  )
  return extractCookie(response.headers)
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
    .values({ name, memberCount: 0, organizationId, createdAt: now, updatedAt: now })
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
  const signUp = yield* env.expectStatus(
    200,
    "POST",
    "/api/auth/sign-up/email",
    {
      headers: { origin: env.apiUrl },
      body: { email: input.email, password: DEFAULT_PASSWORD, name: input.email },
    },
    `注册失败：${input.email}`,
  )
  const cookie = extractCookie(signUp.headers)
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
      .values({ teamId, userId: userRow.id, createdAt: now })
      .pipe(Effect.orDie)
  }

  return { userId: userRow.id, email: input.email, cookie }
})

const createProject = (organizationId: OrganizationId, slug: string, teamIds: readonly TeamId[]) =>
  inTx(
    Effect.flatMap(ProjectStore, (projects) =>
      projects.create({ organizationId, slug: decodeSlug(slug), platform: Option.none(), teamIds }),
    ),
  ).pipe(Effect.orDie)

const createProjectWithoutTeams = Effect.fnUntraced(function* (
  organizationId: OrganizationId,
  slug: string,
  id: string,
) {
  const db = yield* Db
  const [row] = yield* db
    .insert(projectsTable)
    .values({ id, organizationId, slug })
    .returning({ id: projectsTable.id })
    .pipe(Effect.orDie)
  assert.isDefined(row)
  return decodeProjectId(row.id)
})

const issueToken = (options: {
  readonly name: string
  readonly email?: string
  readonly organization?: Slug
  readonly scopes: readonly AuthScope[]
  readonly projectIds?: readonly ProjectId[]
  readonly expiresInDays?: number
}) =>
  provisionToken({
    name: options.name,
    email: Option.fromUndefinedOr(options.email),
    organization: Option.fromUndefinedOr(options.organization),
    scopes: [...options.scopes],
    projectIds: [...(options.projectIds ?? [])],
    expiresInDays: Option.fromUndefinedOr(options.expiresInDays),
  }).pipe(
    Effect.orDie,
    Effect.map((issued) => ({ ...issued, token: Redacted.value(issued.token) })),
  )

const seedIssue = Effect.fnUntraced(function* (projectId: ProjectId, index: number) {
  const issues = yield* IssueStore
  const nowSec = yield* nowSeconds
  const recorded = yield* inTx(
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
      environment: Option.none(),
      release: Option.none(),
      userKey: Option.none(),
    }),
  ).pipe(Effect.orDie)
  return recorded.issueId
})

const seedAuth401 = Effect.gen(function* () {
  yield* (yield* TestDatabase).truncate
  const owner = yield* provisionOrgOwner({
    email: "owner-401@example.com",
    organizationSlug: "org-auth-401",
    teamSlug: "core",
  })
  const project = yield* createProject(owner.organizationId, "web", [owner.teamId])
  return { owner, project }
})

class Auth401Fixture extends Context.Service<Auth401Fixture, Effect.Success<typeof seedAuth401>>()(
  "watchpost/api/test/Auth401Fixture",
) {}

const seedRbac = Effect.gen(function* () {
  yield* (yield* TestDatabase).truncate
  const outcomes = yield* OutcomeStore
  const owner = yield* provisionOrgOwner({
    email: "owner-rbac@example.com",
    organizationSlug: "org-rbac",
    teamSlug: "team-a",
  })
  const teamB = yield* createAdditionalTeam(owner.organizationId, "team-b")
  const projA = yield* createProject(owner.organizationId, "proj-a", [owner.teamId])
  const projB = yield* createProject(owner.organizationId, "proj-b", [teamB])
  const projNoTeam = yield* createProjectWithoutTeams(owner.organizationId, "proj-orphan", "99991")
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
    projA,
    projB,
    projNoTeam,
    issueA,
    issueB,
  }
})

class RbacFixture extends Context.Service<RbacFixture, Effect.Success<typeof seedRbac>>()(
  "watchpost/api/test/RbacFixture",
) {}

const seedIsolation = Effect.gen(function* () {
  yield* (yield* TestDatabase).truncate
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

  const projA1 = yield* createProject(orgA.organizationId, "a-one", [orgA.teamId])
  const projA2 = yield* createProject(orgA.organizationId, "a-two", [orgA.teamId])
  const projB1 = yield* createProject(orgB.organizationId, "b-one", [orgB.teamId])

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

  return { orgA, orgB, projA1, projA2, projB1, issueA2, keyA2, ruleA2 }
})

class IsolationFixture extends Context.Service<
  IsolationFixture,
  Effect.Success<typeof seedIsolation>
>()("watchpost/api/test/IsolationFixture") {}

type MatrixCase<Fixture> = {
  readonly expected: number
  readonly method: HttpMethod
  readonly path: (fixture: Fixture) => string
  readonly body?: (fixture: Fixture) => unknown
  readonly reason: string
}

const ANONYMOUS_401_PATHS: readonly {
  readonly label: string
  readonly path: (fixture: Effect.Success<typeof seedAuth401>) => string
}[] = [
  { label: "/api/:projectId/issues", path: (f) => `/api/${f.project.projectId}/issues` },
  { label: "/api/:projectId/alert-rules", path: (f) => `/api/${f.project.projectId}/alert-rules` },
  { label: "/api/:projectId/keys", path: (f) => `/api/${f.project.projectId}/keys` },
  { label: "/api/:projectId/usage", path: (f) => `/api/${f.project.projectId}/usage` },
  {
    label: "/api/projects?organizationId",
    path: (f) => `/api/projects?organizationId=${f.owner.organizationId}`,
  },
  {
    label: "/api/organizations/:orgId/usage",
    path: (f) => `/api/organizations/${f.owner.organizationId}/usage`,
  },
  { label: "/api/tokens", path: () => "/api/tokens" },
  {
    label: "/api/0/organizations/:slug/chunk-upload/",
    path: (f) => `/api/0/organizations/${f.owner.organizationSlug}/chunk-upload/`,
  },
]

const MEMBER_MATRIX_CASES: readonly MatrixCase<Effect.Success<typeof seedRbac>>[] = [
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

const ISOLATION_MATRIX_CASES: readonly MatrixCase<Effect.Success<typeof seedIsolation>>[] = [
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
  "API 授权与多租户隔离矩阵",
  authzExtensionLayer,
  (suite) => {
    suite.layer(Layer.effect(Auth401Fixture, seedAuth401))(
      "未认证请求与无效、禁用、过期、已吊销 Bearer token 一律返回 401",
      (matrix) => {
        matrix.effect.each(ANONYMOUS_401_PATHS)("匿名访问 $label 返回 401", (entry) =>
          Effect.gen(function* () {
            const env = yield* AuthzTestEnv
            const fixture = yield* Auth401Fixture
            const path = entry.path(fixture)
            yield* env.expectStatus(401, "GET", path, undefined, `匿名访问 ${path} 必须返回 401`)
          }),
        )

        matrix.effect("无效、禁用、过期与已吊销 Bearer token 一律返回 401", () =>
          Effect.gen(function* () {
            const env = yield* AuthzTestEnv
            const db = yield* Db
            const { owner, project } = yield* Auth401Fixture

            yield* env.expectStatus(
              401,
              "GET",
              `/api/${project.projectId}/issues`,
              { bearer: "nonexistent-token-value" },
              "不存在的 token 必须返回 401",
            )

            const disabledToken = yield* issueToken({
              name: "禁用令牌",
              email: owner.email,
              scopes: ["event:read"],
              projectIds: [project.projectId],
            })
            yield* db
              .update(authTokens)
              .set({ enabled: false })
              .where(eq(authTokens.id, disabledToken.tokenId))
              .pipe(Effect.orDie)
            yield* env.expectStatus(
              401,
              "GET",
              `/api/${project.projectId}/issues`,
              { bearer: disabledToken.token },
              "已禁用 token 必须返回 401",
            )

            const expiredToken = yield* issueToken({
              name: "过期令牌",
              email: owner.email,
              scopes: ["event:read"],
              projectIds: [project.projectId],
              expiresInDays: 1,
            })
            yield* db
              .update(authTokens)
              .set({ expiresAt: sql`now() - interval '1 minute'` })
              .where(eq(authTokens.id, expiredToken.tokenId))
              .pipe(Effect.orDie)
            yield* env.expectStatus(
              401,
              "GET",
              `/api/${project.projectId}/issues`,
              { bearer: expiredToken.token },
              "已过期 token 必须返回 401",
            )

            const revokedToken = yield* issueToken({
              name: "吊销令牌",
              email: owner.email,
              scopes: ["event:read"],
              projectIds: [project.projectId],
            })
            const ownerApi = yield* env.apiClient({ cookie: owner.cookie })
            const revokeRes = yield* ownerApi.tokens.revokeToken({
              params: { tokenId: revokedToken.tokenId },
            })
            assert.isTrue(revokeRes.deleted)

            yield* env.expectStatus(
              401,
              "GET",
              `/api/${project.projectId}/issues`,
              { bearer: revokedToken.token },
              "已吊销 token 必须立即返回 401",
            )
          }),
        )
      },
    )

    suite.layer(Layer.effect(RbacFixture, seedRbac))(
      "五类组织角色（owner/manager/admin/member/billing）与团队归属矩阵严格生效",
      (matrix) => {
        matrix.effect.each(["owner", "manager"] as const)(
          "%s 可见全组织全部项目并可访问跨 team 与无 team 项目",
          (role) =>
            Effect.gen(function* () {
              const env = yield* AuthzTestEnv
              const fixture = yield* RbacFixture
              const cookie = role === "owner" ? fixture.owner.cookie : fixture.manager.cookie
              const actorApi = yield* env.apiClient({ cookie })
              const listed = yield* actorApi.projects.listProjects({
                query: { organizationId: fixture.owner.organizationId },
              })
              assert.strictEqual(listed.projects.length, 3, `${role} 应看到全组织全部项目`)
              yield* env.expectStatus(200, "GET", `/api/${fixture.projB.projectId}/issues`, {
                cookie,
              })
              yield* env.expectStatus(
                200,
                "GET",
                `/api/${fixture.projNoTeam}/issues`,
                { cookie },
                `${role} 可访问无 team 项目`,
              )
            }),
        )

        matrix.effect("admin 仅见所属 team 项目，可写同 team 资源且被跨 team 与无 team 拒绝", () =>
          Effect.gen(function* () {
            const env = yield* AuthzTestEnv
            const { owner, adminInA, projA, projB, projNoTeam } = yield* RbacFixture

            const adminApi = yield* env.apiClient({ cookie: adminInA.cookie })
            const adminProjects = yield* adminApi.projects.listProjects({
              query: { organizationId: owner.organizationId },
            })
            assert.deepStrictEqual(
              adminProjects.projects.map((item) => item.projectId),
              [projA.projectId],
              "admin 仅能看到所属 team 的项目",
            )
            yield* env.expectStatus(
              200,
              "POST",
              `/api/${projA.projectId}/alert-rules`,
              { cookie: adminInA.cookie, body: SAMPLE_RULE },
              "同 team admin 应可写告警规则",
            )
            yield* env.expectStatus(
              200,
              "PATCH",
              `/api/${projA.projectId}`,
              { cookie: adminInA.cookie, body: { slug: "proj-a-renamed" } },
              "同 team admin 应可修改项目",
            )
            yield* env.expectStatus(200, "PATCH", `/api/${projA.projectId}`, {
              cookie: adminInA.cookie,
              body: { slug: "proj-a" },
            })
            yield* env.expectStatus(
              403,
              "GET",
              `/api/${projB.projectId}/issues`,
              { cookie: adminInA.cookie },
              "admin 不可访问非所属 team 的项目",
            )
            yield* env.expectStatus(
              403,
              "GET",
              `/api/${projNoTeam}/issues`,
              { cookie: adminInA.cookie },
              "admin 访问无 team 项目必须返回 403",
            )
          }),
        )

        matrix.effect("member 仅见所属 team 项目且组织用量过滤无权项目", () =>
          Effect.gen(function* () {
            const env = yield* AuthzTestEnv
            const { owner, memberInA, projA, projB } = yield* RbacFixture

            const memberApi = yield* env.apiClient({ cookie: memberInA.cookie })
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

        matrix.effect.each(MEMBER_MATRIX_CASES)(
          "member 权限矩阵：$reason（$method -> $expected）",
          (check) =>
            Effect.gen(function* () {
              const env = yield* AuthzTestEnv
              const fixture = yield* RbacFixture
              const body = check.body?.(fixture)
              yield* env.expectStatus(
                check.expected,
                check.method,
                check.path(fixture),
                {
                  cookie: fixture.memberInA.cookie,
                  ...(body === undefined ? {} : { body }),
                },
                check.reason,
              )
            }),
        )

        matrix.effect("billing 不可见任何项目、组织用量为零且访问同 team 项目返回 403", () =>
          Effect.gen(function* () {
            const env = yield* AuthzTestEnv
            const { owner, billingInA, projA } = yield* RbacFixture

            const billingApi = yield* env.apiClient({ cookie: billingInA.cookie })
            const billingProjects = yield* billingApi.projects.listProjects({
              query: { organizationId: owner.organizationId },
            })
            assert.strictEqual(billingProjects.projects.length, 0, "billing 不可见任何项目")

            const billingUsage = yield* billingApi.usage.getOrganizationUsage({
              params: { organizationId: owner.organizationId },
              query: { groupBy: ["project"] },
            })
            assert.strictEqual(billingUsage.groups.length, 0, "billing 组织用量必须为空")
            yield* env.expectStatus(
              403,
              "GET",
              `/api/${projA.projectId}/issues`,
              { cookie: billingInA.cookie },
              "billing 即使在 team 内访问项目接口也必须返回 403",
            )
          }),
        )
      },
    )

    suite.layer(Layer.effect(IsolationFixture, seedIsolation))(
      "跨组织与同组织跨项目资源 ID 严格隔离，不得越权读取或修改",
      (matrix) => {
        matrix.effect.each(ISOLATION_MATRIX_CASES)(
          "隔离矩阵：$reason（$method -> $expected）",
          (check) =>
            Effect.gen(function* () {
              const env = yield* AuthzTestEnv
              const fixture = yield* IsolationFixture
              const body = check.body?.(fixture)
              yield* env.expectStatus(
                check.expected,
                check.method,
                check.path(fixture),
                {
                  cookie: fixture.orgA.cookie,
                  ...(body === undefined ? {} : { body }),
                },
                check.reason,
              )
            }),
        )

        matrix.effect("跨项目删除尝试不得影响项目 A2 规则", () =>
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
      },
    )

    suite.layer(cleanDatabaseLayer, { buildPerTest: true })(
      "令牌权限边界、降权收紧、安全加固与探活",
      (test) => {
        test.effect(
          "组织只读 token 与个人 token 遵守 scope、项目白名单与 artifactbundle assemble 授权",
          () =>
            Effect.gen(function* () {
              const env = yield* AuthzTestEnv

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

              const projA1 = yield* createProject(orgA.organizationId, "app-1", [orgA.teamId])
              const projA2 = yield* createProject(orgA.organizationId, "app-2", [teamA2])
              const projB1 = yield* createProject(orgB.organizationId, "app-b", [orgB.teamId])
              const issueA1 = yield* seedIssue(projA1.projectId, 20)

              yield* Effect.flip(
                provisionToken({
                  name: "非法可写组织令牌",
                  email: Option.none(),
                  organization: Option.some(orgA.organizationSlug),
                  scopes: ["event:write"],
                  projectIds: [],
                  expiresInDays: Option.none(),
                }),
              )

              const orgReadOnly = yield* issueToken({
                name: "限项目只读组织令牌",
                organization: orgA.organizationSlug,
                scopes: ["event:read", "project:read", "alert:read"],
                projectIds: [projA1.projectId],
              })

              yield* env.expectStatus(200, "GET", `/api/${projA1.projectId}/issues`, {
                bearer: orgReadOnly.token,
              })
              yield* env.expectStatus(
                403,
                "GET",
                `/api/${projA2.projectId}/issues`,
                { bearer: orgReadOnly.token },
                "限定项目白名单的组织 token 不可访问同组织其他项目",
              )
              yield* env.expectStatus(
                403,
                "GET",
                `/api/${projB1.projectId}/issues`,
                { bearer: orgReadOnly.token },
                "组织 token 不可跨组织访问",
              )
              yield* env.expectStatus(
                403,
                "PATCH",
                `/api/${projA1.projectId}/issues/${issueA1}`,
                { bearer: orgReadOnly.token, body: { status: "resolved" } },
                "只读组织 token 不得写 Issue",
              )

              const assemblePath = `/api/0/organizations/${orgA.organizationSlug}/artifactbundle/assemble/`

              const unrestrictedOwnerToken = yield* issueToken({
                name: "全项目个人令牌",
                email: orgA.email,
                scopes: AUTH_SCOPE_VALUES,
              })
              const assembleUnrestricted = yield* env.json(
                AssembleResponseSchema,
                "POST",
                assemblePath,
                {
                  bearer: unrestrictedOwnerToken.token,
                  body: assembleBody(projA1.slug),
                },
              )
              assert.strictEqual(assembleUnrestricted.status, 200)
              assert.strictEqual(assembleUnrestricted.body.state, "not_found")

              const restrictedOwnerToken = yield* issueToken({
                name: "仅 A1 个人令牌",
                email: orgA.email,
                scopes: AUTH_SCOPE_VALUES,
                projectIds: [projA1.projectId],
              })
              yield* env.expectStatus(
                403,
                "POST",
                assemblePath,
                { bearer: restrictedOwnerToken.token, body: assembleBody(projA2.slug) },
                "限定 A1 的个人 token 对 A2 发起 assemble 必须返回 403",
              )
            }),
        )

        test.effect("成员降权或移出团队后，既有高权限个人 token 立即按新角色与团队交集收紧", () =>
          Effect.gen(function* () {
            const env = yield* AuthzTestEnv
            const db = yield* Db

            const orgA = yield* provisionOrgOwner({
              email: "owner-demote@example.com",
              organizationSlug: "org-demote",
              teamSlug: "team-d1",
            })
            const teamD2 = yield* createAdditionalTeam(orgA.organizationId, "team-d2")
            const projA1 = yield* createProject(orgA.organizationId, "d-one", [orgA.teamId])
            const projA2 = yield* createProject(orgA.organizationId, "d-two", [teamD2])
            const issueA1 = yield* seedIssue(projA1.projectId, 21)

            const demotedUser = yield* registerMember({
              email: "demote-me@example.com",
              organizationId: orgA.organizationId,
              role: "admin",
              teamIds: [orgA.teamId],
            })
            const demotedToken = yield* issueToken({
              name: "降权前高权限令牌",
              email: demotedUser.email,
              scopes: [
                "project:read",
                "project:write",
                "event:read",
                "event:write",
                "alert:read",
                "alert:write",
              ],
            })

            const assemblePath = `/api/0/organizations/${orgA.organizationSlug}/artifactbundle/assemble/`

            const demotedApi = yield* env.apiClient({ bearer: demotedToken.token })
            const beforeDemote = yield* demotedApi.alerts.createAlertRule({
              params: { projectId: projA1.projectId },
              payload: { ...SAMPLE_RULE, actions: [] },
            })
            assert.isDefined(beforeDemote.id, "降权前 admin 令牌可创建告警规则")
            yield* env.expectStatus(
              403,
              "POST",
              assemblePath,
              { bearer: demotedToken.token, body: assembleBody(projA2.slug) },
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

            yield* env.expectStatus(
              403,
              "POST",
              `/api/${projA1.projectId}/alert-rules`,
              { bearer: demotedToken.token, body: SAMPLE_RULE },
              "降权为 member 后，旧令牌的 alert:write 必须立即失效",
            )
            yield* env.expectStatus(
              403,
              "POST",
              assemblePath,
              { bearer: demotedToken.token, body: assembleBody(projA1.slug) },
              "降权为 member 后，旧令牌的 project:write 必须立即失效",
            )
            yield* env.expectStatus(
              200,
              "PATCH",
              `/api/${projA1.projectId}/issues/${issueA1}`,
              { bearer: demotedToken.token, body: { status: "resolved" } },
              "降权为 member 后，角色交集内保留的 event:write 仍可使用",
            )

            yield* db
              .delete(teamMembers)
              .where(eq(teamMembers.userId, demotedUser.userId))
              .pipe(Effect.orDie)

            yield* env.expectStatus(
              403,
              "GET",
              `/api/${projA1.projectId}/issues`,
              { bearer: demotedToken.token },
              "移出 team 后，同一旧令牌连只读接口也必须立即返回 403",
            )
          }),
        )

        test.effect(
          "个人令牌自助管理仅认会话 Cookie，拒绝 Bearer 自我续命、跨权绑项目与跨人吊销",
          () =>
            Effect.gen(function* () {
              const env = yield* AuthzTestEnv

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

              const projS1 = yield* createProject(orgA.organizationId, "s-one", [orgA.teamId])
              const projS2 = yield* createProject(orgA.organizationId, "s-two", [teamS2])
              const projB = yield* createProject(orgB.organizationId, "s-other", [orgB.teamId])

              const memberInS1 = yield* registerMember({
                email: "self-member@example.com",
                organizationId: orgA.organizationId,
                role: "member",
                teamIds: [orgA.teamId],
              })

              const validCreateBody = {
                name: "自助令牌",
                scopes: ["event:read"] as const,
                projectIds: [projS1.projectId],
              }
              const memberApi = yield* env.apiClient({ cookie: memberInS1.cookie })
              const issued = yield* memberApi.tokens.createToken({
                payload: {
                  name: validCreateBody.name,
                  scopes: [...validCreateBody.scopes],
                  projectIds: [...validCreateBody.projectIds],
                },
              })
              const issuedToken = Redacted.value(issued.token)

              yield* env.expectStatus(
                403,
                "GET",
                "/api/tokens",
                { cookie: memberInS1.cookie, bearer: issuedToken },
                "携带 Bearer 时必须拒绝列举 token",
              )
              yield* env.expectStatus(
                403,
                "POST",
                "/api/tokens",
                { cookie: memberInS1.cookie, bearer: issuedToken, body: validCreateBody },
                "携带 Bearer 时禁止签发新 token",
              )
              yield* env.expectStatus(
                403,
                "DELETE",
                `/api/tokens/${issued.tokenId}`,
                { cookie: memberInS1.cookie, bearer: issuedToken },
                "携带 Bearer 时禁止吊销 token",
              )
              yield* env.expectStatus(
                403,
                "POST",
                "/api/tokens",
                {
                  cookie: memberInS1.cookie,
                  body: {
                    name: "越权团队项目令牌",
                    scopes: ["event:read"],
                    projectIds: [projS2.projectId],
                  },
                },
                "member 不得为非所属 team 的项目签发令牌",
              )
              yield* env.expectStatus(
                403,
                "POST",
                "/api/tokens",
                {
                  cookie: orgA.cookie,
                  body: {
                    name: "跨组织项目令牌",
                    scopes: ["event:read"],
                    projectIds: [projB.projectId],
                  },
                },
                "不得为他组织项目签发个人令牌",
              )

              const ownerApi = yield* env.apiClient({ cookie: orgA.cookie })
              const crossRevoke = yield* ownerApi.tokens.revokeToken({
                params: { tokenId: issued.tokenId },
              })
              assert.isFalse(crossRevoke.deleted, "用户 A 不可吊销用户 B 的个人令牌")

              yield* env.expectStatus(
                200,
                "GET",
                `/api/${projS1.projectId}/issues`,
                { bearer: issuedToken },
                "他人尝试吊销后，原个人令牌必须仍然有效",
              )
            }),
        )

        test.effect(
          "匿名防枚举、Cookie CSRF 拦截、admin 跨团队建改项目、跨组织指派与 issueReleases 跨项目 IDOR 均被拒绝",
          () =>
            Effect.gen(function* () {
              const env = yield* AuthzTestEnv

              const orgA = yield* provisionOrgOwner({
                email: "hardening-owner-a@watchpost.test",
                organizationSlug: "hardening-org-a",
                teamSlug: "alpha",
              })
              const orgB = yield* provisionOrgOwner({
                email: "hardening-owner-b@watchpost.test",
                organizationSlug: "hardening-org-b",
                teamSlug: "beta",
              })
              const teamOther = yield* createAdditionalTeam(orgA.organizationId, "gamma")
              const projA1 = yield* createProject(orgA.organizationId, "hardening-a1", [
                orgA.teamId,
              ])
              const projA2 = yield* createProject(orgA.organizationId, "hardening-a2", [teamOther])
              const issueA1 = yield* seedIssue(projA1.projectId, 901)
              const issueA2 = yield* seedIssue(projA2.projectId, 902)

              const adminA1 = yield* registerMember({
                email: "hardening-admin-a1@watchpost.test",
                organizationId: orgA.organizationId,
                role: "admin",
                teamIds: [orgA.teamId],
              })

              yield* env.expectStatus(
                401,
                "GET",
                "/api/999999999/issues",
                undefined,
                "匿名访问不存在项目必须返回 401 而非 404，防止项目枚举",
              )
              yield* env.expectStatus(
                401,
                "GET",
                "/api/organizations/019845e1-682f-4b02-a706-3b2422d13e99/usage",
                undefined,
                "匿名访问不存在组织必须返回 401 而非 404，防止组织枚举",
              )

              yield* env.expectStatus(
                403,
                "PATCH",
                `/api/${projA1.projectId}/issues/${issueA1}/assignee`,
                {
                  cookie: orgA.cookie,
                  headers: { origin: "https://evil.example.com" },
                  body: { assigneeId: orgA.userId },
                },
                "Cookie 写请求携带未受信任 Origin 必须被 CSRF 防护拒绝",
              )
              yield* env.expectStatus(
                403,
                "PATCH",
                `/api/${projA1.projectId}/issues/${issueA1}/assignee`,
                {
                  cookie: orgA.cookie,
                  headers: { "sec-fetch-site": "cross-site" },
                  body: { assigneeId: orgA.userId },
                },
                "Cookie 写请求携带 cross-site Sec-Fetch-Site 必须被拒绝",
              )
              yield* env.expectStatus(
                200,
                "PATCH",
                `/api/${projA1.projectId}/issues/${issueA1}/assignee`,
                {
                  cookie: orgA.cookie,
                  headers: { origin: env.apiUrl, "sec-fetch-site": "same-origin" },
                  body: { assigneeId: orgA.userId },
                },
                "同源 Cookie 写请求应放行",
              )

              yield* env.expectStatus(
                403,
                "POST",
                "/api/projects",
                {
                  cookie: adminA1.cookie,
                  body: {
                    organizationId: orgA.organizationId,
                    slug: "cross-team-project",
                    teamIds: [teamOther],
                  },
                },
                "admin 不得为非所属团队创建项目",
              )
              yield* env.expectStatus(
                403,
                "PATCH",
                `/api/${projA1.projectId}/`,
                {
                  cookie: adminA1.cookie,
                  body: { teamIds: [orgA.teamId, teamOther] },
                },
                "admin 不得把项目改绑到非所属团队",
              )

              yield* env.expectStatus(
                400,
                "PATCH",
                `/api/${projA1.projectId}/issues/${issueA1}/assignee`,
                {
                  cookie: orgA.cookie,
                  body: { assigneeId: orgB.userId },
                },
                "不得把 Issue 指派给其他组织的成员",
              )

              const db = yield* Db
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
                INSERT INTO group_releases (issue_id, release_id, environment, first_seen, last_seen)
                SELECT ${issueA2}::uuid, id, 'prod', now(), now() FROM rel`,
                )
                .pipe(Effect.orDie)

              const adminA1Api = yield* env.apiClient({ cookie: adminA1.cookie })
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

        test.effect("健康探活 /health 与 /ready 反映数据库连通性，并透传 x-request-id", () =>
          Effect.gen(function* () {
            const env = yield* AuthzTestEnv

            const health = yield* env.expectStatus(200, "GET", "/health", {
              headers: { "x-request-id": "req-probe-123" },
            })
            assert.strictEqual(health.headers.get("x-request-id"), "req-probe-123")

            const ready = yield* env.expectStatus(200, "GET", "/ready", {
              headers: { "x-request-id": "bad/header" },
            })
            const generatedId = ready.headers.get("x-request-id")
            assert.isNotNull(generatedId)
            assert.notStrictEqual(generatedId, "bad/header")
            assert.match(generatedId, /^[A-Za-z0-9._-]{1,128}$/)

            yield* Effect.scoped(
              Effect.gen(function* () {
                const baseContext = yield* Effect.context<
                  TestPostgresServices | Layer.Success<typeof sharedStoresLayer>
                >()
                const database = yield* Database
                const brokenServer = yield* NodeHttpServer.make(() => createServer(), {
                  host: "127.0.0.1",
                  port: 0,
                  gracefulShutdownTimeout: "1 second",
                })
                const brokenUrl = tcpUrlOf(brokenServer.address)
                const brokenContext = Context.add(
                  baseContext,
                  Database,
                  Database.of({
                    ...database,
                    ping: Effect.fail(new UnavailableError({ reason: "SqlError" })),
                  }),
                )
                yield* Layer.build(
                  apiServerLayer({
                    authSecret: AUTH_SECRET,
                    authBaseUrl: brokenUrl,
                    authConsoleUrl: brokenUrl,
                    authTrustedOrigins: [brokenUrl],
                    pageSize: 25,
                    eventRetentionDays: 30,
                    disableListenLog: true,
                    disableLogger: true,
                  }).pipe(
                    Layer.provide([
                      Layer.succeed(HttpServer.HttpServer, brokenServer),
                      NodeHttpServer.layerHttpServices,
                      Layer.succeedContext(brokenContext),
                    ]),
                  ),
                )
                const liveness = yield* Effect.promise(() => fetchHttp(`${brokenUrl}/health`))
                assert.strictEqual(liveness.status, 200, "数据库不可用时 /health 仍应保持 200")
                const readiness = yield* Effect.promise(() => fetchHttp(`${brokenUrl}/ready`))
                assert.strictEqual(readiness.status, 503, "数据库不可用时 /ready 必须返回 503")
              }),
            )
          }),
        )
      },
    )
  },
  { truncateEach: false },
)
