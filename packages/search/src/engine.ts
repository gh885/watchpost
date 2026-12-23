import { SyntaxError as SearchSyntaxError } from "@sentry/search-syntax/grammar"
import {
  TokenConverter,
  parseSearchOrThrow,
  type FilterToken,
  type InvalidToken,
  type KeyToken,
  type ParseResultToken,
  type SearchConfig,
  type ValueToken,
} from "@sentry/search-syntax/parser"
import { FilterType, type TermOperator, Token } from "@sentry/search-syntax/tokens"
import { LEVEL_VALUES } from "@watchpost/events/interfaces"

import {
  comparisonDateRange,
  numericTokenValue,
  relativeDateTokenValue,
  specificDateRange,
} from "./value.ts"

const LEVEL_VALUES_LIST = [...LEVEL_VALUES].toSorted()
const LEVEL_VALUE_SET = new Set<string>(LEVEL_VALUES)

export const ISSUE_SEARCH_LEVEL_VALUES: readonly string[] = LEVEL_VALUES_LIST

export const ISSUE_SEARCH_INVALID_TYPES = {
  invalidKey: "invalid-key",
  missingValue: "filter-must-have-value",
  mustBeQuoted: "must-be-quoted",
  emptyListValue: "empty-value-in-list-not-allowed",
  invalidIsValue: "invalid-is-value",
  inListForIs: "in-is-not-allowed",
  invalidStatusValue: "invalid-status-value",
  invalidHasValue: "invalid-has-value",
  invalidPriorityValue: "invalid-priority-value",
  invalidLevelValue: "invalid-level-value",
  invalidIssueCategory: "invalid-issue-category",
  invalidIssueType: "invalid-issue-type",
  invalidNumber: "invalid-number",
  invalidDate: "invalid-date",
  invalidEventType: "invalid-event-type",
  freeText: "free-text-not-allowed",
  parseError: "parse-error",
} as const

export type IssueSearchInvalidType =
  (typeof ISSUE_SEARCH_INVALID_TYPES)[keyof typeof ISSUE_SEARCH_INVALID_TYPES]

export type IssueSearchTokenInvalid = {
  readonly type: string
  readonly reason: string
  readonly expected?: readonly string[] | undefined
}

export type IssueSearchDiagnostic = {
  readonly type: string
  readonly reason: string
  readonly start: number
  readonly end: number
  readonly key?: string
  readonly value?: string
  readonly expected?: readonly string[] | undefined
}

export type IssueSearchKeyKind =
  | "is"
  | "status"
  | "level"
  | "priority"
  | "issue_category"
  | "issue_type"
  | "environment"
  | "assigned"
  | "release"
  | "times_seen"
  | "user_count"
  | "first_seen"
  | "last_seen"
  | "timestamp"
  | "event"
  | "has"
  | "tag"

export const ISSUE_SEARCH_KEY_KIND_BY_NAME: Readonly<Record<string, IssueSearchKeyKind>> = {
  is: "is",
  status: "status",
  level: "level",
  priority: "priority",
  "issue.priority": "priority",
  category: "issue_category",
  "issue.category": "issue_category",
  "issue.type": "issue_type",
  environment: "environment",
  assigned: "assigned",
  release: "release",
  times_seen: "times_seen",
  timesseen: "times_seen",
  user_count: "user_count",
  usercount: "user_count",
  affectedusers: "user_count",
  affected_users: "user_count",
  users_seen: "user_count",
  usersseen: "user_count",
  first_seen: "first_seen",
  firstseen: "first_seen",
  age: "first_seen",
  last_seen: "last_seen",
  lastseen: "last_seen",
  date: "last_seen",
  has: "has",
}

export const ISSUE_SEARCH_KEYS: readonly string[] = Object.keys(ISSUE_SEARCH_KEY_KIND_BY_NAME)

