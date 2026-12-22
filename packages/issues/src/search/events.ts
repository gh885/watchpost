import type { KeyToken, SearchConfig } from "@sentry/search-syntax/parser"
import { FilterType, Token } from "@sentry/search-syntax/tokens"
import { EVENT_TYPE_VALUES } from "@watchpost/events/interfaces"
import { Array, Option } from "effect"

import {
  createSearchSyntaxParser,
  filterValues,
  hasValueKey,
  invalid,
  ISSUE_SEARCH_INVALID_TYPES,
  resolveExplicitTagKey,
  validateDate,
  validateEnumValues,
  validateHas,
  validateLevelValue,
  validateTextValue,
  type IssueSearchDiagnostic,
  type IssueSearchSyntaxResult,
  type IssueSearchSyntaxToken,
  type IssueSearchTokenInvalid,
  type SearchSyntaxDefinition,
  type SearchSyntaxFilterValidation,
  type SearchSyntaxKeyResolution,
} from "./engine.ts"
import {
  buildSearchExpression,
  conditionNode,
  effectiveSearchOperator,
  groupNodeOf,
  rawExpressionTag,
  type SearchExpressionItem,
  type SearchExpressionNode,
} from "./expression.ts"
import { ISSUE_SEARCH_KEYS } from "./syntax.ts"
import { comparisonDateRange, specificDateRange, type DateRange } from "./value.ts"

export type EventSearchField =
  | "event_id"
  | "title"
  | "type"
  | "level"
  | "environment"
  | "release"
  | "transaction"
  | "trace_id"
  | "user"
  | "browser"
  | "os"
  | "device"
  | "url"
  | "platform"

export type EventSearchCondition =
  | {
      readonly kind: "field"
      readonly field: EventSearchField
      readonly values: readonly string[]
      readonly negated: boolean
    }
  | {
      readonly kind: "tag"
      readonly key: string
      readonly values: readonly string[]
      readonly negated: boolean
    }
  | { readonly kind: "has"; readonly key: string; readonly negated: boolean }
  | { readonly kind: "date-range"; readonly range: DateRange; readonly negated: boolean }
  | {
      readonly kind: "date-relative"
      readonly sign: "+" | "-"
      readonly seconds: number
    }

export type EventSearchNode = SearchExpressionNode<EventSearchCondition>

export interface ParsedEventSearch {
  readonly expression: EventSearchNode | null
}

export type EventSearchResult = {
  readonly parsed: ParsedEventSearch
  readonly diagnostics: readonly IssueSearchDiagnostic[]
}

const EVENT_FIELDS_BY_KEY: Readonly<Record<string, EventSearchField>> = {
  id: "event_id",
  event_id: "event_id",
  title: "title",
  message: "title",
  "event.type": "type",
  type: "type",
  level: "level",
  environment: "environment",
  release: "release",
  transaction: "transaction",
  trace: "trace_id",
  trace_id: "trace_id",
  user: "user",
  browser: "browser",
  os: "os",
  device: "device",
  url: "url",
  "http.url": "url",
  platform: "platform",
  "platform.name": "platform",
}

const TIMESTAMP_KEYS = new Set(["timestamp", "time", "date", "event.timestamp"])

const ISSUE_ONLY_KEYS = new Set(
  ISSUE_SEARCH_KEYS.filter(
    (key) => key !== "has" && !TIMESTAMP_KEYS.has(key) && !(key in EVENT_FIELDS_BY_KEY),
  ),
)

export const eventSearchFieldForKey = (key: string): EventSearchField | null =>
  EVENT_FIELDS_BY_KEY[key.toLowerCase()] ?? null

export const EVENT_SEARCH_FIELD_KEYS = [
  "id",
  "title",
  "event.type",
  "level",
  "release",
  "transaction",
  "trace",
  "user",
  "browser",
  "os",
  "device",
  "url",
  "platform",
  "timestamp",
] as const

export const EVENT_SEARCH_KNOWN_KEYS: readonly string[] = [
  ...new Set([...Object.keys(EVENT_FIELDS_BY_KEY), ...TIMESTAMP_KEYS, ...ISSUE_ONLY_KEYS, "has"]),
]

const EVENT_TYPE_VALUES_LIST = [...EVENT_TYPE_VALUES].toSorted()
const EVENT_TYPE_VALUE_SET = new Set<string>(EVENT_TYPE_VALUES)

const eventSearchConfig: SearchConfig = {
  textOperatorKeys: new Set(),
  durationKeys: new Set(),
  percentageKeys: new Set(),
  numericKeys: new Set(),
  dateKeys: TIMESTAMP_KEYS,
  booleanKeys: new Set(),
  sizeKeys: new Set(),
  allowRegex: false,
  flattenParenGroups: true,
}

