import { atDatabase } from "@watchpost/postgres"
import { betterAuth, type BetterAuthOptions, type DBAdapter } from "better-auth"
import { EffectSqlAdapter } from "better-auth-effect"
import { applySetCookies } from "better-auth/cookies"
import { organization } from "better-auth/plugins"
import { Duration, Effect, Option, Redacted } from "effect"

import { orgAccess, orgRoles } from "../access/roles.ts"
import { SOCIAL_PROVIDER_VALUES, type SocialProvider } from "./model.ts"
import type { PasswordResetInput } from "./password-reset-notifier.ts"

export type SocialProviderConfig = {
  readonly clientId: string
  readonly clientSecret: Redacted.Redacted
}

export type SocialProviders = Readonly<Partial<Record<SocialProvider, SocialProviderConfig>>>

export type AuthConfig = {
  readonly secret: Redacted.Redacted
  readonly baseUrl: string
  readonly trustedOrigins: readonly string[]
  readonly consoleUrl?: string
  readonly allowSignup?: boolean
  readonly socialProviders?: SocialProviders
  readonly notifyPasswordReset?: (input: PasswordResetInput) => void
}

const socialProviders = (providers: Option.Option<SocialProviders>) =>
  Option.map(providers, (entries) =>
    Object.fromEntries(
      Object.entries(entries).map(([name, provider]) => [
        name,
        {
          clientId: provider.clientId,
          clientSecret: Redacted.value(provider.clientSecret),
        },
      ]),
    ),
  )

export const configuredProviders = (
  providers: Option.Option<SocialProviders>,
): readonly SocialProvider[] => {
  if (Option.isNone(providers)) return []
  return SOCIAL_PROVIDER_VALUES.filter((name) => providers.value[name] !== undefined)
}

const RESET_PASSWORD_TOKEN_EXPIRES_SECONDS = Duration.toSeconds(Duration.hours(1))

const buildPasswordResetUrl = (baseUrl: string, token: string): string => {
  const base = new URL(baseUrl)
  base.pathname = `${base.pathname.replace(/\/+$/u, "")}/`
  const target = new URL("reset-password", base)
  target.searchParams.set("token", token)
  return target.href
}

const authOptions = (config: AuthConfig) =>
  ({
    secret: Redacted.value(config.secret),
    baseURL: config.baseUrl,
    trustedOrigins: [...config.trustedOrigins],
    emailAndPassword: {
      enabled: true,
      disableSignUp: config.allowSignup === false,
      resetPasswordTokenExpiresIn: RESET_PASSWORD_TOKEN_EXPIRES_SECONDS,
      sendResetPassword: ({ user, token }) =>
        Promise.resolve(
          config.notifyPasswordReset?.({
            email: user.email,
            url: buildPasswordResetUrl(config.consoleUrl ?? config.baseUrl, token),
          }),
        ),
    },
    socialProviders: Option.getOrUndefined(
      socialProviders(Option.fromUndefinedOr(config.socialProviders)),
    ),
    advanced: { database: { generateId: "uuid" } },
    plugins: [
      organization({
        ac: orgAccess,
        roles: orgRoles,
        teams: { enabled: true, allowRemovingAllTeams: false },
      }),
    ],
  }) satisfies BetterAuthOptions

export type AuthDatabase = (options: BetterAuthOptions) => DBAdapter

export const createAuth = (database: AuthDatabase, config: AuthConfig) =>
  betterAuth({ ...authOptions(config), database })

export const bindAuth = Effect.fn("identity.bindAuth")(function* (config: AuthConfig) {
  const database = yield* EffectSqlAdapter.make().pipe(atDatabase)
  return EffectSqlAdapter.bind(createAuth(database, config))
})

export const sessionCookieHeaders = (response: Response): Option.Option<Headers> => {
  const setCookies = response.headers.getSetCookie()
  if (setCookies.length === 0) return Option.none()
  const headers = new Headers()
  applySetCookies(headers, setCookies)
  return headers.has("cookie") ? Option.some(headers) : Option.none()
}
