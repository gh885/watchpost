import { NodeFileSystem } from "@effect/platform-node"
import { cleanupTestDatabases, prepareTemplateDatabase } from "@watchpost/testing/postgres"
import { Effect } from "effect"

import { buildConsoleDist, removeConsoleDist } from "./console-dist.ts"

export default async function globalSetup() {
  await Promise.all([
    Effect.runPromise(prepareTemplateDatabase().pipe(Effect.provide(NodeFileSystem.layer))),
    buildConsoleDist(),
  ])
  return async () => {
    await Promise.all([
      Effect.runPromise(cleanupTestDatabases().pipe(Effect.provide(NodeFileSystem.layer))),
      removeConsoleDist(),
    ])
  }
}
