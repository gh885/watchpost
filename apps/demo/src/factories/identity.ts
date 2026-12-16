import { faker } from "@faker-js/faker"
import { createAuth } from "@watchpost/identity/db"
import { EffectSqlAdapter } from "better-auth-effect"
import { DateTime, Effect, Record as EffectRecord, Schema, type Redacted } from "effect"
import { SqlClient } from "effect/sql"

import {
  DEMO_INVITATION,
  DEMO_ORG,
  DEMO_OUTSIDER_EMAIL,
  DEMO_OWNER_EMAIL,
  DEMO_TEAMS,
  DEMO_USERS,
  type DemoEmail,
  type DemoTeamKey,
} from "../scenario.ts"

const decodeIdRows = Schema.decodeUnknownEffect(Schema.Array(Schema.Struct({ id: Schema.String })))

const PROJECT_TABLES = [
  "events",
  "group_hashes",
  "issue_activities",
  "issue_action_log",
  "ingest_outcomes",
  "alert_hits",
  "saved_issue_views",
  "issues",
  "project_keys",
  "project_teams",
] as const

const ORG_TABLES = ["invitation", "team", "member"] as const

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
      const orgs = yield* decodeIdRows(
        yield* client`select id from organization where slug = ${DEMO_ORG.slug}`,
      )
      for (const org of orgs) {
        const projects = yield* decodeIdRows(
          yield* client`select id from projects where organization_id = ${org.id}`,
        )
        for (const project of projects) {
          yield* client`delete from alert_rule_states where issue_id in (select id from issues where project_id = ${project.id})`
          for (const table of PROJECT_TABLES)
            yield* client`delete from ${client(table)} where project_id = ${project.id}`
          yield* client`delete from projects where id = ${project.id}`
        }
        yield* client`delete from team_member where team_id in (select id from team where organization_id = ${org.id})`
        for (const table of ORG_TABLES)
          yield* client`delete from ${client(table)} where organization_id = ${org.id}`
        yield* client`delete from organization where id = ${org.id}`
      }
      for (const { email } of DEMO_USERS) yield* client`delete from "user" where email = ${email}`
    }),
  )
})

export const seedDemoIdentity = Effect.fn("demo.seedIdentity")(function* (auth: {
  readonly secret: Redacted.Redacted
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
      const userIds: Record<DemoEmail, string> = EffectRecord.fromEntries(
        yield* Effect.forEach(
          DEMO_USERS,
          ({ email, name, password }) =>
            Effect.provideService(
              bound.use((api) => api.signUpEmail({ body: { email, name, password } })),
              SqlClient.SqlClient,
              client,
            ).pipe(Effect.map((result): [DemoEmail, string] => [email, result.user.id])),
          { concurrency: 1 },
        ),
      )

      const nowInstant = yield* DateTime.now
      const now = DateTime.toDate(nowInstant)
      const organizationId = faker.string.uuid()
      yield* client`insert into organization (id, name, slug, created_at) values (${organizationId}, ${DEMO_ORG.name}, ${DEMO_ORG.slug}, ${now})`
      for (const user of DEMO_USERS) {
        if (user.email === DEMO_OUTSIDER_EMAIL) continue
        yield* client`insert into member (id, organization_id, user_id, role, created_at) values (${faker.string.uuid()}, ${organizationId}, ${userIds[user.email]}, ${user.role}, ${now})`
      }
      const teamIds: Record<DemoTeamKey, string> = EffectRecord.fromEntries(
        yield* Effect.forEach(
          DEMO_TEAMS,
          (team) =>
            Effect.gen(function* () {
              const teamId = faker.string.uuid()
              const count = DEMO_USERS.filter((u) => u.team === team.key).length
              yield* client`insert into team (id, name, member_count, organization_id, created_at, updated_at) values (${teamId}, ${team.name}, ${count}, ${organizationId}, ${now}, ${now})`
              return [team.key, teamId] as [DemoTeamKey, string]
            }),
          { concurrency: 1 },
        ),
      )
      for (const user of DEMO_USERS) {
        if (user.team === undefined) continue
        yield* client`insert into team_member (id, team_id, user_id, created_at) values (${faker.string.uuid()}, ${teamIds[user.team]}, ${userIds[user.email]}, ${now})`
      }
      const ownerId = userIds[DEMO_OWNER_EMAIL]
      const expiresAt = DateTime.toDate(DateTime.add(nowInstant, { days: 7 }))
      yield* client`insert into invitation (id, organization_id, email, role, status, expires_at, created_at, inviter_id) values (${faker.string.uuid()}, ${organizationId}, ${DEMO_INVITATION.email}, ${DEMO_INVITATION.role}, ${"pending"}, ${expiresAt}, ${now}, ${ownerId})`
      return { organizationId, ownerId, userIds, teamIds } satisfies DemoIdentity
    }),
  )
})
