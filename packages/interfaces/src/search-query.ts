export type SearchToken =
  | { type: "filter"; key: string; value: string; negated: boolean }
  | { type: "text"; value: string; negated: boolean }

const FILTER_TOKEN_PATTERN = /^(-?)([A-Za-z][A-Za-z0-9_.]*):(.+)$/

function splitChunks(query: string): string[] {
  const chunks: string[] = []
  let current = ""
  let inQuotes = false
  for (let index = 0; index < query.length; index += 1) {
    const char = query[index] as string
    if (inQuotes && char === "\\" && query[index + 1] === '"') {
      current += `\\"`
      index += 1
    } else if (char === '"') {
      inQuotes = !inQuotes
      current += char
    } else if (!inQuotes && /\s/.test(char)) {
      if (current !== "") chunks.push(current)
      current = ""
    } else {
      current += char
    }
  }
  if (current !== "") chunks.push(current)
  return chunks
}

function unquote(value: string): string {
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1).replace(/\\"/g, '"')
  }
  return value
}

export function tokenizeSearchQuery(query: string): SearchToken[] {
  const tokens: SearchToken[] = []
  for (const chunk of splitChunks(query)) {
    const match = FILTER_TOKEN_PATTERN.exec(chunk)
    if (match) {
      const value = unquote(match[3] as string)
      if (value !== "") {
        tokens.push({
          type: "filter",
          key: match[2] as string,
          value,
          negated: match[1] === "-",
        })
      }
      continue
    }
    if (chunk.startsWith("-") && chunk.length > 1) {
      const value = unquote(chunk.slice(1))
      if (value !== "") tokens.push({ type: "text", value, negated: true })
    } else {
      const value = unquote(chunk)
      if (value !== "") tokens.push({ type: "text", value, negated: false })
    }
  }
  return tokens
}
