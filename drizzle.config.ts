import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { defineConfig } from "drizzle-kit"

const envPath = join(import.meta.dirname, ".env")
if (existsSync(envPath)) process.loadEnvFile(envPath)

const secretValue = (name: string): string => {
  const file = process.env[`${name}_FILE`]
  const value =
    file !== undefined && file !== "" ? readFileSync(file, "utf8").trim() : process.env[name]
  if (value === undefined || value === "") {
    throw new Error(`${name} 未设置：请在根目录 .env 中配置，或通过 ${name}_FILE 指向密钥文件`)
  }
  return value
}

const hasDatabaseUrl =
  (process.env.DATABASE_URL_FILE ?? "") !== "" || (process.env.DATABASE_URL ?? "") !== ""

export default defineConfig({
  dialect: "postgresql",
  schema: [
    "./packages/identity/src/db/schema.ts",
    "./packages/audit/src/db/schema.ts",
    "./packages/projects/src/db/schema.ts",
    "./packages/eventstore/src/db/schema.ts",
    "./packages/issues/src/db/schema.ts",
    "./packages/alerts/src/db/schema.ts",
    "./packages/inbox/src/db/schema.ts",
    "./packages/artifacts/src/db/schema.ts",
    "./packages/releases/src/db/schema.ts",
    "./packages/traces/src/db/schema.ts",
    "./packages/monitors/src/db/schema.ts",
  ],
  out: "./drizzle",
  migrations: { table: "__drizzle_migrations" },
  ...(hasDatabaseUrl ? { dbCredentials: { url: secretValue("DATABASE_URL") } } : {}),
})
