import { Result } from "effect"
import { unzipSync } from "fflate"

export type ZipEntry = {
  readonly path: string
  readonly uncompressedSize: number
}

export type ZipReadError = "invalid_zip" | "missing_entry"

export const readZipEntries = (
  bytes: Uint8Array,
): Result.Result<readonly ZipEntry[], "invalid_zip"> => {
  const entries: ZipEntry[] = []
  try {
    unzipSync(bytes, {
      filter: (file) => {
        entries.push({ path: file.name, uncompressedSize: file.originalSize })
        return false
      },
    })
  } catch {
    return Result.fail("invalid_zip")
  }
  return Result.succeed(entries)
}

export const readZipFile = (
  bytes: Uint8Array,
  path: string,
): Result.Result<Uint8Array, ZipReadError> => {
  try {
    const files = unzipSync(bytes, { filter: (file) => file.name === path })
    const content = files[path]
    return content === undefined ? Result.fail("missing_entry") : Result.succeed(content)
  } catch {
    return Result.fail("invalid_zip")
  }
}
