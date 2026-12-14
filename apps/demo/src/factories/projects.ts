import { faker } from "@faker-js/faker"
import { Effect } from "effect"
import { SqlClient } from "effect/sql"

import { DEMO_PROJECTS } from "../scenario.ts"
import type { DemoIdentity } from "./identity.ts"

export const seedDemoProjects = Effect.fn("demo.seedProjects")(function* (identity: DemoIdentity) {
  const client = yield* SqlClient.SqlClient
  yield* client.withTransaction(
    Effect.gen(function* () {
      for (const project of DEMO_PROJECTS) {
        yield* client`
          insert into projects (id, organization_id, slug, enabled, config_revision, project_root, platform)
          values (${project.id}, ${identity.organizationId}, ${project.slug}, ${true}, ${1}, ${null}, ${project.platform})
        `
        yield* client`
          insert into project_keys (public_key, project_id, enabled)
          values (${faker.string.hexadecimal({ length: 32, casing: "lower", prefix: "" })}, ${project.id}, ${true})
        `
        yield* client`
          insert into project_teams (project_id, team_id)
          values (${project.id}, ${identity.teamIds[project.team]})
        `
      }
    }),
  )
})
