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

const ZIP_EAGER_UNCOMPRESSED_LIMIT = 33_554_432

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

  const byPath = new Map(entries.map((entry) => [entry.path, entry]))
  const extracted = new Map<string, Uint8Array>()

  const uncompressedTotal = entries.reduce((total, entry) => total + entry.uncompressedSize, 0)
  if (uncompressedTotal <= ZIP_EAGER_UNCOMPRESSED_LIMIT) {
    try {
      const all = unzipSync(bytes)
      for (const [path, content] of Object.entries(all)) extracted.set(path, content)
    } catch {
      return Result.fail("invalid_zip")
    }
  }

  const read = (path: string): Result.Result<Uint8Array, ZipReadError> => {
    const cached = extracted.get(path)
    if (cached !== undefined) return Result.succeed(cached)
    if (!byPath.has(path)) return Result.fail("missing_entry")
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