export type IssueSearchSyntaxToken =
  | {
      readonly kind: "filter"
      readonly filter: FilterType
      readonly filterType: FilterType
      readonly operator: string
      readonly key: string
      readonly keyKind: IssueSearchKeyKind
      readonly value: string
      readonly values: readonly string[]
      readonly number?: number
      readonly numbers?: readonly number[]
      readonly relativeDate?: { readonly sign: "+" | "-"; readonly seconds: number }
      readonly negated: boolean
      readonly explicit?: boolean
      readonly raw: string
      readonly start: number
      readonly end: number
      readonly invalid: IssueSearchTokenInvalid | null
    }
  | {
      readonly kind: "text"
      readonly value: string
      readonly quoted: boolean
      readonly raw: string
      readonly start: number
      readonly end: number
      readonly invalid: IssueSearchTokenInvalid | null
    }
  | {
      readonly kind: "raw"
      readonly value: string
      readonly raw: string
      readonly start: number
      readonly end: number
      readonly invalid: IssueSearchTokenInvalid | null
    }

export type IssueSearchSyntaxResult = {
  readonly tokens: readonly IssueSearchSyntaxToken[]
  readonly diagnostics: readonly IssueSearchDiagnostic[]
  readonly syntaxError: IssueSearchDiagnostic | null
}

export type SearchSyntaxKeyResolution = {
  readonly display: string
  readonly kind: IssueSearchKeyKind | "invalid"
  readonly explicit?: boolean
  readonly field?: string
}

export type SearchSyntaxFilterValidation = {
  readonly filter: FilterType
  readonly key: KeyToken
  readonly resolved: SearchSyntaxKeyResolution
  readonly value: FilterToken["value"]
  readonly negated: boolean
  readonly operator: TermOperator
}

export type SearchSyntaxDefinition = {
  readonly config: SearchConfig
  readonly resolveKey: (key: KeyToken) => SearchSyntaxKeyResolution
  readonly validateFilter: (input: SearchSyntaxFilterValidation) => IssueSearchTokenInvalid | null
  readonly allowFreeText: boolean
  readonly expectedValues?: Readonly<Record<string, readonly string[]>>
}

export const invalid = (
  type: IssueSearchInvalidType,
  reason: string,
  expected?: readonly string[],
): IssueSearchTokenInvalid => ({
  type,
  reason,
  expected,
})

export const isValueText = (
  value: FilterToken["value"],
): value is Extract<ValueToken, { readonly type: Token.VALUE_TEXT }> =>
  value.type === Token.VALUE_TEXT

const isValueTextList = (
  value: FilterToken["value"],
): value is Extract<ValueToken, { readonly type: Token.VALUE_TEXT_LIST }> =>
  value.type === Token.VALUE_TEXT_LIST

const hasInvalidQuote = (value: string) => /(^|[^\\])"/.test(value)

export const unescapeQuotes = (value: string) => value.replaceAll('\\"', '"')

export const filterValues = (value: FilterToken["value"]): readonly string[] => {
  if (isValueText(value)) return [unescapeQuotes(value.value)]
  if (isValueTextList(value)) {
    return value.items.flatMap((item) =>
      item.value === null ? [] : [unescapeQuotes(item.value.value)],
    )
  }
  if (value.type === Token.VALUE_NUMBER) return [value.text]
  if (value.type === Token.VALUE_NUMBER_LIST) {
    return value.items.flatMap((item) => (item.value === null ? [] : [item.value.text]))
  }
  if (
    value.type === Token.VALUE_ISO_8601_DATE ||
    value.type === Token.VALUE_RELATIVE_DATE ||
    value.type === Token.VALUE_BOOLEAN
  ) {
    return [value.value]
  }
  return [value.text]
}

const filterDisplayValue = (value: FilterToken["value"]): string => {
  if (isValueText(value)) return unescapeQuotes(value.value)
  if (value.type === Token.VALUE_TEXT_LIST) return value.text
  return value.text
}

export const hasEmptyListItem = (value: FilterToken["value"]): boolean => {
  if (isValueTextList(value) || value.type === Token.VALUE_NUMBER_LIST) {
    return value.items.some((item) => item.value === null)
  }
  return false
}

export const rawValueText = (value: FilterToken["value"]): string => {
  if (value.type === Token.VALUE_TEXT) return value.text
  return filterDisplayValue(value)
}

