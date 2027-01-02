import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"

import { DEMO_ORG, DEMO_PROJECTS, DEMO_USERS } from "./scenario.ts"

const decodeRows = <S extends Schema.Top>(schema: S) =>
  Schema.decodeUnknownEffect(Schema.Array(schema))

const decodeIdRows = decodeRows(Schema.Struct({ id: Schema.String }))
const decodeProjectOwnerRows = decodeRows(
  Schema.Struct({ id: Schema.String, organizationId: Schema.String }),
)
const decodeProjectTables = decodeRows(Schema.Struct({ tableName: Schema.String }))

const tableOrder = (table: string): number => {
  if (table === "group_hashes") return 0
  if (table === "issues") return 2
  return 1
}

export const cleanupDemoData = Effect.fn("demo.cleanup")(function* () {
  const client = yield* SqlClient.SqlClient
  yield* client.withTransaction(
    Effect.gen(function* () {
      const organizations =
        yield* client`select id from organization where slug = ${DEMO_ORG.slug}`.pipe(
          Effect.flatMap(decodeIdRows),
        )
      const organizationIds = new Set(organizations.map((organization) => organization.id))
      const targetProjectIds = new Set<string>()
      for (const organization of organizations) {
        const projects =
          yield* client`select id from projects where organization_id = ${organization.id}`.pipe(
            Effect.flatMap(decodeIdRows),
          )
        for (const project of projects) targetProjectIds.add(project.id)
      }
      for (const project of DEMO_PROJECTS) {
        const [owner] =
          yield* client`select id, organization_id as "organizationId" from projects where id = ${project.id}`.pipe(
            Effect.flatMap(decodeProjectOwnerRows),
          )
        if (owner === undefined || organizationIds.has(owner.organizationId)) {
          targetProjectIds.add(project.id)
        }
      }

      const projectTables =
        yield* client`select table_name as "tableName" from information_schema.columns where table_schema = 'public' and column_name = 'project_id'`.pipe(
          Effect.flatMap(decodeProjectTables),
        )
      const tables = projectTables
        .map((row) => row.tableName)
        .toSorted(
          (left, right) => tableOrder(left) - tableOrder(right) || left.localeCompare(right),
        )

      for (const table of tables) {
        if (table === "alert_rules" || table === "alert_hits") continue
        for (const projectId of targetProjectIds) {
          yield* client`delete from ${client(table)} where project_id = ${projectId}`
        }
      }
      for (const projectId of targetProjectIds) {
        yield* client`delete from notification_outbox where rule_id in (select id from alert_rules where project_id = ${projectId}) or hit_id in (select id from alert_hits where project_id = ${projectId})`
      }
      for (const table of tables) {
        if (table !== "alert_rules" && table !== "alert_hits") continue
        for (const projectId of targetProjectIds) {
          yield* client`delete from ${client(table)} where project_id = ${projectId}`
        }
      }
      for (const projectId of targetProjectIds) {
        yield* client`delete from projects where id = ${projectId}`
      }
      for (const organization of organizations) {
        yield* client`delete from releases where organization_id = ${organization.id}`
        yield* client`delete from commits where organization_id = ${organization.id}`
        yield* client`delete from organization where id = ${organization.id}`
      }
      for (const user of DEMO_USERS) {
        yield* client`delete from "user" where email = ${user.email}`
      }
    }),
  )
})
