import {
  DeniedError,
  type CorruptError,
  type InvalidError,
  type NotFoundError,
  type UnauthenticatedError,
  type UnavailableError,
} from "@watchpost/failure"
import type { OrganizationId, ProjectId, TeamId } from "@watchpost/projects"
import { Context, Effect, Layer, type Option } from "effect"

import type {
  AuthScope,
  IssuedUserToken,
  OrgRole,
  OrganizationRef,
  Session,
  TokenAccess,
  UserToken,
} from "./index.ts"

export type MembershipError = CorruptError | UnavailableError

export class MembershipStore extends Context.Service<
  MembershipStore,
  {
    readonly role: (
      organizationId: OrganizationId,
      userId: string,
    ) => Effect.Effect<Option.Option<OrgRole>, MembershipError>
    readonly teams: (
      userId: string,
      teamIds: readonly TeamId[],
    ) => Effect.Effect<ReadonlySet<TeamId>, MembershipError>
    readonly organizationTeams: (
      organizationId: OrganizationId,
    ) => Effect.Effect<ReadonlySet<TeamId>, MembershipError>
  }
>()("watchpost/identity/MembershipStore") {}

export const requireOrganizationTeams = Effect.fn("identity.requireOrganizationTeams")(function* (
  organizationId: OrganizationId,
  teamIds: readonly TeamId[],
): Effect.fn.Return<void, DeniedError | MembershipError, MembershipStore> {
  if (teamIds.length === 0) return yield* Effect.void
  const memberships = yield* MembershipStore
  const allowed = yield* memberships.organizationTeams(organizationId)
  if (!teamIds.every((teamId) => allowed.has(teamId))) {
    return yield* new DeniedError({ detail: "team 不属于该组织" })
  }
  return yield* Effect.void
})

export type OrganizationError = CorruptError | UnavailableError

export class OrganizationStore extends Context.Service<
  OrganizationStore,
  {
    readonly resolve: (
      reference: string,
    ) => Effect.Effect<Option.Option<OrganizationRef>, OrganizationError>
  }
>()("watchpost/identity/OrganizationStore") {}

export type PasswordResetInput = {
  readonly email: string
  readonly url: string
}

export type PasswordResetError = CorruptError | UnavailableError

export class PasswordResetNotifier extends Context.Service<
  PasswordResetNotifier,
  {
    readonly notify: (input: PasswordResetInput) => Effect.Effect<void, PasswordResetError>
  }
>()("watchpost/identity/PasswordResetNotifier") {}

export const passwordResetNotifier = (
  notify: (input: PasswordResetInput) => Effect.Effect<void, PasswordResetError>,
): Layer.Layer<PasswordResetNotifier> => Layer.succeed(PasswordResetNotifier, { notify })

export type IdentityError = CorruptError | UnauthenticatedError | UnavailableError

export class Identity extends Context.Service<
  Identity,
  {
    readonly session: (headers: Headers) => Effect.Effect<Option.Option<Session>, IdentityError>
    readonly handler: (request: Request) => Effect.Effect<Response, IdentityError>
  }
>()("watchpost/identity/Identity") {}

export type TokenError = CorruptError | UnauthenticatedError | UnavailableError

export class TokenStore extends Context.Service<
  TokenStore,
  {
    readonly authorize: (token: string) => Effect.Effect<TokenAccess, TokenError>
  }
>()("watchpost/identity/TokenStore") {}

export type UserTokenError = CorruptError | InvalidError | NotFoundError | UnavailableError

export type CreateUserTokenInput = {
  readonly userId: string
  readonly name: Option.Option<string>
  readonly scopes: readonly AuthScope[]
  readonly projectIds: readonly ProjectId[]
  readonly expiresInDays: Option.Option<number>
}

export class UserTokenStore extends Context.Service<
  UserTokenStore,
  {
    readonly list: (userId: string) => Effect.Effect<readonly UserToken[], UserTokenError>
    readonly create: (input: CreateUserTokenInput) => Effect.Effect<IssuedUserToken, UserTokenError>
    readonly revoke: (userId: string, tokenId: string) => Effect.Effect<boolean, UserTokenError>
  }
>()("watchpost/identity/UserTokenStore") {}