export const resolveExplicitTagKey = (key: KeyToken): SearchSyntaxKeyResolution | null => {
  if (
    key.type === Token.KEY_EXPLICIT_TAG ||
    key.type === Token.KEY_EXPLICIT_STRING_TAG ||
    key.type === Token.KEY_EXPLICIT_NUMBER_TAG ||
    key.type === Token.KEY_EXPLICIT_BOOLEAN_TAG ||
    key.type === Token.KEY_EXPLICIT_ARRAY_TAG
  ) {
    return { display: key.key.value, kind: "tag", explicit: true }
  }
  return null
}

export const validateTextValue = (value: FilterToken["value"]): IssueSearchTokenInvalid | null => {
  if (hasEmptyListItem(value)) {
    return invalid(ISSUE_SEARCH_INVALID_TYPES.emptyListValue, "Lists should not have empty values")
  }
  if (isValueText(value)) {
    if (!value.quoted && value.value === "") {
      return invalid(ISSUE_SEARCH_INVALID_TYPES.missingValue, "Filter must have a value")
    }
    if (!value.quoted && hasInvalidQuote(value.value)) {
      return invalid(
        ISSUE_SEARCH_INVALID_TYPES.mustBeQuoted,
        "Quotes must enclose text or be escaped",
      )
    }
  }
  return null
}

export const validateEnumValues = (
  values: readonly string[],
  allowed: ReadonlySet<string>,
  type: IssueSearchInvalidType,
  label: string,
  expected: readonly string[],
): IssueSearchTokenInvalid | null => {
  const bad = values.find((item) => !allowed.has(item.toLowerCase()))
  if (bad !== undefined) {
    return invalid(type, `Invalid ${label} value of '${bad}'`, expected)
  }
  return null
}

const invalidDate = (key: string, raw: string): IssueSearchTokenInvalid =>
  invalid(
    ISSUE_SEARCH_INVALID_TYPES.invalidDate,
    `${key}: Invalid date: ${raw}. Expected +/-duration (e.g. +1h) or ISO 8601-like (e.g. 2024-01-01T00:00:00).`,
  )

export const validateLevelValue = (value: FilterToken["value"]): IssueSearchTokenInvalid | null =>
  validateEnumValues(
    filterValues(value),
    LEVEL_VALUE_SET,
    ISSUE_SEARCH_INVALID_TYPES.invalidLevelValue,
    "level",
    LEVEL_VALUES_LIST,
  )

export const validateDate = (
  key: SearchSyntaxKeyResolution,
  filter: FilterType,
  operator: string,
  value: FilterToken["value"],
): IssueSearchTokenInvalid | null => {
  if (filter === FilterType.DATE) {
    if (value.type !== Token.VALUE_ISO_8601_DATE) {
      return invalidDate(key.display, rawValueText(value))
    }
    return comparisonDateRange(operator, value.value) === null
      ? invalidDate(key.display, rawValueText(value))
      : null
  }
  if (filter === FilterType.SPECIFIC_DATE) {
    if (value.type !== Token.VALUE_ISO_8601_DATE) {
      return invalidDate(key.display, rawValueText(value))
    }
    return specificDateRange(value.value) === null
      ? invalidDate(key.display, rawValueText(value))
      : null
  }
  if (filter === FilterType.RELATIVE_DATE) {
    if (value.type !== Token.VALUE_RELATIVE_DATE) {
      return invalidDate(key.display, rawValueText(value))
    }
    return relativeDateTokenValue(value) === null
      ? invalidDate(key.display, rawValueText(value))
      : null
  }
  return invalidDate(key.display, rawValueText(value))
}

export const validateHas = (value: FilterToken["value"]): IssueSearchTokenInvalid | null => {
  const raw = isValueText(value) ? unescapeQuotes(value.value) : value.text
  if (raw === "") {
    return invalid(ISSUE_SEARCH_INVALID_TYPES.missingValue, "Filter must have a value")
  }
  if (raw.startsWith("[")) {
    return invalid(
      ISSUE_SEARCH_INVALID_TYPES.invalidHasValue,
      'Invalid format for "has" search: was expecting a field or tag instead',
    )
  }
  return null
}

export const hasValueKey = (value: FilterToken["value"]): string =>
  isValueText(value) ? unescapeQuotes(value.value) : rawValueText(value)

