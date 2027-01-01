import { NodeFileSystem } from "@effect/platform-node"
import { Effect } from "effect"

import { cleanupTestDatabases, prepareTemplateDatabase } from "./test-database.ts"

export const setup = async () => {
  await Effect.runPromise(prepareTemplateDatabase().pipe(Effect.provide(NodeFileSystem.layer)))
}

export const teardown = async () => {
  await Effect.runPromise(cleanupTestDatabases().pipe(Effect.provide(NodeFileSystem.layer)))
}
