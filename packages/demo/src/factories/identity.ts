import { faker } from "@faker-js/faker"
import { Effect, type Redacted } from "effect"
import { SqlClient } from "effect/sql"
import { createAuth } from "@watchpost/identity"
import { EffectSqlAdapter } from "better-auth-effect"
import {
  DEMO_INVITATION,
  DEMO_ORG,
  DEMO_OWNER_EMAIL,
  DEMO_OUTSIDER_EMAIL,
  DEMO_TEAMS,
  DEMO_USERS,
  type DemoEmail,
  type DemoTeamKey,
} from "../scenario.ts"

const DEMO_EMAILS: ReadonlyArray<DemoEmail> = DEMO_USERS.map((user) => user.email)

export type DemoIdentity = {
  readonly organizationId: string
  readonly ownerId: string
  readonly userIds: Readonly<Record<DemoEmail, string>>
  readonly teamIds: Readonly<Record<DemoTeamKey, string>>
}

export const cleanupDemoIdentity = Effect.fn("demo.cleanupIdentity")(function* () {
  const client = yield* SqlClient.SqlClient
  yield* client.withTransaction(
    Effect.gen(function* () {
      const orgs = yield* client`select id from organization where slug = ${DEMO_ORG.slug}`
      for (const org of orgs as Array<{ id: string }>) {
        const projectIds = (yield* client`
          select id from projects where organization_id = ${org.id}
        `) as Array<{ id: string }>
        for (const project of projectIds) {
          yield* client`delete from events where project_id = ${project.id}`
          yield* client`delete from group_hashes where project_id = ${project.id}`
          yield* client`delete from issue_activities where project_id = ${project.id}`
          yield* client`delete from saved_issue_views where project_id = ${project.id}`
          yield* client`delete from issues where project_id = ${project.id}`
          yield* client`delete from project_keys where project_id = ${project.id}`
          yield* client`delete from project_teams where project_id = ${project.id}`
          yield* client`delete from projects where id = ${project.id}`
        }
        yield* client`delete from invitation where organization_id = ${org.id}`
        yield* client`delete from team_member where team_id in (select id from team where organization_id = ${org.id})`
        yield* client`delete from team where organization_id = ${org.id}`
        yield* client`delete from member where organization_id = ${org.id}`
        yield* client`delete from organization where id = ${org.id}`
      }
      for (const email of DEMO_EMAILS) {
        yield* client`delete from "user" where email = ${email}`
      }
    }),
  )
})

export const seedDemoIdentity = Effect.fn("demo.seedIdentity")(function* (auth: {
  readonly secret: Redacted.Redacted<string>
  readonly baseUrl: string
  readonly trustedOrigins: readonly string[]
}) {
  const client = yield* SqlClient.SqlClient
  return yield* client.withTransaction(
    Effect.gen(function* () {
      const database = yield* EffectSqlAdapter.make()
      const bound = EffectSqlAdapter.bind(
        createAuth(database, {
          secret: auth.secret,
          baseUrl: auth.baseUrl,
          trustedOrigins: [...auth.trustedOrigins],
        }),
      )
      const signUp = (input: { email: string; name: string; password: string }) =>
        Effect.provideService(
          bound.use((api) => api.signUpEmail({ body: input })),
          SqlClient.SqlClient,
          client,
        )

      const userIds = {} as Record<DemoEmail, string>
      for (const user of DEMO_USERS) {
        const result = yield* signUp({
          email: user.email,
          name: user.name,
          password: user.password,
        })
        userIds[user.email] = result.user.id
      }

      const now = new Date()
      const organizationId = faker.string.uuid()
      yield* client`
        insert into organization (id, name, slug, created_at)
        values (${organizationId}, ${DEMO_ORG.name}, ${DEMO_ORG.slug}, ${now})
      `
      for (const user of DEMO_USERS) {
        if (user.email === DEMO_OUTSIDER_EMAIL) continue
        yield* client`
          insert into member (id, organization_id, user_id, role, created_at)
          values (${faker.string.uuid()}, ${organizationId}, ${userIds[user.email]}, ${user.role}, ${now})
        `
      }
      const teamIds = {} as Record<DemoTeamKey, string>
      for (const team of DEMO_TEAMS) {
        const teamId = faker.string.uuid()
        teamIds[team.key] = teamId
        const memberCount = DEMO_USERS.filter((user) => user.team === team.key).length
        yield* client`
          insert into team (id, name, member_count, organization_id, created_at, updated_at)
          values (${teamId}, ${team.name}, ${memberCount}, ${organizationId}, ${now}, ${now})
        `
      }
      for (const user of DEMO_USERS) {
        if (user.team === undefined) continue
        yield* client`
          insert into team_member (id, team_id, user_id, created_at)
          values (${faker.string.uuid()}, ${teamIds[user.team]}, ${userIds[user.email]}, ${now})
        `
      }
      const ownerId = userIds[DEMO_OWNER_EMAIL]
      yield* client`
        insert into invitation (id, organization_id, email, role, status, expires_at, created_at, inviter_id)
        values (
          ${faker.string.uuid()},
          ${organizationId},
          ${DEMO_INVITATION.email},
          ${DEMO_INVITATION.role},
          ${"pending"},
          ${new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)},
          ${now},
          ${ownerId}
        )
      `
      return {
        organizationId,
        ownerId,
        userIds,
        teamIds,
      } satisfies DemoIdentity
    }),
  )
})
