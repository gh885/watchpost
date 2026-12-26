import { AuditLogStore } from "@watchpost/audit/service"
import { api } from "@watchpost/contract"
import { DeniedError } from "@watchpost/failure"
import { roleHasScope } from "@watchpost/identity"
import { MembershipStore, OrganizationStore } from "@watchpost/identity/service"
import { Effect, Option } from "effect"
import { HttpApiBuilder } from "effect/http-api"

import { requireFound } from "../auth/scopes.ts"
import { sessionOf } from "../auth/session.ts"
import { PageSize } from "../http/pagination.ts"

export const auditHandlers = HttpApiBuilder.group(api, "audit", (handlers) =>
  Effect.gen(function* () {
    const audit = yield* AuditLogStore
    const pageSize = yield* PageSize

    return handlers.handleAll({
      listAuditLog: Effect.fn("audit.list")(function* ({ params, query }) {
        const session = yield* sessionOf()
        const organization = yield* requireFound(
          OrganizationStore.use((store) => store.resolve(params.organizationId)),
          "组织不存在",
        )
        const role = yield* MembershipStore.use((store) =>
          store.role(organization.organizationId, session.userId),
        )
        if (Option.isNone(role) || !roleHasScope(role.value, "project:write")) {
          return yield* new DeniedError()
        }
        const page = yield* audit.list(organization.organizationId, {
          limit: query.limit ?? pageSize,
          cursor: Option.fromUndefinedOr(query.cursor),
        })
        return { entries: page.items, nextCursor: page.nextCursor }
      }),
    })
  }),
)
