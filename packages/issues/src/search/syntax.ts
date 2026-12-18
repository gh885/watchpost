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

import { ISSUE_PRIORITY_VALUES, ISSUE_STATUS_VALUES } from "../issue/model.ts"
import {
  comparisonDateRange,
  parseNumericValue,
  parseRelativeDate,
  specificDateRange,
} from "./value.ts"

const IS_FLAG_VALUES = ["assigned", "unassigned", "new", "ongoing", "escalating", "regressed"]
const IS_VALUES = [...new Set([...ISSUE_STATUS_VALUES, "archived", ...IS_FLAG_VALUES])].toSorted()
const STATUS_VALUES = [...new Set([...ISSUE_STATUS_VALUES, "archived"])].toSorted()
const PRIORITY_VALUES = [...ISSUE_PRIORITY_VALUES].toSorted()
const LEVEL_VALUES_LIST = [...LEVEL_VALUES].toSorted()
const IS_VALUE_SET = new Set(IS_VALUES)
const STATUS_VALUE_SET = new Set(STATUS_VALUES)
const PRIORITY_VALUE_SET = new Set<string>(PRIORITY_VALUES)
const LEVEL_VALUE_SET = new Set<string>(LEVEL_VALUES)

export const ISSUE_SEARCH_IS_VALUES: readonly string[] = IS_VALUES
export const ISSUE_SEARCH_LEVEL_VALUES: readonly string[] = LEVEL_VALUES_LIST
export const ISSUE_SEARCH_PRIORITY_VALUES: readonly string[] = PRIORITY_VALUES
export const ISSUE_SEARCH_STATUS_VALUES: readonly string[] = STATUS_VALUES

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
  invalidNumber: "invalid-number",
  invalidDate: "invalid-date",
  parseError: "parse-error",
} as const

export type IssueSearchInvalidType =
  (typeof ISSUE_SEARCH_INVALID_TYPES)[keyof typeof ISSUE_SEARCH_INVALID_TYPES]

export type IssueSearchTokenInvalid = {
  readonly type: string
  readonly reason: string
  readonly expected?: readonly string[]
}

export type IssueSearchDiagnostic = {
  readonly type: string
  readonly reason: string
  readonly start: number
  readonly end: number
  readonly key?: string
  readonly value?: string
  readonly expected?: readonly string[]
}

export type IssueSearchKeyKind =
  | "is"
  | "status"
  | "level"
  | "priority"
  | "environment"
  | "assigned"
  | "release"
  | "times_seen"
  | "user_count"
  | "first_seen"
  | "last_seen"
  | "has"
  | "tag"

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
      readonly negated: boolean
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

const NUMERIC_KEYS = new Set([
  "times_seen",
  "timesSeen",
  "user_count",
  "userCount",
  "affectedUsers",
  "affected_users",
  "users_seen",
  "usersSeen",
])

const DATE_KEYS = new Set(["first_seen", "firstSeen", "age", "last_seen", "lastSeen", "date"])

