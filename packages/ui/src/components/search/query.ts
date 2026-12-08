export type SearchToken =
  | { type: "filter"; key: string; value: string; negated: boolean }
  | { type: "text"; value: string }

export interface SearchFilterValueOption {
  value: string
  label?: string
  description?: string
  count?: number
}

export type SearchFilterKeyType = "string" | "date" | "number" | "boolean"

export interface SearchFilterKeyOption {
  key: string
  label?: string
  description?: string
  type?: SearchFilterKeyType
  values?: ReadonlyArray<SearchFilterValueOption>
  getValues?: (search: string) => Promise<ReadonlyArray<SearchFilterValueOption>>
}

export interface SearchFilterKeySection {
  label?: string
  keys: ReadonlyArray<SearchFilterKeyOption>
}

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

function quoteIfNeeded(value: string): string {
  if (value === "" || /[\s"]/.test(value)) {
    return `"${value.replace(/"/g, '\\"')}"`
  }
  return value
}

export function parseSearchQuery(query: string): SearchToken[] {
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
        continue
      }
    }
    const value = unquote(chunk)
    const last = tokens[tokens.length - 1]
    if (last?.type === "text") {
      tokens[tokens.length - 1] = { type: "text", value: `${last.value} ${value}` }
    } else {
      tokens.push({ type: "text", value })
    }
  }
  return tokens
}

export function serializeSearchToken(token: SearchToken): string {
  if (token.type === "text") return quoteIfNeeded(token.value)
  return `${token.negated ? "-" : ""}${token.key}:${quoteIfNeeded(token.value)}`
}

export function serializeSearchQuery(tokens: ReadonlyArray<SearchToken>): string {
  return tokens.map(serializeSearchToken).join(" ")
}

export function findSearchFilterKey(
  sections: ReadonlyArray<SearchFilterKeySection>,
  key: string,
): SearchFilterKeyOption | undefined {
  const wanted = key.toLowerCase()
  for (const section of sections) {
    const found = section.keys.find((option) => option.key.toLowerCase() === wanted)
    if (found) return found
  }
  return undefined
}

export function isSearchTokenInvalid(
  token: SearchToken,
  sections: ReadonlyArray<SearchFilterKeySection>,
): boolean {
  if (token.type === "text") return false
  const filterKey = findSearchFilterKey(sections, token.key)
  if (!filterKey) return true
  if (!filterKey.values) return token.value === ""
  const wanted = token.value.toLowerCase()
  return !filterKey.values.some((option) => option.value.toLowerCase() === wanted)
}
