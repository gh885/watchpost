import type { SavedIssueViewInput } from "@watchpost/contract"
import { IssueStore } from "@watchpost/issues/service"
import { Effect, Option } from "effect"

import { DEMO_MANAGER_EMAIL, DEMO_MEMBER_A_EMAIL, DEMO_OWNER, type DemoEmail } from "../scenario.ts"
import type { DemoProjectSeed } from "./events.ts"
import type { DemoIdentity } from "./identity.ts"

type SavedViewSpec = {
  readonly ownerEmail: DemoEmail
  readonly input: SavedIssueViewInput
}

const SAVED_VIEW_SPECS: readonly SavedViewSpec[] = [
  {
    ownerEmail: DEMO_OWNER.email,
    input: {
      name: "Production errors",
      query: "level:error",
      sort: Option.some("lastSeen"),
      range: Option.some("7d"),
      environment: Option.some("production"),
      status: Option.some("unresolved"),
      view: Option.some("errors"),
      trend: Option.some("24h"),
      start: Option.none(),
      end: Option.none(),
    },
  },
  {
    ownerEmail: DEMO_MANAGER_EMAIL,
    input: {
      name: "Frequent unresolved",
      query: "is:unresolved",
      sort: Option.some("events"),
      range: Option.some("14d"),
      environment: Option.none(),
      status: Option.some("unresolved"),
      view: Option.some("feed"),
      trend: Option.some("14d"),
      start: Option.none(),
      end: Option.none(),
    },
  },
  {
    ownerEmail: DEMO_MEMBER_A_EMAIL,
    input: {
      name: "Recent warnings",
      query: "level:warning",
      sort: Option.some("age"),
      range: Option.some("30d"),
      environment: Option.none(),
      status: Option.some("all"),
      view: Option.some("warnings"),
      trend: Option.some("auto"),
      start: Option.none(),
      end: Option.none(),
    },
  },
]

const requireUserId = (identity: DemoIdentity, email: DemoEmail) => {
  const userId = identity.userIds.get(email)
  return userId === undefined
    ? Effect.die(new Error(`缺少演示用户: ${email}`))
    : Effect.succeed(userId)
}

export const seedSavedViews = Effect.fn("demo.seedSavedViews")(function* (
  identity: DemoIdentity,
  projectSeeds: readonly DemoProjectSeed[],
) {
  const store = yield* IssueStore
  let total = 0
  for (const seed of projectSeeds) {
    for (const spec of SAVED_VIEW_SPECS) {
      const ownerId = yield* requireUserId(identity, spec.ownerEmail)
      yield* store.createView(seed.projectId, ownerId, spec.input)
      total += 1
    }
  }
  return total
})
