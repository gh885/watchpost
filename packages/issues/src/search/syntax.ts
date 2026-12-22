import type { FilterToken, KeyToken, SearchConfig } from "@sentry/search-syntax/parser"
import { FilterType, Token } from "@sentry/search-syntax/tokens"

import {
  ISSUE_CATEGORY_VALUES,
  ISSUE_PRIORITY_VALUES,
  ISSUE_STATUS_VALUES,
  ISSUE_TYPE_VALUES,
} from "../issue/model.ts"
import {
  createSearchSyntaxParser,
  filterValues,
  hasEmptyListItem,
  invalid,
  ISSUE_SEARCH_INVALID_TYPES,
  ISSUE_SEARCH_LEVEL_VALUES,
  isValueText,
  rawValueText,
  resolveExplicitTagKey,
  unescapeQuotes,
  validateDate,
  validateEnumValues,
  validateHas,
  validateLevelValue,
  validateTextValue,
  type IssueSearchKeyKind,
  type IssueSearchTokenInvalid,
  type SearchSyntaxDefinition,
  type SearchSyntaxFilterValidation,
  type SearchSyntaxKeyResolution,
} from "./engine.ts"
import { numericTokenValue } from "./value.ts"

const IS_FLAG_VALUES = ["assigned", "unassigned", "new", "ongoing", "escalating", "regressed"]
const IS_VALUES = [...new Set([...ISSUE_STATUS_VALUES, "archived", ...IS_FLAG_VALUES])].toSorted()
const STATUS_VALUES = [...new Set([...ISSUE_STATUS_VALUES, "archived"])].toSorted()
const PRIORITY_VALUES = [...ISSUE_PRIORITY_VALUES].toSorted()
const ISSUE_CATEGORY_LIST = [...ISSUE_CATEGORY_VALUES].toSorted()
const ISSUE_TYPE_LIST = [...ISSUE_TYPE_VALUES].toSorted()
const IS_VALUE_SET = new Set(IS_VALUES)
const STATUS_VALUE_SET = new Set(STATUS_VALUES)
const PRIORITY_VALUE_SET = new Set<string>(PRIORITY_VALUES)
const ISSUE_CATEGORY_SET = new Set<string>(ISSUE_CATEGORY_VALUES)
const ISSUE_TYPE_SET = new Set<string>(ISSUE_TYPE_VALUES)

export const ISSUE_SEARCH_IS_VALUES: readonly string[] = IS_VALUES
export const ISSUE_SEARCH_PRIORITY_VALUES: readonly string[] = PRIORITY_VALUES
export const ISSUE_SEARCH_STATUS_VALUES: readonly string[] = STATUS_VALUES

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

export const ISSUE_SEARCH_KEYS: readonly string[] = Object.keys(KEY_KIND_BY_NAME)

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

const ISSUE_EXPECTED_VALUES: Readonly<Record<string, readonly string[]>> = {
  [ISSUE_SEARCH_INVALID_TYPES.invalidIsValue]: IS_VALUES,
  [ISSUE_SEARCH_INVALID_TYPES.invalidStatusValue]: STATUS_VALUES,
  [ISSUE_SEARCH_INVALID_TYPES.invalidPriorityValue]: PRIORITY_VALUES,
  [ISSUE_SEARCH_INVALID_TYPES.invalidLevelValue]: ISSUE_SEARCH_LEVEL_VALUES,
  [ISSUE_SEARCH_INVALID_TYPES.invalidIssueCategory]: ISSUE_CATEGORY_LIST,
  [ISSUE_SEARCH_INVALID_TYPES.invalidIssueType]: ISSUE_TYPE_LIST,
}

const resolveIssueKey = (key: KeyToken): SearchSyntaxKeyResolution => {
  const explicit = resolveExplicitTagKey(key)
  if (explicit !== null) return explicit
  if (key.type === Token.KEY_SIMPLE) {
    const kind = KEY_KIND_BY_NAME[key.value.toLowerCase()] ?? "tag"
    return { display: key.value, kind }
  }
  return { display: key.text, kind: "invalid" }
}

const invalidNumber = (key: string, raw: string): IssueSearchTokenInvalid =>
  invalid(
    ISSUE_SEARCH_INVALID_TYPES.invalidNumber,
    `${key}: Invalid number: ${raw}. Expected number then optional k, m, or b suffix (e.g. 500k).`,
  )

const validateNumeric = (
  key: SearchSyntaxKeyResolution,
  filter: FilterType,
  value: FilterToken["value"],
): IssueSearchTokenInvalid | null => {
  if (filter === FilterType.NUMERIC) {
    if (value.type !== Token.VALUE_NUMBER) {
      return invalidNumber(key.display, rawValueText(value))
    }
    return numericTokenValue(value) === null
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
      (item) => item.value === null || numericTokenValue(item.value) === null,
    )
    if (invalidItem !== undefined) {
      return invalidNumber(key.display, rawValueText(value))
    }
    return null
  }
  return invalidNumber(key.display, rawValueText(value))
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

const validateIssueFilter = ({
  filter,
  resolved,
  value,
  operator,
}: SearchSyntaxFilterValidation): IssueSearchTokenInvalid | null => {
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
      return invalid(ISSUE_SEARCH_INVALID_TYPES.inListForIs, '"in" syntax invalid for "is" search')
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

  if (resolved.kind === "has" || filter === FilterType.HAS) return validateHas(value)
  if (resolved.kind === "status") return validateStatus(value)

  const textInvalid = validateTextValue(value)
  if (textInvalid !== null) return textInvalid

  if (resolved.kind === "level") return validateLevelValue(value)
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
  if (resolved.kind === "issue_category") {
    return validateEnumValues(
      value,
      filterValues(value),
      ISSUE_CATEGORY_SET,
      ISSUE_SEARCH_INVALID_TYPES.invalidIssueCategory,
      "issue.category",
      ISSUE_CATEGORY_LIST,
    )
  }
  if (resolved.kind === "issue_type") {
    return validateEnumValues(
      value,
      filterValues(value),
      ISSUE_TYPE_SET,
      ISSUE_SEARCH_INVALID_TYPES.invalidIssueType,
      "issue.type",
      ISSUE_TYPE_LIST,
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

const ISSUE_SEARCH_DEFINITION: SearchSyntaxDefinition = {
  config: ISSUE_SEARCH_CONFIG,
  resolveKey: resolveIssueKey,
  validateFilter: validateIssueFilter,
  allowFreeText: true,
  expectedValues: ISSUE_EXPECTED_VALUES,
}

export const parseIssueSearchSyntax = createSearchSyntaxParser(ISSUE_SEARCH_DEFINITION)
