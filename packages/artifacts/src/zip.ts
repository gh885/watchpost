import { Result } from "effect"
import { unzipSync } from "fflate"

export type ZipEntry = {
  readonly path: string
  readonly uncompressedSize: number
}

export type ZipReadError = "invalid_zip" | "missing_entry"

export type ZipArchive = {
  readonly entries: readonly ZipEntry[]
  readonly read: (path: string) => Result.Result<Uint8Array, ZipReadError>
}

export const openZip = (bytes: Uint8Array): Result.Result<ZipArchive, "invalid_zip"> => {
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

  const available = new Set(entries.map((entry) => entry.path))
  const extracted = new Map<string, Uint8Array>()

  const read = (path: string): Result.Result<Uint8Array, ZipReadError> => {
    const cached = extracted.get(path)
    if (cached !== undefined) return Result.succeed(cached)
    if (!available.has(path)) return Result.fail("missing_entry")
    try {
      const files = unzipSync(bytes, { filter: (file) => file.name === path })
      const content = files[path]
      if (content === undefined) return Result.fail("missing_entry")
      extracted.set(path, content)
      return Result.succeed(content)
    } catch {
      return Result.fail("invalid_zip")
    }
  }

  return Result.succeed({ entries, read })
}
