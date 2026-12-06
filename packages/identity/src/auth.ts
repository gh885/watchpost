import { betterAuth } from "better-auth"
import type { BetterAuthOptions } from "better-auth"
import { organization } from "better-auth/plugins"
import type { SocialProvider } from "@watchpost/interfaces"
import { Redacted } from "effect"
import { orgAccess, orgRoles } from "./access.ts"

export type SocialProviderConfig = {
  readonly clientId: string
  readonly clientSecret: Redacted.Redacted<string>
}

export type SocialProviders = {
  readonly google?: SocialProviderConfig
  readonly github?: SocialProviderConfig
}

export type AuthConfig = {
  readonly secret: Redacted.Redacted<string>
  readonly baseUrl: string
  readonly trustedOrigins: ReadonlyArray<string>
  readonly consoleUrl?: string
  readonly socialProviders?: SocialProviders
  readonly notifyPasswordReset?: (input: { readonly email: string; readonly url: string }) => void
}

const socialProviders = (providers: SocialProviders | undefined) =>
  providers === undefined
    ? undefined
    : Object.fromEntries(
        Object.entries(providers)
          .filter(([, provider]) => provider !== undefined)
          .map(([name, provider]) => [
            name,
            {
              clientId: provider.clientId,
              clientSecret: Redacted.value(provider.clientSecret),
            },
          ]),
      )

export const configuredProviders = (providers: SocialProviders | undefined) =>
  Object.entries(providers ?? {})
    .filter(([, provider]) => provider !== undefined)
    .map(([name]) => name as SocialProvider)

export const authOptions = (config: AuthConfig) =>
  ({
    secret: Redacted.value(config.secret),
    baseURL: config.baseUrl,
    trustedOrigins: [...config.trustedOrigins],
    emailAndPassword: {
      enabled: true,
      resetPasswordTokenExpiresIn: 60 * 60,
      sendResetPassword: async ({ user, token }) =>
        config.notifyPasswordReset?.({
          email: user.email,
          url: `${config.consoleUrl ?? config.baseUrl}/reset-password?token=${encodeURIComponent(token)}`,
        }),
    },
    socialProviders: socialProviders(config.socialProviders),
    advanced: { database: { generateId: "uuid" } },
    plugins: [
      organization({
        ac: orgAccess,
        roles: orgRoles,
        teams: { enabled: true, allowRemovingAllTeams: false },
      }),
    ],
  }) satisfies BetterAuthOptions

export const createAuth = (database: BetterAuthOptions["database"], config: AuthConfig) =>
  betterAuth({ ...authOptions(config), database })
