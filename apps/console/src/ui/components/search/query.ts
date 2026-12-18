import {
  parseIssueSearchSyntax,
  splitIssueSearchFreeText,
  type IssueSearchSyntaxResult,
  type IssueSearchSyntaxToken,
  type IssueSearchTokenInvalid,
} from "@watchpost/issues"

export type SearchSyntaxParser = (query: string) => IssueSearchSyntaxResult

export type SearchToken =
  | {
      readonly type: "filter"
      readonly key: string
      readonly value: string
      readonly negated: boolean
      readonly operator?: string
      readonly invalid?: IssueSearchTokenInvalid
    }
  | {
      readonly type: "text"
      readonly value: string
      readonly invalid?: IssueSearchTokenInvalid
    }
  | {
      readonly type: "raw"
      readonly value: string
      readonly invalid?: IssueSearchTokenInvalid
    }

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
  values?: readonly SearchFilterValueOption[]
  getValues?: (search: string, signal?: AbortSignal) => Promise<readonly SearchFilterValueOption[]>
}

export interface SearchFilterKeySection {
  label?: string
  keys: readonly SearchFilterKeyOption[]
}

const FILTER_TOKEN_PATTERN = /^!?[A-Za-z][A-Za-z0-9_.-]*:/

const quoteValue = (value: string): string => `"${value.replace(/"/g, '\\"')}"`

const RESERVED_TEXT_PATTERN = /^(AND|OR)$/i

const quoteIfNeeded = (value: string): string =>
  value === "" || /[()\s"]/.test(value) || RESERVED_TEXT_PATTERN.test(value)
    ? quoteValue(value)
    : value

const quoteKey = (key: string): string => (/^[A-Za-z0-9_.-]+$/.test(key) ? key : quoteValue(key))

const isListValue = (value: string): boolean => value.startsWith("[") && value.endsWith("]")

const withInvalid = <T extends object>(
  token: T,
  invalid: IssueSearchTokenInvalid | null,
): T & { readonly invalid?: IssueSearchTokenInvalid } =>
  invalid === null ? token : { ...token, invalid }

const mapSyntaxToken = (token: IssueSearchSyntaxToken): readonly SearchToken[] => {
  if (token.kind === "filter") {
    const operator = token.operator === "" || token.operator === "=" ? undefined : token.operator
    return [
      withInvalid(
        {
          type: "filter" as const,
          key: token.key,
          value: token.value,
          negated: token.negated,
          ...(operator === undefined ? {} : { operator }),
        },
        token.invalid,
      ),
    ]
  }
  if (token.kind === "raw") {
    return [
      withInvalid(
        {
          type: "raw" as const,
          value: token.value,
        },
        token.invalid,
      ),
    ]
  }
  if (token.quoted) {
    if (token.value === "") return []
    return [
      withInvalid(
        {
          type: "text" as const,
          value: token.value,
        },
        token.invalid,
      ),
    ]
  }
  if (token.invalid !== null) {
    return [
      withInvalid(
        {
          type: "raw" as const,
          value: token.value,
        },
        token.invalid,
      ),
    ]
  }
  return splitIssueSearchFreeText(token.value).map((word) => ({
    type: "text" as const,
    value: word,
  }))
}

export function parseSearchQuery(
  query: string,
  parseSyntax: SearchSyntaxParser = parseIssueSearchSyntax,
): SearchToken[] {
  const syntax = parseSyntax(query)
  if (syntax.syntaxError !== null) {
    const value = query.trim()
    return value === ""
      ? []
      : [
          {
            type: "raw",
            value,
            invalid: {
              type: syntax.syntaxError.type,
              reason: syntax.syntaxError.reason,
            },
          },
        ]
  }
  return syntax.tokens.flatMap(mapSyntaxToken)
}

export function serializeSearchToken(token: SearchToken): string {
  if (token.type === "raw") return token.value
  if (token.type === "text") {
    return FILTER_TOKEN_PATTERN.test(token.value)
      ? quoteValue(token.value)
      : quoteIfNeeded(token.value)
  }
  const value = isListValue(token.value) ? token.value : quoteIfNeeded(token.value)
  return `${token.negated ? "!" : ""}${quoteKey(token.key)}:${token.operator ?? ""}${value}`
}

export function serializeSearchQuery(tokens: readonly SearchToken[]): string {
  return tokens.map(serializeSearchToken).join(" ")
}

export function findSearchFilterKey(
  sections: readonly SearchFilterKeySection[],
  key: string,
): SearchFilterKeyOption | undefined {
  const wanted = key.toLowerCase()
  for (const section of sections) {
    const found = section.keys.find((option) => option.key.toLowerCase() === wanted)
    if (found) return found
  }
  return undefined
}
