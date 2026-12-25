import { bindAuth, sessionCookieHeaders } from "@watchpost/identity/db"
import { atDatabase } from "@watchpost/postgres"
import { Effect, Option, type Redacted } from "effect"

import {
  DEMO_INVITATION,
  DEMO_ORG,
  DEMO_OUTSIDER_EMAIL,
  DEMO_OWNER,
  DEMO_TEAMS,
  DEMO_USERS,
  type DemoEmail,
  type DemoTeamKey,
} from "../scenario.ts"

export type SeedAuthConfig = {
  readonly secret: Redacted.Redacted
  readonly baseUrl: string
  readonly trustedOrigins: readonly string[]
}

export type DemoIdentity = {
  readonly organizationId: string
  readonly ownerId: string
  readonly userIds: ReadonlyMap<DemoEmail, string>
  readonly teamIds: ReadonlyMap<DemoTeamKey, string>
}

export const seedDemoIdentity = Effect.fn("demo.seedIdentity")(function* (auth: SeedAuthConfig) {
  const bound = yield* bindAuth({
    secret: auth.secret,
    baseUrl: auth.baseUrl,
    trustedOrigins: [...auth.trustedOrigins],
  })

  const signUp = Effect.fn("demo.signUp")(function* (user: (typeof DEMO_USERS)[number]) {
    const response = yield* bound
      .use((api) =>
        api.signUpEmail({
          body: { email: user.email, name: user.name, password: user.password },
          asResponse: true,
        }),
      )
      .pipe(atDatabase)
    const headers = sessionCookieHeaders(response)
    if (Option.isNone(headers)) {
      return yield* Effect.die(new Error(`注册未返回会话 cookie: ${user.email}`))
    }
    const session = yield* bound
      .use((api) => api.getSession({ headers: headers.value }))
      .pipe(atDatabase)
    if (session === null) return yield* Effect.die(new Error(`注册后未建立会话: ${user.email}`))
    return { userId: session.user.id, headers: headers.value }
  })

  const owner = yield* signUp(DEMO_OWNER)
  const organization = yield* bound
    .use((api) =>
      api.createOrganization({
        body: { name: DEMO_ORG.name, slug: DEMO_ORG.slug },
        headers: owner.headers,
      }),
    )
    .pipe(atDatabase)
  const organizationId = organization.id

  const teamIds = new Map<DemoTeamKey, string>()
  for (const team of DEMO_TEAMS) {
    const created = yield* bound
      .use((api) =>
        api.createTeam({
          body: { name: team.name, organizationId },
          headers: owner.headers,
        }),
      )
      .pipe(atDatabase)
    teamIds.set(team.key, created.id)
  }

  const requireTeamId = (key: DemoTeamKey) => {
    const teamId = teamIds.get(key)
    return teamId === undefined
      ? Effect.die(new Error(`缺少演示团队: ${key}`))
      : Effect.succeed(teamId)
  }

  const ownerTeamId = yield* requireTeamId(DEMO_OWNER.team)
  yield* bound
    .use((api) =>
      api.addTeamMember({
        body: { teamId: ownerTeamId, userId: owner.userId, organizationId },
        headers: owner.headers,
      }),
    )
    .pipe(atDatabase)

  const userIds = new Map<DemoEmail, string>()
  userIds.set(DEMO_OWNER.email, owner.userId)
  for (const user of DEMO_USERS) {
    if (user.email === DEMO_OWNER.email) continue
    const account = yield* signUp(user)
    userIds.set(user.email, account.userId)
    if (user.email === DEMO_OUTSIDER_EMAIL) continue
    const teamId = user.team === undefined ? undefined : yield* requireTeamId(user.team)
    const invitation = yield* bound
      .use((api) =>
        api.createInvitation({
          body: {
            email: user.email,
            role: user.role,
            organizationId,
            ...(teamId === undefined ? {} : { teamId }),
          },
          headers: owner.headers,
        }),
      )
      .pipe(atDatabase)
    yield* bound
      .use((api) =>
        api.acceptInvitation({
          body: { invitationId: invitation.id },
          headers: account.headers,
        }),
      )
      .pipe(atDatabase)
  }

  yield* bound
    .use((api) =>
      api.createInvitation({
        body: {
          email: DEMO_INVITATION.email,
          role: DEMO_INVITATION.role,
          organizationId,
        },
        headers: owner.headers,
      }),
    )
    .pipe(atDatabase)

  return { organizationId, ownerId: owner.userId, userIds, teamIds }
})
