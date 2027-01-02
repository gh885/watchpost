import { type events } from "@watchpost/eventstore/db"
import { inOrEq, whenSome } from "@watchpost/postgres"
import { and, eq, type SQL } from "drizzle-orm"
import type { Option } from "effect"

import type { issueOccurrences } from "./schema.ts"

export type FactSource = typeof events | typeof issueOccurrences
export type FactScope = (source: FactSource) => SQL | undefined

export const factScope =
  (environments: readonly string[], release: Option.Option<string>): FactScope =>
  (source) =>
    and(
      environments.length > 0 ? inOrEq(source.environment, environments) : undefined,
      whenSome(release, (version) => eq(source.release, version)),
    )
