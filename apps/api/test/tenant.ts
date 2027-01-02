import { randomBytes } from "node:crypto"

import { assert } from "@effect/vitest"
import type { AuthScope, OrgRole } from "@watchpost/identity"
import {
  organizationMembers,
  provisionIdentity,
  provisionToken,
  teamMembers,
  teams,
  users,
  type ProvisionedToken,
} from "@watchpost/identity/db"
import { IssueStore } from "@watchpost/issues/db"
import { type Database, Db } from "@watchpost/postgres"
import { ProjectStore, projects } from "@watchpost/projects/db"
import { expectDefined, nowSeconds } from "@watchpost/testing/effect"
import { POST, expectStatus, extractCookie, signInCookie, TestAuth } from "@watchpost/testing/http"
import {
  eventId,
  organizationId as decodeOrganizationId,
  projectId as decodeProjectId,
  slug,
  teamId as decodeTeamId,
} from "@watchpost/testing/ids"
import { inTx } from "@watchpost/testing/postgres"
import type { OrganizationId, ProjectId, Slug, TeamId } from "@watchpost/wire"
import { eq } from "drizzle-orm"
import { DateTime, Effect, Option, Redacted } from "effect"
import type { Digest, SecureRandom } from "effect/crypto"
import type { SqlClient } from "effect/sql"

const DEFAULT_PASSWORD = "watchpost-test-password-123"

export type IdentityServices =
  | TestAuth
  | Db
  | Digest.Digest
  | SecureRandom.SecureRandom
  | SqlClient.SqlClient

const userIdByEmail = (email: string) =>
  Effect.gen(function* () {
    const db = yield* Db
    const [row] = yield* db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .pipe(Effect.orDie)
    return expectDefined(row).id
  })

export type Owner = {
  readonly userId: string
  readonly email: string
  readonly password: string
  readonly organizationId: OrganizationId
  readonly organizationSlug: Slug
  readonly teamId: TeamId
  readonly cookie: string
}

export const provisionOwner = (input: {
  readonly email: string
  readonly organization: string
  readonly team: string
}): Effect.Effect<Owner, never, IdentityServices> =>
  Effect.gen(function* () {
    const auth = yield* TestAuth
    const seeded = yield* provisionIdentity({
      email: input.email,
      organization: slug(input.organization),
      team: slug(input.team),
      password: Option.some(DEFAULT_PASSWORD),
      secret: auth.secret,
      baseUrl: auth.baseUrl,
      trustedOrigins: auth.trustedOrigins,
    }).pipe(Effect.orDie)
    const userId = yield* userIdByEmail(input.email)
    const cookie = yield* signInCookie(input.email, DEFAULT_PASSWORD)
    return {
      userId,
      email: input.email,
      password: DEFAULT_PASSWORD,
      organizationId: decodeOrganizationId(seeded.organizationId),
      organizationSlug: slug(input.organization),
      teamId: decodeTeamId(seeded.teamId),
      cookie,
    }
  })

export type IssuedToken = Omit<ProvisionedToken, "token"> & { readonly token: string }

export const issueToken = (options: {
  readonly name: string
  readonly email?: string
  readonly organization?: string
  readonly scopes: readonly AuthScope[]
  readonly projectIds?: readonly ProjectId[]
  readonly expiresInDays?: number
}): Effect.Effect<IssuedToken, never, Database | Db | Digest.Digest | SecureRandom.SecureRandom> =>
  Effect.map(
    provisionToken({
      name: options.name,
      email: Option.fromUndefinedOr(options.email),
      organization: Option.map(Option.fromUndefinedOr(options.organization), slug),
      scopes: [...options.scopes],
      projectIds: options.projectIds?.slice() ?? [],
      expiresInDays: Option.fromUndefinedOr(options.expiresInDays),
    }).pipe(Effect.orDie),
    (issued) => ({
      tokenId: issued.tokenId,
      scopes: issued.scopes,
      token: Redacted.value(issued.token),
    }),
  )

export type Member = {
  readonly userId: string
  readonly email: string
  readonly cookie: string
}

export const registerMember = Effect.fnUntraced(function* (input: {
  readonly email: string
  readonly organizationId: OrganizationId
  readonly role: OrgRole
  readonly teamIds: readonly TeamId[]
}): Effect.fn.Return<Member, never, TestAuth | Db> {
  const db = yield* Db
  const { baseUrl } = yield* TestAuth
  const signUp = yield* expectStatus(
    200,
    POST("/api/auth/sign-up/email", {
      headers: { origin: baseUrl },
      body: { email: input.email, password: DEFAULT_PASSWORD, name: input.email },
    }),
    `注册失败：${input.email}`,
  )
  const cookie = extractCookie(signUp.headers)
  const userId = yield* userIdByEmail(input.email)

  const now = DateTime.toDate(yield* DateTime.now)
  yield* db
    .insert(organizationMembers)
    .values({
      organizationId: input.organizationId,
      userId,
      role: input.role,
      createdAt: now,
    })
    .pipe(Effect.orDie)

  for (const teamId of input.teamIds) {
    yield* db.insert(teamMembers).values({ teamId, userId, createdAt: now }).pipe(Effect.orDie)
  }

  return { userId, email: input.email, cookie }
})

export const createTeam = (
  organizationId: OrganizationId,
  name: string,
): Effect.Effect<TeamId, never, Db> =>
  Effect.gen(function* () {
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

export const createProject = (
  organizationId: OrganizationId,
  projectSlug: string,
  teamIds: readonly TeamId[],
) =>
  inTx(
    Effect.flatMap(ProjectStore, (store) =>
      store.create({
        organizationId,
        slug: slug(projectSlug),
        platform: Option.none(),
        teamIds,
      }),
    ),
  ).pipe(Effect.orDie)

export const createProjectWithoutTeams = (organizationId: OrganizationId, projectSlug: string) =>
  Effect.gen(function* () {
    const db = yield* Db
    const [row] = yield* db
      .insert(projects)
      .values({ id: randomBytes(16).toString("hex"), organizationId, slug: projectSlug })
      .returning({ id: projects.id })
      .pipe(Effect.orDie)
    assert.isDefined(row)
    return decodeProjectId(row.id)
  })

export const seedIssue = Effect.fnUntraced(function* (projectId: ProjectId, index: number) {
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
