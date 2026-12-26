import type { CorruptError, UnavailableError } from "@watchpost/failure"
import type { Db } from "@watchpost/postgres"
import type { OrganizationId } from "@watchpost/projects"
import type { Cursor, Page } from "@watchpost/wire"
import { Context, type Effect, type Option } from "effect"

import type { AuditLogEntry, AuditRecordInput } from "./model.ts"

export type AuditError = CorruptError | UnavailableError

export type ListAuditOptions = {
  readonly limit: number
  readonly cursor: Option.Option<Cursor>
}

/** @effect-expect-leaking Db */
export class AuditLogStore extends Context.Service<
  AuditLogStore,
  {
    readonly record: (input: AuditRecordInput) => Effect.Effect<void, AuditError, Db>
    readonly list: (
      organizationId: OrganizationId,
      options: ListAuditOptions,
    ) => Effect.Effect<Page<AuditLogEntry>, AuditError, Db>
  }
>()("watchpost/audit/AuditLogStore") {}
