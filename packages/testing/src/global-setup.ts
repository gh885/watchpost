import { Effect } from "effect"

import { cleanupTestDatabases, prepareTemplateDatabase } from "./postgres.ts"

export const setup = async () => {
  await Effect.runPromise(prepareTemplateDatabase())
}

export const teardown = async () => {
  await Effect.runPromise(cleanupTestDatabases())
}
