import { secretValue, loadEnvFile } from "@watchpost/config/tooling"
import { defineConfig } from "drizzle-kit"
import { join } from "node:path"

loadEnvFile(join(import.meta.dirname, "..", "..", ".env"))

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/postgres/schema.ts",
  out: "./drizzle",
  migrations: {
    table: "__drizzle_migrations_identity",
  },
  dbCredentials: {
    url: secretValue("DATABASE_URL"),
  },
})
