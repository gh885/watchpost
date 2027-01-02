import { type CorruptError, type UnavailableError } from "@watchpost/failure"
import { Db, atDatabase, decodeFirst } from "@watchpost/postgres"
import { OrganizationIdSchema } from "@watchpost/wire"
import { or, eq } from "drizzle-orm"
import { Context, Effect, Layer, Option, Schema } from "effect"

import { OrganizationRefSchema, type OrganizationRef } from "./model.ts"
import { organizations } from "./schema.ts"

export type OrganizationError = CorruptError | UnavailableError

const decodeRefFirst = decodeFirst(OrganizationRefSchema)

export class OrganizationStore extends Context.Service<
  OrganizationStore,
  {
    readonly resolve: (
      reference: string,
    ) => Effect.Effect<Option.Option<OrganizationRef>, OrganizationError, Db>
  }
>()("watchpost/identity/OrganizationStore") {
  static readonly layer = Layer.succeed(
    OrganizationStore,
    OrganizationStore.of({
      resolve: Effect.fn("OrganizationStore.resolve")(function* (reference) {
        const asId = Schema.decodeOption(OrganizationIdSchema)(reference)
        const db = yield* Db
        return yield* db
          .select({
            organizationId: organizations.id,
            slug: organizations.slug,
            name: organizations.name,
          })
          .from(organizations)
          .where(
            Option.isSome(asId)
              ? or(eq(organizations.id, asId.value), eq(organizations.slug, reference))
              : eq(organizations.slug, reference),
          )
          .limit(1)
          .pipe(atDatabase, Effect.flatMap(decodeRefFirst))
      }),
    }),
  )
}
