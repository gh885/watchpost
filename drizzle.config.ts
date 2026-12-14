import { join } from "node:path"

import { loadEnvFile, secretValue } from "@watchpost/config/tooling"
import { defineConfig } from "drizzle-kit"

loadEnvFile(join(import.meta.dirname, ".env"))

const hasDatabaseUrl =
  (process.env.DATABASE_URL_FILE ?? "") !== "" || (process.env.DATABASE_URL ?? "") !== ""

export default defineConfig({
  dialect: "postgresql",
  schema: [
    "./packages/identity/src/postgres/schema.ts",
    "./packages/projects/src/postgres/schema.ts",
    "./packages/eventstore/src/postgres/schema.ts",
    "./packages/eventstore/src/postgres/node-schema.ts",
    "./packages/issues/src/postgres/schema.ts",
    "./packages/issues/src/postgres/action-schema.ts",
    "./packages/alerts/src/postgres/schema.ts",
    "./packages/inbox/src/postgres/schema.ts",
    "./packages/inbox/src/postgres/outcome-schema.ts",
    "./packages/artifacts/src/postgres/schema.ts",
    "./packages/releases/src/postgres/schema.ts",
  ],
  out: "./drizzle",
  migrations: { table: "__drizzle_migrations" },
  ...(hasDatabaseUrl ? { dbCredentials: { url: secretValue("DATABASE_URL") } } : {}),
})
