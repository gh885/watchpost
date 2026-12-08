import { existsSync, readFileSync } from "node:fs"

export const loadEnvFile = (path: string): void => {
  if (existsSync(path)) process.loadEnvFile(path)
}

export const secretValue = (name: string): string => {
  const file = process.env[`${name}_FILE`]
  const value =
    file !== undefined && file !== "" ? readFileSync(file, "utf8").trim() : process.env[name]
  if (value === undefined || value === "") {
    throw new Error(`${name} 未设置：请在根目录 .env 中配置，或通过 ${name}_FILE 指向密钥文件`)
  }
  return value
}
