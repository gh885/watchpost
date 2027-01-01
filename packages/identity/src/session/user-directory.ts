import { Db, atDatabase } from "@watchpost/postgres"
import { eq } from "drizzle-orm"
import { Effect, Option } from "effect"

import { users } from "./schema.ts"

export const userEmail = Effect.fn("identity.userEmail")(function* (userId: string) {
  const db = yield* Db
  const [row] = yield* db
    .select({ email: users.email })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)
    .pipe(atDatabase)
  return row === undefined ? Option.none<string>() : Option.some(row.email)
})
