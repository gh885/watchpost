import { SyntaxError as SearchSyntaxError } from "@sentry/search-syntax/grammar"
import {
  TokenConverter,
  getKeyName,
  parseSearchOrThrow,
  type FilterToken,
  type InvalidToken,
  type KeyToken,
  type ParseResultToken,
  type SearchConfig,
  type ValueToken,
} from "@sentry/search-syntax/parser"
import { BooleanOperator, FilterType, type TermOperator, Token } from "@sentry/search-syntax/tokens"
import { LEVEL_VALUES } from "@watchpost/events/interfaces"

import { ISSUE_PRIORITY_VALUES, ISSUE_STATUS_VALUES } from "../issue/model.ts"

const ISSUE_SEARCH_KEYS = new Set([
  "is",
  "level",
  "priority",
  "issue.priority",
  "environment",
  "assigned",
])

const IS_FLAG_VALUES = ["assigned", "unassigned", "new", "ongoing", "escalating", "regressed"]
const IS_VALUES = [...new Set([...ISSUE_STATUS_VALUES, "archived", ...IS_FLAG_VALUES])].toSorted()
const PRIORITY_VALUES = [...ISSUE_PRIORITY_VALUES].toSorted()
const LEVEL_VALUES_LIST = [...LEVEL_VALUES].toSorted()
const IS_VALUE_SET = new Set(IS_VALUES)
const PRIORITY_VALUE_SET = new Set<string>(PRIORITY_VALUES)
const LEVEL_VALUE_SET = new Set<string>(LEVEL_VALUES)

export const ISSUE_SEARCH_IS_VALUES: readonly string[] = IS_VALUES
export const ISSUE_SEARCH_LEVEL_VALUES: readonly string[] = LEVEL_VALUES_LIST
export const ISSUE_SEARCH_PRIORITY_VALUES: readonly string[] = PRIORITY_VALUES

export const ISSUE_SEARCH_INVALID_TYPES = {
  invalidKey: "invalid-key",
  missingValue: "filter-must-have-value",
  mustBeQuoted: "must-be-quoted",
  andNotAllowed: "logic-and-not-allowed",
  orNotAllowed: "logic-or-not-allowed",
  parensNotAllowed: "parens-not-allowed",
  emptyListValue: "empty-value-in-list-not-allowed",
  invalidIsValue: "invalid-is-value",
  inListForIs: "in-is-not-allowed",
  invalidPriorityValue: "invalid-priority-value",
  invalidLevelValue: "invalid-level-value",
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

export type IssueSearchSyntaxToken =
  | {
      readonly kind: "filter"
      readonly filter: FilterType
      readonly key: string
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

type IssueSearchConfig = SearchConfig & {
  readonly allowedKeys: ReadonlySet<string>
}

const ISSUE_SEARCH_CONFIG: IssueSearchConfig = {
  textOperatorKeys: new Set(),
  durationKeys: new Set(),
  percentageKeys: new Set(),
  numericKeys: new Set(),
  dateKeys: new Set(),
  booleanKeys: new Set(),
  sizeKeys: new Set(),
  allowRegex: false,
  flattenParenGroups: true,
  allowedKeys: ISSUE_SEARCH_KEYS,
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

const invalidKeyReason = (key: string) => `Invalid key. "${key}" is not a supported search key.`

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
  return [value.text]
}

const filterDisplayValue = (value: FilterToken["value"]): string => {
  if (isValueText(value)) return unescapeQuotes(value.value)
  return value.text
}

const expectedValuesFor = (type: string): readonly string[] | undefined => {
  if (type === ISSUE_SEARCH_INVALID_TYPES.invalidIsValue) return IS_VALUES
  if (type === ISSUE_SEARCH_INVALID_TYPES.invalidPriorityValue) return PRIORITY_VALUES
  if (type === ISSUE_SEARCH_INVALID_TYPES.invalidLevelValue) return LEVEL_VALUES_LIST
  return undefined
}

class IssueSearchTokenConverter extends TokenConverter<IssueSearchConfig> {
  override checkInvalidFreeText(_value: string): InvalidToken {
    return null
  }

  override checkInvalidLogicalBoolean(value: BooleanOperator): IssueSearchTokenInvalid {
    if (value === BooleanOperator.OR) {
      return invalid(
        ISSUE_SEARCH_INVALID_TYPES.orNotAllowed,
        "The OR operator is not allowed in this search",
      )
    }
    return invalid(
      ISSUE_SEARCH_INVALID_TYPES.andNotAllowed,
      "The AND operator is not allowed in this search",
    )
  }

  override checkInvalidParen(): IssueSearchTokenInvalid {
    return invalid(
      ISSUE_SEARCH_INVALID_TYPES.parensNotAllowed,
      "Parentheses are not supported in this search",
    )
  }

  override checkInvalidFilter(
    filter: FilterType,
    key: KeyToken,
    value: FilterToken["value"],
    _negated: boolean,
    _operator: TermOperator,
  ): IssueSearchTokenInvalid | null {
    const simpleKey = key.type === Token.KEY_SIMPLE ? key.value : null
    const keyName = simpleKey?.toLowerCase() ?? getKeyName(key).toLowerCase()
    if (simpleKey === null || !this.config.allowedKeys.has(keyName)) {
      return invalid(ISSUE_SEARCH_INVALID_TYPES.invalidKey, invalidKeyReason(key.text))
    }

    if (filter === FilterType.IS) {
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

    if (isValueTextList(value) && value.items.some((item) => item.value === null)) {
      return invalid(
        ISSUE_SEARCH_INVALID_TYPES.emptyListValue,
        "Lists should not have empty values",
      )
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

    if (keyName === "level") {
      const values = filterValues(value)
      const bad = values.find((item) => !LEVEL_VALUE_SET.has(item.toLowerCase()))
      if (bad !== undefined) {
        return invalid(
          ISSUE_SEARCH_INVALID_TYPES.invalidLevelValue,
          `Invalid level value of '${bad}'`,
          LEVEL_VALUES_LIST,
        )
      }
    }

    if (keyName === "priority" || keyName === "issue.priority") {
      const values = filterValues(value)
      const bad = values.find((item) => !PRIORITY_VALUE_SET.has(item.toLowerCase()))
      if (bad !== undefined) {
        return invalid(
          ISSUE_SEARCH_INVALID_TYPES.invalidPriorityValue,
          `Invalid priority value of '${bad}'`,
          PRIORITY_VALUES,
        )
      }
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

const rawTokenKey = (key: KeyToken): string => {
  if (key.type === Token.KEY_SIMPLE) return key.value
  return key.text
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
      const invalidToken = normalizeInvalid(token.invalid)
      return {
        kind: "filter",
        filter: token.filter,
        key: rawTokenKey(token.key),
        value: filterValueForDisplay(token.value),
        values: filterValues(token.value),
        negated: token.negated,
        raw: token.text,
        start: token.location.start.offset,
        end: token.location.end.offset,
        invalid: invalidToken,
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
    case Token.LOGIC_GROUP: {
      const invalidToken = normalizeInvalid({
        type: ISSUE_SEARCH_INVALID_TYPES.parensNotAllowed,
        reason: "Parentheses are not supported in this search",
      })
      return {
        kind: "raw",
        value: token.text,
        raw: token.text,
        start: token.location.start.offset,
        end: token.location.end.offset,
        invalid: invalidToken,
      }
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
