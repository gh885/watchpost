import { Config, Effect, Option, Redacted } from "effect"
import { FileSystem } from "effect/FileSystem"

const readSecretFile = (path: string) =>
  Effect.flatMap(FileSystem, (fs) => fs.readFileString(path)).pipe(
    Effect.map((content) => Redacted.make(content.trim())),
    Effect.orDie,
  )

export const secret = (
  name: string,
): Effect.Effect<Redacted.Redacted<string>, Config.ConfigError, FileSystem> =>
  Config.String(`${name}_FILE`).pipe(
    Config.option,
    Effect.flatMap((path) =>
      Option.match(path, {
        onNone: () => Config.Redacted(name),
        onSome: readSecretFile,
      }),
    ),
  )