const resolveEventKey = (key: KeyToken): SearchSyntaxKeyResolution => {
  const explicit = resolveExplicitTagKey(key)
  if (explicit !== null) return explicit
  if (key.type === Token.KEY_SIMPLE) {
    const lowered = key.value.toLowerCase()
    if (ISSUE_ONLY_KEYS.has(lowered)) return { display: key.value, kind: "invalid" }
    if (lowered === "has") return { display: key.value, kind: "has" }
    if (TIMESTAMP_KEYS.has(lowered)) {
      return { display: key.value, kind: "timestamp", field: "timestamp" }
    }
    const field = EVENT_FIELDS_BY_KEY[lowered]
    if (field !== undefined) {
      return {
        display: key.value,
        kind: field === "level" ? "level" : "event",
        field,
      }
    }
    return { display: key.value, kind: "tag" }
  }
  return { display: key.text, kind: "invalid" }
}

const validateEventFilter = ({
  filter,
  resolved,
  value,
  operator,
}: SearchSyntaxFilterValidation): IssueSearchTokenInvalid | null => {
  if (resolved.kind === "has" || filter === FilterType.HAS) {
    const format = validateHas(value)
    if (format !== null) return format
    if (ISSUE_ONLY_KEYS.has(hasValueKey(value).toLowerCase())) {
      return invalid(
        ISSUE_SEARCH_INVALID_TYPES.invalidHasValue,
        'Invalid format for "has" search: was expecting an event field or tag instead',
      )
    }
    return null
  }
  const textInvalid = validateTextValue(value)
  if (textInvalid !== null) return textInvalid
  if (resolved.kind === "level") return validateLevelValue(value)
  if (resolved.field === "type") {
    return validateEnumValues(
      value,
      filterValues(value),
      EVENT_TYPE_VALUE_SET,
      ISSUE_SEARCH_INVALID_TYPES.invalidEventType,
      "event.type",
      EVENT_TYPE_VALUES_LIST,
    )
  }
  if (resolved.kind === "timestamp") {
    return validateDate(resolved, filter, operator, value)
  }
  return null
}

const eventSearchDefinition: SearchSyntaxDefinition = {
  config: eventSearchConfig,
  resolveKey: resolveEventKey,
  validateFilter: validateEventFilter,
  allowFreeText: false,
}

export const parseEventSearchSyntax = createSearchSyntaxParser(eventSearchDefinition)

const dateCondition = (
  token: Extract<IssueSearchSyntaxToken, { kind: "filter" }>,
): EventSearchCondition | null => {
  if (token.keyKind !== "timestamp") return null
  if (token.filterType === FilterType.RELATIVE_DATE) {
    const relative = token.relativeDate
    if (relative === undefined) return null
    const sign = token.negated ? (relative.sign === "-" ? "+" : "-") : relative.sign
    return { kind: "date-relative", sign, seconds: relative.seconds }
  }
  if (token.filterType === FilterType.SPECIFIC_DATE) {
    const range = specificDateRange(token.value)
    return range === null ? null : { kind: "date-range", range, negated: token.negated }
  }
  if (token.filterType === FilterType.DATE) {
    const range = comparisonDateRange(
      effectiveSearchOperator(token.operator, token.negated),
      token.value,
    )
    return range === null ? null : { kind: "date-range", range, negated: false }
  }
  return null
}

const filterCondition = (
  token: Extract<IssueSearchSyntaxToken, { kind: "filter" }>,
): EventSearchCondition | null => {
  switch (token.keyKind) {
    case "has": {
      const key = (token.values[0] ?? token.value).toLowerCase()
      return key === "" ? null : { kind: "has", key, negated: token.negated }
    }
    case "timestamp":
      return dateCondition(token)
    case "level":
      return {
        kind: "field",
        field: "level",
        values: Array.dedupe(token.values.map((value) => value.toLowerCase())),
        negated: token.negated,
      }
    case "event": {
      const field = EVENT_FIELDS_BY_KEY[token.key.toLowerCase()]
      if (field === undefined) return null
      const values = Array.dedupe(
        token.values.map((value) =>
          field === "type" || field === "event_id" ? value.toLowerCase() : value,
        ),
      )
      return { kind: "field", field, values, negated: token.negated }
    }
    case "tag":
      return {
        kind: "tag",
        key: token.key.toLowerCase(),
        values: Array.dedupe(token.values),
        negated: token.negated,
      }
    case "is":
    case "status":
    case "priority":
    case "issue_category":
    case "issue_type":
    case "environment":
    case "assigned":
    case "release":
    case "times_seen":
    case "user_count":
    case "first_seen":
    case "last_seen":
      return null
  }
  return null
}

const tokenItems = (
  token: IssueSearchSyntaxToken,
): readonly SearchExpressionItem<EventSearchNode>[] => {
  if (token.invalid !== null) return []
  if (token.kind === "filter") {
    const condition = filterCondition(token)
    return condition === null ? [] : [{ kind: "term", node: conditionNode(condition) }]
  }
  if (token.kind === "text") return []
  const tag = rawExpressionTag(token)
  return tag === null ? [] : [{ kind: tag }]
}

export function parseEventSearch(search: Option.Option<string>): EventSearchResult {
  const query = Option.getOrElse(search, () => "")
  const syntax: IssueSearchSyntaxResult = parseEventSearchSyntax(query)
  const expression = buildSearchExpression(syntax.tokens.flatMap(tokenItems), groupNodeOf)
  return { parsed: { expression }, diagnostics: syntax.diagnostics }
}