const expectedValuesFor = (
  type: string,
  expectedValues?: Readonly<Record<string, readonly string[]>>,
): readonly string[] | undefined => {
  if (type === ISSUE_SEARCH_INVALID_TYPES.invalidLevelValue) return LEVEL_VALUES_LIST
  return expectedValues?.[type]
}

const expectedFromValue = (
  value: NonNullable<InvalidToken>,
  expectedValues?: Readonly<Record<string, readonly string[]>>,
): readonly string[] | undefined => {
  if (
    "expected" in value &&
    Array.isArray(value.expected) &&
    value.expected.every((item): item is string => typeof item === "string")
  ) {
    return value.expected
  }
  return expectedValuesFor(value.type, expectedValues)
}

const normalizeInvalid = (
  value: InvalidToken | null,
  expectedValues?: Readonly<Record<string, readonly string[]>>,
): IssueSearchTokenInvalid | null => {
  if (value === null) return null
  const expected = expectedFromValue(value, expectedValues)
  return {
    type: value.type,
    reason: value.reason,
    expected,
  }
}

const rawFilterValue = (value: FilterToken["value"]): string => {
  const display = filterDisplayValue(value)
  if (display !== "") return display
  return value.text === '""' ? "" : display
}

const filterValueForDisplay = (value: FilterToken["value"]): string => {
  if (value.type === Token.VALUE_TEXT_LIST) return value.text
  return rawFilterValue(value)
}

const structuredFilterValue = (value: FilterToken["value"]) => {
  if (value.type === Token.VALUE_NUMBER) {
    const parsed = numericTokenValue(value)
    return parsed === null ? {} : { number: parsed }
  }
  if (value.type === Token.VALUE_NUMBER_LIST) {
    const numbers = value.items.flatMap((item) => {
      if (item.value === null) return []
      const parsed = numericTokenValue(item.value)
      return parsed === null ? [] : [parsed]
    })
    return { numbers }
  }
  if (value.type === Token.VALUE_RELATIVE_DATE) {
    const relativeDate = relativeDateTokenValue(value)
    return relativeDate === null ? {} : { relativeDate }
  }
  return {}
}

const toSyntaxToken = (
  token: ParseResultToken,
  resolveKey: (key: KeyToken) => SearchSyntaxKeyResolution,
  expectedValues?: Readonly<Record<string, readonly string[]>>,
): IssueSearchSyntaxToken | null => {
  switch (token.type) {
    case Token.SPACES:
      return null
    case Token.FILTER: {
      const resolved = resolveKey(token.key)
      return {
        kind: "filter",
        filter: token.filter,
        filterType: token.filter,
        operator: token.operator,
        key: resolved.display,
        keyKind: resolved.kind === "invalid" ? "tag" : resolved.kind,
        value: filterValueForDisplay(token.value),
        values: filterValues(token.value),
        ...structuredFilterValue(token.value),
        negated: token.negated,
        ...(resolved.explicit === true ? { explicit: true } : {}),
        raw: token.text,
        start: token.location.start.offset,
        end: token.location.end.offset,
        invalid: normalizeInvalid(token.invalid, expectedValues),
      }
    }
    case Token.FREE_TEXT: {
      const invalidToken = normalizeInvalid(token.invalid, expectedValues)
      return {
        kind: "text",
        value: token.quoted ? unescapeQuotes(token.value) : unescapeQuotes(token.value).trim(),
        quoted: token.quoted,
        raw: token.text,
        start: token.location.start.offset,
        end: token.location.end.offset,
        invalid: invalidToken,
      }
    }
    case Token.L_PAREN:
    case Token.R_PAREN:
    case Token.LOGIC_BOOLEAN: {
      const invalidToken = normalizeInvalid(token.invalid, expectedValues)
      return {
        kind: "raw",
        value: token.value,
        raw: token.text,
        start: token.location.start.offset,
        end: token.location.end.offset,
        invalid: invalidToken,
      }
    }
    case Token.LOGIC_GROUP:
      return {
        kind: "raw",
        value: token.text,
        raw: token.text,
        start: token.location.start.offset,
        end: token.location.end.offset,
        invalid: null,
      }
  }
  return null
}

