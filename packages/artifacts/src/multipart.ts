export type MultipartPart = {
  readonly name: string | null
  readonly filename: string | null
  readonly content: Uint8Array
}

const boundaryOf = (contentType: string): string | null => {
  const match = /boundary=(?:"([^"]+)"|([^;]+))/u.exec(contentType)
  return match?.[1] ?? match?.[2]?.trim() ?? null
}

const headerValue = (headers: string, name: string): string | null => {
  const match = new RegExp(`(?:^|[;\\s])${name}="([^"]*)"`, "iu").exec(headers)
  return match?.[1] ?? null
}

export const parseMultipart = (body: Uint8Array, contentType: string): readonly MultipartPart[] => {
  const boundary = boundaryOf(contentType)
  if (boundary === null) return []
  const delimiter = Buffer.from(`--${boundary}`)
  const buffer = Buffer.from(body.buffer, body.byteOffset, body.byteLength)
  const parts: MultipartPart[] = []
  let cursor = buffer.indexOf(delimiter)
  while (cursor !== -1) {
    const next = buffer.indexOf(delimiter, cursor + delimiter.length)
    if (next === -1) break
    const chunk = buffer.subarray(cursor + delimiter.length, next)
    const headerEnd = chunk.indexOf("\r\n\r\n")
    if (headerEnd !== -1) {
      const headers = chunk.subarray(0, headerEnd).toString("utf8")
      const content = chunk.subarray(headerEnd + 4, Math.max(headerEnd + 4, chunk.length - 2))
      parts.push({
        name: headerValue(headers, "name"),
        filename: headerValue(headers, "filename"),
        content: new Uint8Array(content),
      })
    }
    cursor = next
  }
  return parts
}
