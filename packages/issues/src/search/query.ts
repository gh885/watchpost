export type SearchToken =
  | { type: "filter"; key: string; value: string; negated: boolean }
  | { type: "text"; value: string; negated: boolean }

const FILTER_TOKEN_PATTERN = /^(-?)([A-Za-z][A-Za-z0-9_.]*):(.+)$/

function splitChunks(query: string): string[] {
  const chunks: string[] = []
  let current = ""
  let inQuotes = false
  for (let index = 0; index < query.length; index += 1) {
    const char = query.charAt(index)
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

const unquote = (value: string): string =>
  value.length >= 2 && value.startsWith('"') && value.endsWith('"')
    ? value.slice(1, -1).replace(/\\"/g, '"')
    : value

export function tokenizeSearchQuery(
  query: string,
  options?: { readonly negateText?: boolean },
): SearchToken[] {
  const negateText = options?.negateText ?? true
  const tokens: SearchToken[] = []
  for (const chunk of splitChunks(query)) {
    const match = FILTER_TOKEN_PATTERN.exec(chunk)
    if (match) {
      const value = unquote(match[3] ?? "")
      if (value !== "") {
        tokens.push({ type: "filter", key: match[2] ?? "", value, negated: match[1] === "-" })
      }
      continue
    }
    const negated = negateText && chunk.startsWith("-") && chunk.length > 1
    const value = unquote(negated ? chunk.slice(1) : chunk)
    if (value !== "") tokens.push({ type: "text", value, negated })
  }
  return tokens
}
