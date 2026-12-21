import { betterAuth, type BetterAuthOptions, type DBAdapter } from "better-auth"
import { organization } from "better-auth/plugins"
import { Option, Redacted } from "effect"

import { orgAccess, orgRoles } from "../access/roles.ts"
import { SOCIAL_PROVIDER_VALUES, type SocialProvider } from "../index.ts"

export type SocialProviderConfig = {
  readonly clientId: string
  readonly clientSecret: Redacted.Redacted
}

export type SocialProviders = {
  readonly google?: SocialProviderConfig
  readonly github?: SocialProviderConfig
}

export type AuthConfig = {
  readonly secret: Redacted.Redacted
  readonly baseUrl: string
  readonly trustedOrigins: readonly string[]
  readonly consoleUrl?: string
  readonly allowSignup?: boolean
  readonly socialProviders?: SocialProviders
  readonly notifyPasswordReset?: (input: { readonly email: string; readonly url: string }) => void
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
): readonly SocialProvider[] =>
  SOCIAL_PROVIDER_VALUES.filter((name) => Option.getOrUndefined(providers)?.[name] !== undefined)

export const authOptions = (config: AuthConfig) =>
  ({
    secret: Redacted.value(config.secret),
    baseURL: config.baseUrl,
    trustedOrigins: [...config.trustedOrigins],
    emailAndPassword: {
      enabled: true,
      disableSignUp: config.allowSignup === false,
      resetPasswordTokenExpiresIn: 60 * 60,
      sendResetPassword: ({ user, token }) =>
        Promise.resolve(
          config.notifyPasswordReset?.({
            email: user.email,
            url: `${config.consoleUrl ?? config.baseUrl}/reset-password?token=${encodeURIComponent(token)}`,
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
