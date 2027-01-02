import { provisionProject } from "@watchpost/projects/db"
import { OrganizationIdSchema, ProjectIdSchema, SlugSchema, TeamIdSchema } from "@watchpost/wire"
import { Effect, Option, Schema } from "effect"

import { DEMO_PROJECTS } from "../scenario.ts"
import type { DemoIdentity } from "./identity.ts"

const decodeOrganizationId = Schema.decodeUnknownEffect(OrganizationIdSchema)
const decodeProjectId = Schema.decodeUnknownEffect(ProjectIdSchema)
const decodeSlug = Schema.decodeUnknownEffect(SlugSchema)
const decodeTeamId = Schema.decodeUnknownEffect(TeamIdSchema)

export const seedDemoProjects = Effect.fn("demo.seedProjects")(function* (identity: DemoIdentity) {
  const organizationId = yield* decodeOrganizationId(identity.organizationId).pipe(Effect.orDie)
  const requireTeamId = (key: (typeof DEMO_PROJECTS)[number]["team"]) => {
    const teamId = identity.teamIds.get(key)
    return teamId === undefined
      ? Effect.die(new Error(`缺少演示团队: ${key}`))
      : Effect.succeed(teamId)
  }
  for (const project of DEMO_PROJECTS) {
    const team = yield* requireTeamId(project.team)
    const projectId = yield* decodeProjectId(project.id).pipe(Effect.orDie)
    const slug = yield* decodeSlug(project.slug).pipe(Effect.orDie)
    const teamId = yield* decodeTeamId(team).pipe(Effect.orDie)
    yield* provisionProject({
      projectId,
      organizationId,
      slug,
      teamIds: [teamId],
      platform: Option.some(project.platform),
      projectRoot: Option.none(),
    })
  }
})
