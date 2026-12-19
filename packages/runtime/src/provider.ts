import { resolve } from "node:path"

import { NodeFileSystem } from "@effect/platform-node"
import { ConfigProvider, Effect, FileSystem, Layer, type PlatformError } from "effect"

const workspaceEnvFile = resolve(import.meta.dirname, "../../../.env")

const readSecretFile = (fs: FileSystem.FileSystem, path: string) =>
  fs.readFileString(path).pipe(
    Effect.map((content) => ConfigProvider.makeValue(content.trim())),
    Effect.mapError(
      (cause) =>
        new ConfigProvider.SourceError({
          message: `无法读取密钥文件：${path}`,
          cause,
        }),
    ),
  )

const secretFiles = (
  base: ConfigProvider.ConfigProvider,
): Effect.Effect<ConfigProvider.ConfigProvider, never, FileSystem.FileSystem> =>
  Effect.map(FileSystem.FileSystem, (fs) =>
    ConfigProvider.make((path) =>
      Effect.flatMap(base.load([...path, "FILE"]), (file) =>
        file?._tag === "Value" && file.value !== ""
          ? readSecretFile(fs, file.value)
          : base.load(path),
      ),
    ),
  )

const loadDotEnv = (path: string) =>
  ConfigProvider.fromDotEnv({ path }).pipe(
    Effect.catchIf(
      (error) => error.reason._tag === "NotFound",
      () => Effect.succeed(ConfigProvider.fromEnvRecord({})),
    ),
  )

export const configProvider = (
  dotEnvPath: string = workspaceEnvFile,
): Effect.Effect<
  ConfigProvider.ConfigProvider,
  PlatformError.PlatformError,
  FileSystem.FileSystem
> =>
  Effect.gen(function* () {
    const dotenv = yield* loadDotEnv(dotEnvPath)
    return yield* secretFiles(ConfigProvider.orElse(ConfigProvider.fromEnv(), dotenv))
  })

export const configProviderLayer: Layer.Layer<never, PlatformError.PlatformError> = Layer.provide(
  Layer.unwrap(Effect.map(configProvider(), (provider) => ConfigProvider.layer(provider))),
  NodeFileSystem.layer,
)
