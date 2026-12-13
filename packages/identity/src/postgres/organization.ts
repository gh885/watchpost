import { Db, atDatabase, atDecode } from "@watchpost/postgres"
import { OrganizationIdSchema } from "@watchpost/projects/model"
import { eq, or } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"

import { OrganizationRefSchema, OrganizationStore } from "../organization.ts"
import { organizations } from "./schema.ts"

const decodeRef = Schema.decodeEffect(OrganizationRefSchema)

export const organizationStore = Layer.effect(
  OrganizationStore,
  Effect.gen(function* () {
    const db = yield* Db
    return OrganizationStore.of({
      resolve: Effect.fn("OrganizationStore.resolve")(function* (reference) {
        const asId = Schema.decodeOption(OrganizationIdSchema)(reference)
        const rows = yield* db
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
          .pipe(atDatabase)
        const row = rows[0]
        if (row === undefined) return Option.none()
        return Option.some(yield* decodeRef(row).pipe(atDecode))
      }),
    })
  }),
)