const tokenDiagnostic = (token: IssueSearchSyntaxToken): IssueSearchDiagnostic | null => {
  if (token.invalid === null) return null
  return {
    type: token.invalid.type,
    reason: token.invalid.reason,
    start: token.start,
    end: token.end,
    ...(token.kind === "filter" ? { key: token.key, value: token.value } : {}),
    expected: token.invalid.expected,
  }
}

const PARSE_COLUMN_WINDOW = 5

const parseSyntaxError = (query: string, error: unknown): IssueSearchDiagnostic => {
  if (error instanceof SearchSyntaxError) {
    const offset = error.location.start.offset
    const column = error.location.start.column
    const prefix = query.slice(Math.max(0, offset - PARSE_COLUMN_WINDOW), offset)
    const suffix = query.slice(offset, offset + PARSE_COLUMN_WINDOW)
    return {
      type: ISSUE_SEARCH_INVALID_TYPES.parseError,
      reason: `Parse error at '${prefix}${suffix}' (column ${column}). This is commonly caused by unmatched parentheses. Enclose any text in double quotes.`,
      start: offset,
      end: error.location.end.offset,
    }
  }
  return {
    type: ISSUE_SEARCH_INVALID_TYPES.parseError,
    reason: "Invalid search syntax",
    start: 0,
    end: query.length,
  }
}

const unquoteSearchText = (value: string): string => {
  if (value.length < 2 || !value.startsWith('"') || !value.endsWith('"')) return value
  return value.slice(1, -1).replaceAll('\\"', '"')
}

export function splitIssueSearchFreeText(value: string): readonly string[] {
  const parts: string[] = []
  let current = ""
  let quoted = false
  for (let index = 0; index < value.length; index += 1) {
    const char = value.charAt(index)
    if (quoted && char === "\\" && value[index + 1] === '"') {
      current += `\\"`
      index += 1
    } else if (char === '"') {
      quoted = !quoted
      current += char
    } else if (!quoted && /\s/.test(char)) {
      if (current !== "") parts.push(unquoteSearchText(current))
      current = ""
    } else {
      current += char
    }
  }
  if (current !== "") parts.push(unquoteSearchText(current))
  return parts.filter((part) => part !== "")
}

export function createSearchSyntaxParser(
  definition: SearchSyntaxDefinition,
): (query: string) => IssueSearchSyntaxResult {
  class ConfiguredTokenConverter extends TokenConverter {
    override checkInvalidFreeText(_value: string): IssueSearchTokenInvalid | null {
      if (definition.allowFreeText) return null
      return invalid(
        ISSUE_SEARCH_INVALID_TYPES.freeText,
        "Free text search is not supported. Use a field or tag filter instead.",
      )
    }

    override checkInvalidLogicalBoolean(_value: unknown): IssueSearchTokenInvalid | null {
      return null
    }

    override checkInvalidParen(): IssueSearchTokenInvalid | null {
      return null
    }

    override checkInvalidFilter(
      filter: FilterType,
      key: KeyToken,
      value: FilterToken["value"],
      negated: boolean,
      operator: TermOperator,
    ): IssueSearchTokenInvalid | null {
      const resolved = definition.resolveKey(key)
      if (resolved.kind === "invalid") {
        return invalid(
          ISSUE_SEARCH_INVALID_TYPES.invalidKey,
          `Invalid key. "${key.text}" is not a supported search key.`,
        )
      }
      return definition.validateFilter({ filter, key, resolved, value, negated, operator })
    }
  }

  return (query: string): IssueSearchSyntaxResult => {
    try {
      const parsed = parseSearchOrThrow(query, {
        config: definition.config,
        converter: ConfiguredTokenConverter,
      })
      const tokens = parsed.flatMap((token) => {
        const item = toSyntaxToken(token, definition.resolveKey, definition.expectedValues)
        return item === null ? [] : [item]
      })
      const diagnostics = tokens.flatMap((token) => {
        const diagnostic = tokenDiagnostic(token)
        return diagnostic === null ? [] : [diagnostic]
      })
      return { tokens, diagnostics, syntaxError: null }
    } catch (error) {
      const syntaxError = parseSyntaxError(query, error)
      return { tokens: [], diagnostics: [syntaxError], syntaxError }
    }
  }
}
