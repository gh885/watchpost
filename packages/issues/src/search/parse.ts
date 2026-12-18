import { LEVEL_VALUES, type Level } from "@watchpost/events/interfaces"
import { Option } from "effect"

import {
  ISSUE_PRIORITY_VALUES,
  ISSUE_STATUS_VALUES,
  type IssuePriority,
  type IssueStatus,
} from "../issue/model.ts"
import {
  parseIssueSearchSyntax,
  splitIssueSearchFreeText,
  type IssueSearchDiagnostic,
  type IssueSearchSyntaxToken,
} from "./syntax.ts"

export type { IssueSearchDiagnostic } from "./syntax.ts"

export interface ParsedIssueSearch {
  readonly texts: readonly string[]
  readonly excludedTexts: readonly string[]
  readonly statuses: readonly IssueStatus[]
  readonly excludedStatuses: readonly IssueStatus[]
  readonly levels: readonly Level[]
  readonly excludedLevels: readonly Level[]
  readonly priorities: readonly IssuePriority[]
  readonly excludedPriorities: readonly IssuePriority[]
  readonly environments: readonly string[]
  readonly excludedEnvironments: readonly string[]
  readonly assigneeIds: readonly string[]
  readonly excludedAssigneeIds: readonly string[]
  readonly requireAssigned: boolean
  readonly requireUnassigned: boolean
  readonly requireNew: boolean
  readonly excludeNew: boolean
  readonly requireOngoing: boolean
  readonly excludeOngoing: boolean
  readonly requireEscalating: boolean
  readonly excludeEscalating: boolean
  readonly requireRegressed: boolean
  readonly excludeRegressed: boolean
}

export type IssueSearchResult = {
  readonly parsed: ParsedIssueSearch
  readonly diagnostics: readonly IssueSearchDiagnostic[]
}

type MutableSearch = {
  -readonly [K in keyof ParsedIssueSearch]: ParsedIssueSearch[K] extends readonly (infer U)[]
    ? U[]
    : ParsedIssueSearch[K]
}

type FlagKey = {
  [K in keyof MutableSearch]: MutableSearch[K] extends boolean ? K : never
}[keyof MutableSearch]

const IS_FLAGS = new Map<string, readonly [FlagKey, FlagKey]>([
  ["assigned", ["requireAssigned", "requireUnassigned"]],
  ["unassigned", ["requireUnassigned", "requireAssigned"]],
  ["new", ["requireNew", "excludeNew"]],
  ["ongoing", ["requireOngoing", "excludeOngoing"]],
  ["escalating", ["requireEscalating", "excludeEscalating"]],
  ["regressed", ["requireRegressed", "excludeRegressed"]],
])

const STATUS_ALIASES: Readonly<Record<string, IssueStatus>> = {
  archived: "ignored",
}

const isOneOf = <T extends string>(values: readonly T[], value: string): value is T =>
  (values as readonly string[]).includes(value)

const pushNegated = <T>(included: T[], excluded: T[], negated: boolean, value: T) => {
  const target = negated ? excluded : included
  if (!target.includes(value)) target.push(value)
}

const emptyParsed = (): MutableSearch => ({
  texts: [],
  excludedTexts: [],
  statuses: [],
  excludedStatuses: [],
  levels: [],
  excludedLevels: [],
  priorities: [],
  excludedPriorities: [],
  environments: [],
  excludedEnvironments: [],
  assigneeIds: [],
  excludedAssigneeIds: [],
  requireAssigned: false,
  requireUnassigned: false,
  requireNew: false,
  excludeNew: false,
  requireOngoing: false,
  excludeOngoing: false,
  requireEscalating: false,
  excludeEscalating: false,
  requireRegressed: false,
  excludeRegressed: false,
})

const applyIsValue = (parsed: MutableSearch, rawValue: string, negated: boolean) => {
  const lowered = rawValue.toLowerCase()
  const flag = IS_FLAGS.get(lowered)
  if (flag !== undefined) {
    parsed[negated ? flag[1] : flag[0]] = true
    return
  }
  const status = STATUS_ALIASES[lowered] ?? lowered
  if (isOneOf(ISSUE_STATUS_VALUES, status)) {
    pushNegated(parsed.statuses, parsed.excludedStatuses, negated, status)
  }
}

const applyFilter = (
  parsed: MutableSearch,
  token: Extract<IssueSearchSyntaxToken, { kind: "filter" }>,
) => {
  const key = token.key.toLowerCase()
  const negated = token.negated
  if (key === "is") {
    for (const value of token.values) applyIsValue(parsed, value, negated)
    return
  }
  for (const value of token.values) {
    switch (key) {
      case "level": {
        const lowered = value.toLowerCase()
        if (isOneOf(LEVEL_VALUES, lowered)) {
          pushNegated(parsed.levels, parsed.excludedLevels, negated, lowered)
        }
        break
      }
      case "priority":
      case "issue.priority": {
        const lowered = value.toLowerCase()
        if (isOneOf(ISSUE_PRIORITY_VALUES, lowered)) {
          pushNegated(parsed.priorities, parsed.excludedPriorities, negated, lowered)
        }
        break
      }
      case "environment":
        pushNegated(parsed.environments, parsed.excludedEnvironments, negated, value)
        break
      case "assigned": {
        if (value.toLowerCase() === "none") {
          parsed[negated ? "requireAssigned" : "requireUnassigned"] = true
        } else {
          pushNegated(parsed.assigneeIds, parsed.excludedAssigneeIds, negated, value)
        }
        break
      }
      default:
        break
    }
  }
}

const applyFreeText = (
  parsed: MutableSearch,
  token: Extract<IssueSearchSyntaxToken, { kind: "text" }>,
) => {
  if (token.value === "") return
  if (token.quoted) {
    if (!parsed.texts.includes(token.value)) parsed.texts.push(token.value)
    return
  }
  for (const word of splitIssueSearchFreeText(token.value)) {
    if (!parsed.texts.includes(word)) parsed.texts.push(word)
  }
}

export function parseIssueSearch(search: Option.Option<string>): IssueSearchResult {
  const query = Option.getOrElse(search, () => "")
  const syntax = parseIssueSearchSyntax(query)
  const parsed = emptyParsed()
  for (const token of syntax.tokens) {
    if (token.invalid !== null) continue
    if (token.kind === "filter") applyFilter(parsed, token)
    else if (token.kind === "text") applyFreeText(parsed, token)
  }
  return { parsed, diagnostics: syntax.diagnostics }
}
