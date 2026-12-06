import { existsSync } from "node:fs"
import { join } from "node:path"
import { defineConfig } from "drizzle-kit"

const envFile = join(import.meta.dirname, "..", "..", ".env")

if (existsSync(envFile)) process.loadEnvFile(envFile)

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/postgres/schema.ts",
  out: "./drizzle",
  migrations: {
    table: "__drizzle_migrations_identity",
  },
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "postgres://watchpost:watchpost@localhost:5432/watchpost",
  },
})
