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

const config = defineConfig({
  dialect: "postgresql",
  schema: "./packages/*/src/**/schema.ts",
  out: "./drizzle",
  migrations: { table: "__drizzle_migrations" },
})

export default hasDatabaseUrl
  ? defineConfig({ ...config, dbCredentials: { url: secretValue("DATABASE_URL") } })
  : config