const KEY_KIND_BY_NAME: Readonly<Record<string, IssueSearchKeyKind>> = {
  is: "is",
  status: "status",
  level: "level",
  priority: "priority",
  "issue.priority": "priority",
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

type IssueSearchConfig = SearchConfig & {
  readonly allowedKeys?: ReadonlySet<string>
}

const ISSUE_SEARCH_CONFIG: IssueSearchConfig = {
  textOperatorKeys: new Set(),
  durationKeys: new Set(),
  percentageKeys: new Set(),
  numericKeys: NUMERIC_KEYS,
  dateKeys: DATE_KEYS,
  booleanKeys: new Set(),
  sizeKeys: new Set(),
  allowRegex: false,
  flattenParenGroups: true,
}

const invalid = (
  type: IssueSearchInvalidType,
  reason: string,
  expected?: readonly string[],
): IssueSearchTokenInvalid => ({
  type,
  reason,
  ...(expected === undefined ? {} : { expected }),
})

const isValueText = (
  value: FilterToken["value"],
): value is Extract<ValueToken, { readonly type: Token.VALUE_TEXT }> =>
  value.type === Token.VALUE_TEXT

const isValueTextList = (
  value: FilterToken["value"],
): value is Extract<ValueToken, { readonly type: Token.VALUE_TEXT_LIST }> =>
  value.type === Token.VALUE_TEXT_LIST

const hasInvalidQuote = (value: string) => /(^|[^\\])"/.test(value)

const unescapeQuotes = (value: string) => value.replaceAll('\\"', '"')

const filterValues = (value: FilterToken["value"]): readonly string[] => {
  if (isValueText(value)) return [unescapeQuotes(value.value)]
  if (isValueTextList(value)) {
    return value.items.flatMap((item) =>
      item.value === null ? [] : [unescapeQuotes(item.value.value)],
    )
  }
  if (value.type === Token.VALUE_NUMBER) return [`${value.value}${value.unit ?? ""}`]
  if (value.type === Token.VALUE_NUMBER_LIST) {
    return value.items.flatMap((item) =>
      item.value === null ? [] : [`${item.value.value}${item.value.unit ?? ""}`],
    )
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

const hasEmptyListItem = (value: FilterToken["value"]): boolean => {
  if (isValueTextList(value) || value.type === Token.VALUE_NUMBER_LIST) {
    return value.items.some((item) => item.value === null)
  }
  return false
}

const expectedValuesFor = (type: string): readonly string[] | undefined => {
  if (type === ISSUE_SEARCH_INVALID_TYPES.invalidIsValue) return IS_VALUES
  if (type === ISSUE_SEARCH_INVALID_TYPES.invalidStatusValue) return STATUS_VALUES
  if (type === ISSUE_SEARCH_INVALID_TYPES.invalidPriorityValue) return PRIORITY_VALUES
  if (type === ISSUE_SEARCH_INVALID_TYPES.invalidLevelValue) return LEVEL_VALUES_LIST
  return undefined
}

type ResolvedKey = {
  readonly display: string
  readonly kind: IssueSearchKeyKind | "invalid"
}

const resolveKey = (key: KeyToken): ResolvedKey => {
  switch (key.type) {
    case Token.KEY_SIMPLE: {
      const kind = KEY_KIND_BY_NAME[key.value.toLowerCase()] ?? "tag"
      return { display: key.value, kind }
    }
    case Token.KEY_EXPLICIT_TAG:
    case Token.KEY_EXPLICIT_STRING_TAG:
    case Token.KEY_EXPLICIT_NUMBER_TAG:
    case Token.KEY_EXPLICIT_BOOLEAN_TAG:
    case Token.KEY_EXPLICIT_ARRAY_TAG:
      return { display: key.key.value, kind: "tag" }
    case Token.KEY_EXPLICIT_FLAG:
    case Token.KEY_EXPLICIT_NUMBER_FLAG:
    case Token.KEY_EXPLICIT_STRING_FLAG:
    case Token.KEY_ARRAY_INCLUDES:
    case Token.KEY_AGGREGATE:
      return { display: key.text, kind: "invalid" }
  }
  return { display: "", kind: "invalid" }
}

const rawValueText = (value: FilterToken["value"]): string => {
  if (value.type === Token.VALUE_TEXT) return value.text
  return filterDisplayValue(value)
}

const validateTextValue = (value: FilterToken["value"]): IssueSearchTokenInvalid | null => {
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

const validateEnumValues = (
  value: FilterToken["value"],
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

const validateNumeric = (
  key: ResolvedKey,
  filter: FilterType,
  value: FilterToken["value"],
): IssueSearchTokenInvalid | null => {
  if (filter === FilterType.NUMERIC) {
    if (value.type !== Token.VALUE_NUMBER) {
      return invalidNumber(key.display, rawValueText(value))
    }
    return parseNumericValue(`${value.value}${value.unit ?? ""}`) === null
      ? invalidNumber(key.display, rawValueText(value))
      : null
  }
  if (filter === FilterType.NUMERIC_IN) {
    if (hasEmptyListItem(value)) {
      return invalid(
        ISSUE_SEARCH_INVALID_TYPES.emptyListValue,
        "Lists should not have empty values",
      )
    }
    if (value.type !== Token.VALUE_NUMBER_LIST) {
      return invalidNumber(key.display, rawValueText(value))
    }
    const invalidItem = value.items.find(
      (item) =>
        item.value === null ||
        parseNumericValue(`${item.value.value}${item.value.unit ?? ""}`) === null,
    )
    if (invalidItem !== undefined) {
      return invalidNumber(key.display, rawValueText(value))
    }
    return null
  }
  return invalidNumber(key.display, rawValueText(value))
}

const invalidNumber = (key: string, raw: string): IssueSearchTokenInvalid =>
  invalid(
    ISSUE_SEARCH_INVALID_TYPES.invalidNumber,
    `${key}: Invalid number: ${raw}. Expected number then optional k, m, or b suffix (e.g. 500k).`,
  )

const invalidDate = (key: string, raw: string): IssueSearchTokenInvalid =>
  invalid(
    ISSUE_SEARCH_INVALID_TYPES.invalidDate,
    `${key}: Invalid date: ${raw}. Expected +/-duration (e.g. +1h) or ISO 8601-like (e.g. 2024-01-01T00:00:00).`,
  )

const validateDate = (
  key: ResolvedKey,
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
    const raw = filterDisplayValue(value)
    return parseRelativeDate(raw) === null ? invalidDate(key.display, raw) : null
  }
  return invalidDate(key.display, rawValueText(value))
}

const validateHas = (value: FilterToken["value"]): IssueSearchTokenInvalid | null => {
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

const validateStatus = (value: FilterToken["value"]): IssueSearchTokenInvalid | null => {
  const base = validateTextValue(value)
  if (base !== null) return base
  return validateEnumValues(
    value,
    filterValues(value),
    STATUS_VALUE_SET,
    ISSUE_SEARCH_INVALID_TYPES.invalidStatusValue,
    "status",
    STATUS_VALUES,
  )
}

class IssueSearchTokenConverter extends TokenConverter<IssueSearchConfig> {
  override checkInvalidFreeText(_value: string): InvalidToken {
    return null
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
    _negated: boolean,
    operator: TermOperator,
  ): IssueSearchTokenInvalid | null {
    const resolved = resolveKey(key)
    if (resolved.kind === "invalid") {
      return invalid(
        ISSUE_SEARCH_INVALID_TYPES.invalidKey,
        `Invalid key. "${key.text}" is not a supported search key.`,
      )
    }

    if (resolved.kind === "is" || filter === FilterType.IS) {
      if (!isValueText(value)) {
        return invalid(
          ISSUE_SEARCH_INVALID_TYPES.invalidIsValue,
          `Invalid value for "is" search, valid values are ${JSON.stringify(IS_VALUES)}`,
          IS_VALUES,
        )
      }
      if (!value.quoted && value.value === "") {
        return invalid(ISSUE_SEARCH_INVALID_TYPES.missingValue, "Filter must have a value")
      }
      const rawValue = unescapeQuotes(value.value)
      if (rawValue.startsWith("[")) {
        return invalid(
          ISSUE_SEARCH_INVALID_TYPES.inListForIs,
          '"in" syntax invalid for "is" search',
        )
      }
      if (!IS_VALUE_SET.has(rawValue.toLowerCase())) {
        return invalid(
          ISSUE_SEARCH_INVALID_TYPES.invalidIsValue,
          `Invalid value for "is" search, valid values are ${JSON.stringify(IS_VALUES)}`,
          IS_VALUES,
        )
      }
      return null
    }

    if (resolved.kind === "has" || filter === FilterType.HAS) {
      return validateHas(value)
    }

    if (resolved.kind === "status") return validateStatus(value)

    const textInvalid = validateTextValue(value)
    if (textInvalid !== null) return textInvalid

    if (resolved.kind === "level") {
      return validateEnumValues(
        value,
        filterValues(value),
        LEVEL_VALUE_SET,
        ISSUE_SEARCH_INVALID_TYPES.invalidLevelValue,
        "level",
        LEVEL_VALUES_LIST,
      )
    }

    if (resolved.kind === "priority") {
      return validateEnumValues(
        value,
        filterValues(value),
        PRIORITY_VALUE_SET,
        ISSUE_SEARCH_INVALID_TYPES.invalidPriorityValue,
        "priority",
        PRIORITY_VALUES,
      )
    }

    if (resolved.kind === "times_seen" || resolved.kind === "user_count") {
      return validateNumeric(resolved, filter, value)
    }

    if (resolved.kind === "first_seen" || resolved.kind === "last_seen") {
      return validateDate(resolved, filter, operator, value)
    }

    return null
  }
}

const normalizeInvalid = (value: InvalidToken | null): IssueSearchTokenInvalid | null => {
  if (value === null) return null
  const expected = expectedValuesFor(value.type)
  return {
    type: value.type,
    reason: value.reason,
    ...(expected === undefined ? {} : { expected }),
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

const toSyntaxToken = (token: ParseResultToken): IssueSearchSyntaxToken | null => {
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
        negated: token.negated,
        raw: token.text,
        start: token.location.start.offset,
        end: token.location.end.offset,
        invalid: normalizeInvalid(token.invalid),
      }
    }
    case Token.FREE_TEXT: {
      const invalidToken = normalizeInvalid(token.invalid)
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
      const invalidToken = normalizeInvalid(token.invalid)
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
    ...(token.invalid.expected === undefined ? {} : { expected: token.invalid.expected }),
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

export function parseIssueSearchSyntax(query: string): IssueSearchSyntaxResult {
  try {
    const parsed = parseSearchOrThrow(query, {
      config: ISSUE_SEARCH_CONFIG,
      converter: IssueSearchTokenConverter,
    })
    const tokens = parsed.flatMap((token) => {
      const item = toSyntaxToken(token)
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
