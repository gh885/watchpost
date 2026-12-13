import { inflateRawSync } from "node:zlib"

const END_OF_CENTRAL_DIRECTORY = 0x06054b50

const CENTRAL_DIRECTORY_ENTRY = 0x02014b50

const LOCAL_FILE_HEADER = 0x04034b50

const STORED = 0

const DEFLATED = 8

const END_RECORD_BYTES = 22

const MAX_COMMENT_BYTES = 65_535

export type ZipEntry = {
  readonly path: string
  readonly method: number
  readonly compressedSize: number
  readonly uncompressedSize: number
  readonly headerOffset: number
}

const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)

const text = (bytes: Uint8Array, start: number, length: number) =>
  new TextDecoder("utf-8").decode(bytes.subarray(start, start + length))

const findEndRecord = (bytes: Uint8Array): number => {
  const data = view(bytes)
  const lowest = Math.max(0, bytes.length - END_RECORD_BYTES - MAX_COMMENT_BYTES)
  for (let offset = bytes.length - END_RECORD_BYTES; offset >= lowest; offset -= 1) {
    if (data.getUint32(offset, true) === END_OF_CENTRAL_DIRECTORY) return offset
  }
  return -1
}

export const readZipEntries = (bytes: Uint8Array): readonly ZipEntry[] => {
  const end = findEndRecord(bytes)
  if (end < 0) return []
  const data = view(bytes)
  const count = data.getUint16(end + 10, true)
  let offset = data.getUint32(end + 16, true)
  const entries: ZipEntry[] = []
  for (let index = 0; index < count; index += 1) {
    if (offset + 46 > bytes.length) return entries
    if (data.getUint32(offset, true) !== CENTRAL_DIRECTORY_ENTRY) return entries
    const method = data.getUint16(offset + 10, true)
    const compressedSize = data.getUint32(offset + 20, true)
    const uncompressedSize = data.getUint32(offset + 24, true)
    const nameLength = data.getUint16(offset + 28, true)
    const extraLength = data.getUint16(offset + 30, true)
    const commentLength = data.getUint16(offset + 32, true)
    const headerOffset = data.getUint32(offset + 42, true)
    entries.push({
      path: text(bytes, offset + 46, nameLength),
      method,
      compressedSize,
      uncompressedSize,
      headerOffset,
    })
    offset += 46 + nameLength + extraLength + commentLength
  }
  return entries
}

export const readZipFile = (bytes: Uint8Array, entry: ZipEntry): Uint8Array | null => {
  const data = view(bytes)
  if (entry.headerOffset + 30 > bytes.length) return null
  if (data.getUint32(entry.headerOffset, true) !== LOCAL_FILE_HEADER) return null
  const nameLength = data.getUint16(entry.headerOffset + 26, true)
  const extraLength = data.getUint16(entry.headerOffset + 28, true)
  const start = entry.headerOffset + 30 + nameLength + extraLength
  const end = start + entry.compressedSize
  if (end > bytes.length) return null
  const body = bytes.subarray(start, end)
  if (entry.method === STORED) return body
  if (entry.method !== DEFLATED) return null
  return inflateRawSync(body)
}
