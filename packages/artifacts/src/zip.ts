import { unzipSync } from "fflate"

export type ZipEntry = {
  readonly path: string
  readonly uncompressedSize: number
}

export const readZipEntries = (bytes: Uint8Array): readonly ZipEntry[] => {
  const entries: ZipEntry[] = []
  try {
    unzipSync(bytes, {
      filter: (file) => {
        entries.push({ path: file.name, uncompressedSize: file.originalSize })
        return false
      },
    })
  } catch {
    return []
  }
  return entries
}

export const readZipFile = (bytes: Uint8Array, path: string): Uint8Array | null => {
  try {
    const files = unzipSync(bytes, { filter: (file) => file.name === path })
    return files[path] ?? null
  } catch {
    return null
  }
}
