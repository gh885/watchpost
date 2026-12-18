import { join } from "node:path"

import { loadEnvFile, secretValue } from "@watchpost/config/tooling"
import { defineConfig } from "drizzle-kit"

loadEnvFile(join(import.meta.dirname, ".env"))

const hasDatabaseUrl =
  (process.env.DATABASE_URL_FILE ?? "") !== "" || (process.env.DATABASE_URL ?? "") !== ""

export default defineConfig({
  dialect: "postgresql",
  schema: [
    "./packages/identity/src/db/schema.ts",
    "./packages/projects/src/db/schema.ts",
    "./packages/eventstore/src/db/schema.ts",
    "./packages/issues/src/db/schema.ts",
    "./packages/alerts/src/db/schema.ts",
    "./packages/inbox/src/db/schema.ts",
    "./packages/artifacts/src/db/schema.ts",
    "./packages/releases/src/db/schema.ts",
    "./packages/traces/src/db/schema.ts",
  ],
  out: "./drizzle",
  migrations: { table: "__drizzle_migrations" },
  ...(hasDatabaseUrl ? { dbCredentials: { url: secretValue("DATABASE_URL") } } : {}),
})
